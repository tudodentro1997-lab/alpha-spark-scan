import express from 'express';
import cors from 'cors';
import http from 'http';
import ccxt from 'ccxt';
import { exchangeManager } from './exchanges/ExchangeManager.js';
import { unifiedWS } from './exchanges/websocket/UnifiedWS.js';
import { aggregateICOs } from './aggregator.js';
import { analyzeAsset, calcIndicatorsForScore } from './utils/AnalysisEngine.js';
import { getDerivativesData, fetchFundingRate, fetchOpenInterest, fetchLongShortRatio } from './services/DerivativesService.js';
import authRoutes from './auth-routes.js';

// ============================================================
// PUBLIC Binance SPOT client (no API keys needed)
// ============================================================
const publicBinance = new ccxt.binance({
  enableRateLimit: true,
  options: { 
    defaultType: 'spot',
    'adjustForTimeDifference': true,
    'recvWindow': 10000
  },
  // Tentando usar mirrors que às vezes escapam do bloqueio geográfico
  urls: {
    api: {
      public: 'https://api3.binance.com/api/v3',
      private: 'https://api3.binance.com/api/v3',
    }
  }
});

// ============================================================
// PUBLIC Binance FUTURES client (no API keys needed)
// ============================================================
const publicBinanceFutures = new ccxt.binance({
  enableRateLimit: true,
  options: { 
    defaultType: 'future',
    'adjustForTimeDifference': true,
    'recvWindow': 10000
  },
  urls: {
    api: {
      fapiPublic: 'https://fapi.binance.com/fapi/v1', // Mantendo fapi padrão
    }
  }
});

// Pre-load markets in the background, but we'll also check inside analysis
async function initPublicExchanges() {
  try {
    await Promise.all([
      publicBinance.loadMarkets(),
      publicBinanceFutures.loadMarkets()
    ]);
    console.log('✅ Mercados públicos da Binance (Spot e Futuros) carregados.');
  } catch (e) {
    console.error('⚠️ Falha ao carregar mercados públicos:', e.message);
  }
}
initPublicExchanges();

const app = express();
const PORT = process.env.PORT || 3001;
const server = http.createServer(app);

app.use(cors({
  origin: process.env.ALLOWED_ORIGIN || '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  credentials: true
}));
app.use(express.json());

// Logger global para depuração de rede
app.use((req, res, next) => {
  console.log(`[REQ] ${new Date().toLocaleTimeString()} - ${req.method} ${req.url} (IP: ${req.ip})`);
  next();
});

// Auth routes
app.use('/api/auth', authRoutes);

// Endpoint de Health Check para a nuvem (ex: Render/Railway)
app.get('/api/health', (req, res) => res.json({ status: 'ok', uptime: process.uptime() }));

// Initialize Exchange Hub
exchangeManager.initialize().then(() => {
  console.log('✅ Exchange Manager pronto.');
});

// Initialize Unified WS
unifiedWS.initialize(server);

// ... (previous helper functions and ICO endpoints preserved if possible, but let's focus on the new ones)

// ==========================================
// NEW EXCHANGE HUB ENDPOINTS
// ==========================================

/**
 * Configure exchange API keys
 */
app.post('/api/exchanges/setup', async (req, res) => {
  const { exchangeId, apiKey, secret, password } = req.body;
  try {
    await exchangeManager.addExchange(exchangeId, apiKey, secret, password);
    res.json({ success: true, message: `${exchangeId} configurada com sucesso.` });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * Real-time Price with Fallback
 */
app.get('/api/market/price/:symbol', async (req, res) => {
  const symbol = req.params.symbol.replace('-', '/').toUpperCase();
  try {
    const data = await exchangeManager.getPrice(symbol);
    // Push update to WS clients too
    unifiedWS.broadcastPrice(data.exchange, data.symbol, data.price);
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * Candles / OHLCV
 */
app.get('/api/market/candles/:symbol', async (req, res) => {
  const symbol = req.params.symbol.replace('-', '/').toUpperCase();
  const { timeframe, limit, exchange } = req.query;

  try {
    const adapter = exchange ? exchangeManager.getAdapter(exchange) : exchangeManager.getAdapter('binance');
    if (!adapter) throw new Error(`Exchange ${exchange || 'binance'} não disponível.`);

    const candles = await adapter.getCandles(symbol, timeframe, parseInt(limit));
    res.json(candles);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * Futures Positions
 */
app.get('/api/futures/positions', async (req, res) => {
  const { exchange } = req.query;
  try {
    const adapter = exchangeManager.getAdapter(exchange || 'binance');
    if (!adapter) throw new Error(`Exchange ${exchange || 'binance'} não vinculada.`);

    const positions = await adapter.getPositions();
    res.json(positions);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * Trade Order
 */
app.post('/api/trade/order', async (req, res) => {
  const { exchange, symbol, type, side, amount, price, params } = req.body;
  try {
    const adapter = exchangeManager.getAdapter(exchange);
    if (!adapter) throw new Error(`Exchange ${exchange} não disponível.`);

    const result = await adapter.createOrder(symbol, type, side, amount, price, params);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * Global Market Overview Aggregator — All real data
 */
app.get('/api/market/overview', async (req, res) => {
  try {
    // Run all fetches in parallel
    const [
      fngData,
      globalData,
      derivatives,
      topMovers,
    ] = await Promise.all([
      fetch('https://api.alternative.me/fng/?limit=1').then(r => r.json()),
      fetch('https://api.coingecko.com/api/v3/global').then(r => r.json()),
      getDerivativesData('BTCUSDT'),
      exchangeManager.getTopMovers(),
    ]);

    const fearGreed    = parseInt(fngData.data[0].value);
    const marketCap    = globalData.data.total_market_cap.usd;
    const volume24h    = globalData.data.total_volume.usd;
    const btcDominance = parseFloat(globalData.data.market_cap_percentage.btc.toFixed(1));
    const ethDominance = parseFloat(globalData.data.market_cap_percentage.eth.toFixed(1));

    // BTC price from public client
    let btcPrice = 0;
    try {
      const ticker = await publicBinance.fetchTicker('BTC/USDT');
      btcPrice = ticker.last;
    } catch (_) {}

    // Trend logic — using EMA check on BTC
    let trend = 'neutral';
    try {
      const ohlcv = await publicBinance.fetchOHLCV('BTC/USDT', '4h', undefined, 60);
      const klines = ohlcv.map(k => ({ open: k[1], high: k[2], low: k[3], close: k[4], volume: k[5] }));
      const ind = calcIndicatorsForScore(klines);
      if (ind) {
        if (ind.price > ind.ema50 && ind.ema14 > ind.ema50) trend = 'bullish';
        else if (ind.price < ind.ema50 && ind.ema14 < ind.ema50) trend = 'bearish';
      }
    } catch (_) {}

    const overview = {
      marketCap,
      volume24h,
      btcDominance,
      ethDominance,
      fearGreed,
      trend,
      btcPrice,
      // Real derivatives data (null if unavailable)
      fundingRate:     derivatives.fundingRate,
      openInterest:    derivatives.openInterestUsd ?? derivatives.openInterest,
      longShortRatio:  derivatives.longShortRatio,
      oiIncreasing:    derivatives.oiIncreasing,
      derivativesFallback: derivatives.isFallback,
      topGainers: topMovers.gainers,
      topLosers:  topMovers.losers,
      timestamp:  Date.now(),
    };

    unifiedWS.broadcastOverview(overview);
    res.json(overview);
  } catch (error) {
    console.error('❌ Erro no overview aggregation:', error.message);
    res.status(500).json({ error: 'Erro ao agregar dados de mercado.' });
  }
});

/**
 * Derivatives endpoint — real BTC Futures data
 */
async function handleDerivatives(req, res) {
  const symbol = ((req.params.symbol || 'BTCUSDT')).toUpperCase().replace('/', '');
  try {
    const data = await getDerivativesData(symbol);
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}
app.get('/api/market/derivatives', handleDerivatives);
app.get('/api/market/derivatives/:symbol', handleDerivatives);

// ─── Market Score helpers ─────────────────────────────────────────────────────

function computeMarketScore({ indicators, fundingRate, oiIncreasing, fearGreed, btcDominance }) {
  let score = 0;
  let available = 0;
  const breakdown = [];

  // 1. Trend — 25pts
  if (indicators) {
    available++;
    const { price, ema14, ema50 } = indicators;
    if (price > ema50 && ema14 > ema50)
      { score += 25; breakdown.push({ name: 'Tendência', pts: 25, max: 25, label: 'Alta clara (EMA14 > EMA50)', color: 'bullish' }); }
    else if (price < ema50 && ema14 < ema50)
      { score += 0;  breakdown.push({ name: 'Tendência', pts: 0,  max: 25, label: 'Baixa clara (EMA14 < EMA50)', color: 'bearish' }); }
    else
      { score += 12; breakdown.push({ name: 'Tendência', pts: 12, max: 25, label: 'Neutro / Transição', color: 'neutral' }); }
  }

  // 2. ADX — 15pts
  if (indicators?.adx != null) {
    available++;
    const adx = indicators.adx;
    if (adx > 30)      { score += 15; breakdown.push({ name: 'ADX', pts: 15, max: 15, label: `${adx.toFixed(0)} — Tendência forte`,    color: 'bullish' }); }
    else if (adx > 20) { score += 10; breakdown.push({ name: 'ADX', pts: 10, max: 15, label: `${adx.toFixed(0)} — Tendência moderada`, color: 'neutral' }); }
    else               { score += 5;  breakdown.push({ name: 'ADX', pts: 5,  max: 15, label: `${adx.toFixed(0)} — Tendência fraca`,    color: 'bearish' }); }
  }

  // 3. RSI — 10pts
  if (indicators?.rsi != null) {
    available++;
    const rsi = indicators.rsi;
    if (rsi >= 50 && rsi <= 65) { score += 10; breakdown.push({ name: 'RSI', pts: 10, max: 10, label: `${rsi.toFixed(0)} — Momentum ideal`,    color: 'bullish' }); }
    else if (rsi > 65)          { score += 6;  breakdown.push({ name: 'RSI', pts: 6,  max: 10, label: `${rsi.toFixed(0)} — Sobrecomprado`,      color: 'neutral' }); }
    else if (rsi < 40)          { score += 2;  breakdown.push({ name: 'RSI', pts: 2,  max: 10, label: `${rsi.toFixed(0)} — Momentum fraco`,     color: 'bearish' }); }
    else                        { score += 5;  breakdown.push({ name: 'RSI', pts: 5,  max: 10, label: `${rsi.toFixed(0)} — Neutro`,            color: 'neutral' }); }
  }

  // 4. Volume — 10pts
  if (indicators?.volume != null && indicators?.volumeMA != null) {
    available++;
    if (indicators.volume > indicators.volumeMA)
      { score += 10; breakdown.push({ name: 'Volume', pts: 10, max: 10, label: 'Acima da média — força real',   color: 'bullish' }); }
    else
      { score += 5;  breakdown.push({ name: 'Volume', pts: 5,  max: 10, label: 'Abaixo da média — força fraca', color: 'neutral' }); }
  }

  // 5. Funding Rate — 10pts
  if (fundingRate !== null && fundingRate !== undefined) {
    available++;
    const fr = fundingRate; // in %
    if (fr > 0 && fr < 0.02) { score += 10; breakdown.push({ name: 'Funding Rate', pts: 10, max: 10, label: `${fr.toFixed(4)}% — Saudável`,                color: 'bullish' }); }
    else if (fr >= 0.02)     { score += 5;  breakdown.push({ name: 'Funding Rate', pts: 5,  max: 10, label: `${fr.toFixed(4)}% — Longs sobrecarregados`, color: 'neutral' }); }
    else                     { score += 3;  breakdown.push({ name: 'Funding Rate', pts: 3,  max: 10, label: `${fr.toFixed(4)}% — Negativo (shorts pagam)`, color: 'bearish' }); }
  }

  // 6. Open Interest — 10pts
  if (oiIncreasing !== null && oiIncreasing !== undefined) {
    available++;
    if (oiIncreasing) { score += 10; breakdown.push({ name: 'Open Interest', pts: 10, max: 10, label: 'OI crescente — capital entrando',      color: 'bullish' }); }
    else              { score += 5;  breakdown.push({ name: 'Open Interest', pts: 5,  max: 10, label: 'OI estável/queda — capital saíndo',   color: 'neutral' }); }
  }

  // 7. Fear & Greed — 10pts
  if (fearGreed !== null && fearGreed !== undefined) {
    available++;
    if (fearGreed < 30)      { score += 10; breakdown.push({ name: 'Fear & Greed', pts: 10, max: 10, label: `${fearGreed} — Medo extremo (contrarian)`, color: 'bullish' }); }
    else if (fearGreed < 60) { score += 7;  breakdown.push({ name: 'Fear & Greed', pts: 7,  max: 10, label: `${fearGreed} — Moderado`,               color: 'neutral' }); }
    else                     { score += 4;  breakdown.push({ name: 'Fear & Greed', pts: 4,  max: 10, label: `${fearGreed} — Ganância elevada`,         color: 'neutral' }); }
  }

  // 8. BTC Dominance — 10pts
  if (btcDominance !== null && btcDominance !== undefined) {
    available++;
    if (btcDominance < 50) { score += 10; breakdown.push({ name: 'BTC Dominância', pts: 10, max: 10, label: `${btcDominance.toFixed(1)}% — Alt season`,      color: 'bullish' }); }
    else                   { score += 5;  breakdown.push({ name: 'BTC Dominância', pts: 5,  max: 10, label: `${btcDominance.toFixed(1)}% — BTC dominante`, color: 'neutral' }); }
  }

  const missing = 8 - available;
  if (missing > 2) return { score: null, signal: 'INSUFFICIENT', breakdown, available, missing };

  const signal = score >= 70 ? 'LONG' : score <= 30 ? 'SHORT' : 'NEUTRO';

  // Auto-insight
  const parts = [];
  if (indicators) {
    const up = indicators.price > indicators.ema50 && indicators.ema14 > indicators.ema50;
    if (up) parts.push('tendência de alta configurada (EMA alinhadas)');
    else parts.push('tendência de baixa ou lat');
    if (indicators.adx > 30) parts.push(`ADX ${indicators.adx.toFixed(0)} confirma força`);
  }
  if (oiIncreasing)  parts.push('Open Interest crescente sinaliza entrada de capital');
  if (fundingRate > 0.02) parts.push('Funding Rate elevado — risco de correção por excesso de longs');
  if (fundingRate < 0)    parts.push('Funding negativo — pressão de alta por shorts pagando');
  if (fearGreed >= 75)    parts.push('ganância extrema pode antecipar correção');
  if (fearGreed < 30)     parts.push('medo extremo historicamente sinaliza oportunidade');

  const prefix = signal === 'LONG' ? 'Mercado c/ ' : signal === 'SHORT' ? 'Fraqueza: ' : 'Neutro — ';
  const insight = prefix + (parts.join('. ') || 'dados insuficientes para insight completo') + '.';

  return { score, signal, breakdown, available, missing, insight };
}

/**
 * Market Score endpoint — global 0-100 score
 */
app.get('/api/market/score', async (req, res) => {
  try {
    const [
      ohlcvH1,
      derivatives,
      fngData,
      globalData,
    ] = await Promise.all([
      publicBinance.fetchOHLCV('BTC/USDT', '1h', undefined, 100),
      getDerivativesData('BTCUSDT'),
      fetch('https://api.alternative.me/fng/?limit=1').then(r => r.json()),
      fetch('https://api.coingecko.com/api/v3/global').then(r => r.json()),
    ]);

    const klines = ohlcvH1.map(k => ({ openTime: k[0], open: k[1], high: k[2], low: k[3], close: k[4], volume: k[5] }));
    const indicators  = calcIndicatorsForScore(klines);
    const fearGreed   = parseInt(fngData.data[0].value);
    const btcDominance = parseFloat(globalData.data.market_cap_percentage.btc);

    const result = computeMarketScore({
      indicators,
      fundingRate:  derivatives.fundingRate,
      oiIncreasing: derivatives.oiIncreasing,
      fearGreed,
      btcDominance,
    });

    res.json({
      ...result,
      rawData: {
        price:         indicators?.price,
        ema14:         indicators?.ema14,
        ema50:         indicators?.ema50,
        adx:           indicators?.adx,
        rsi:           indicators?.rsi,
        fundingRate:   derivatives.fundingRate,
        openInterest:  derivatives.openInterestUsd,
        oiIncreasing:  derivatives.oiIncreasing,
        longShortRatio: derivatives.longShortRatio,
        fearGreed,
        btcDominance,
        isFallbackDerivatives: derivatives.isFallback,
      },
      timestamp: Date.now(),
    });
  } catch (error) {
    console.error('❌ Erro no Market Score:', error.message);
    res.status(500).json({ error: error.message });
  }
});


/**
 * Technical Analysis Orchestrator
 * @param {string} rawSymbol  — e.g. 'BTC', 'BTC/USDT', 'BTC-USDT'
 * @param {'spot'|'futures'} marketType
 */
async function performDeepAnalysis(rawSymbol, marketType = 'spot') {
  // Select exchange client and symbol format
  let exchange;
  if (marketType === 'futures') {
    exchange = publicBinanceFutures;
  } else {
    exchange = publicBinance;
  }

  // CRITICAL: Ensure markets are loaded before any symbol resolution
  if (!exchange.markets || Object.keys(exchange.markets).length === 0) {
    console.log(`[Analysis] Aguardando loadMarkets para ${exchange.id}...`);
    await exchange.loadMarkets();
  }

  // Normalize base: 'BTC', 'BTCUSDT', 'BTC/USDT', 'BTC-USDT' → 'BTC/USDT'
  let symbol = rawSymbol.toUpperCase().replace('-', '/');
  if (!symbol.includes('/')) {
    // Check if it's already a pair like BTCUSDT
    if (symbol.endsWith('USDT')) {
      symbol = symbol.replace('USDT', '/USDT');
    } else {
      symbol = symbol + '/USDT';
    }
  }

  // CCXT symbol format correction
  let fetchSymbol = symbol;
  if (marketType === 'futures') {
    // For Binance Futures, CCXT uses 'BTC/USDT:USDT' or just 'BTC/USDT' if defaultType=future
    // To be super safe and explicit:
    if (!fetchSymbol.includes(':')) {
      fetchSymbol = fetchSymbol.split(':')[0] + ':USDT';
    }
  }

  console.log(`[Analysis] Buscando dados ${marketType.toUpperCase()} para ${fetchSymbol}...`);

  try {
    const [tickerData, ohlcv1h, ohlcvDaily] = await Promise.all([
      exchange.fetchTicker(fetchSymbol),
      exchange.fetchOHLCV(fetchSymbol, '1h', undefined, 100),
      exchange.fetchOHLCV(fetchSymbol, '1d', undefined, 50).catch(() => [])
    ]);

    // Convert ccxt OHLCV arrays [ts, o, h, l, c, v] → AnalysisEngine format
    const toCandles = (ohlcv) => ohlcv.map(k => ({
      openTime: k[0],
      open:  parseFloat(k[1]),
      high:  parseFloat(k[2]),
      low:   parseFloat(k[3]),
      close: parseFloat(k[4]),
      volume:parseFloat(k[5]),
    }));

    const candles1h    = toCandles(ohlcv1h);
    const candlesDaily = toCandles(ohlcvDaily);

    if (candles1h.length < 20) throw new Error(`Candles insuficientes para ${fetchSymbol}`);

    return analyzeAsset(
      symbol.split(':')[0], // base symbol for display
      {
        lastPrice:          tickerData.last,
        priceChangePercent: tickerData.percentage || 0,
        quoteVolume:        tickerData.quoteVolume || (tickerData.baseVolume * tickerData.last) || 0,
      },
      candles1h,
      candlesDaily,
      'binance',
      marketType
    );
  } catch (err) {
    console.error(`[Analysis] ❌ Falha crítica em ${fetchSymbol}:`, err.message);
    throw err; // Proper error propagation
  }
}

/**
 * Market Scan Endpoint — top 20 pairs using public Binance data
 */
app.get('/api/market/scan', async (req, res) => {
  const SCAN_SYMBOLS = [
    'BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BNB/USDT', 'XRP/USDT',
    'ADA/USDT', 'AVAX/USDT', 'DOGE/USDT', 'DOT/USDT', 'LINK/USDT',
    'POL/USDT', 'NEAR/USDT', 'APT/USDT', 'ARB/USDT', 'OP/USDT',
    'SUI/USDT', 'UNI/USDT', 'LTC/USDT', 'ATOM/USDT', 'TRX/USDT'
  ];

  console.log('🔍 Iniciando varredura de mercado no servidor...');
  const results = [];

  for (const symbol of SCAN_SYMBOLS) {
    try {
      console.log(`[Scan] Analyzing ${symbol}...`);
      const analysis = await performDeepAnalysis(symbol);
      // Include ALL results except explicit "IGNORAR" — let the frontend decide what to show
      results.push(analysis);
      console.log(`[Scan] ✅ ${symbol} analyzed. Score: ${analysis.confidenceScore}`);
    } catch (error) {
      console.warn(`[Scan] ⚠️ Falha ao analisar ${symbol}:`, error.message);
    }
  }

  // Sort by confidence score descending
  const sorted = results.sort((a, b) => b.confidenceScore - a.confidenceScore);
  console.log(`✅ Varredura concluída: ${sorted.length}/${SCAN_SYMBOLS.length} ativos analisados.`);
  res.json(sorted);
});

async function runStreamingScan(options = {}) {
  const marketType = options.market || 'spot';
  const SCAN_SYMBOLS = [
    'BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BNB/USDT', 'XRP/USDT',
    'ADA/USDT', 'AVAX/USDT', 'DOGE/USDT', 'DOT/USDT', 'LINK/USDT',
    'POL/USDT', 'NEAR/USDT', 'APT/USDT', 'ARB/USDT', 'OP/USDT',
    'SUI/USDT', 'UNI/USDT', 'LTC/USDT', 'ATOM/USDT', 'TRX/USDT'
  ];

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  console.log(`🔍 [WS] Iniciando varredura streaming (${marketType.toUpperCase()})...`);
  
  for (const symbol of SCAN_SYMBOLS) {
    try {
      unifiedWS.broadcastScanUpdate('CONEXÃO', `Estabelecendo enlace institucional com ${symbol}...`, symbol);
      await sleep(200);
      
      unifiedWS.broadcastScanUpdate('DADOS', `Buscando histórico de candles (1h/1d)...`, symbol);
      await sleep(200);
      
      unifiedWS.broadcastScanUpdate('INDICADORES', `Calculando RSI, MACD e Médias Móveis...`, symbol);
      await sleep(200);

      const analysis = await performDeepAnalysis(symbol, marketType);
      
      unifiedWS.broadcastScanResult(analysis);
      console.log(`[WS Scan] ✅ ${symbol} finalizado.`);
    } catch (error) {
      console.warn(`[WS Scan] ⚠️ Falha em ${symbol}:`, error.message);
      unifiedWS.broadcastScanUpdate('ERRO', `Falha ao analisar ${symbol}: ${error.message.substring(0, 40)}...`, symbol);
    }
  }

  unifiedWS.broadcastScanComplete(SCAN_SYMBOLS.length);
}

// Register WS scan trigger
unifiedWS.onStartScan(runStreamingScan);

/**
 * Deep Analysis of a specific symbol
 * Query param: ?market=futures (default: spot)
 */
app.get('/api/market/analyze/:symbol', async (req, res) => {
  const raw        = req.params.symbol.toUpperCase();
  const marketType = req.query.market === 'futures' ? 'futures' : 'spot';

  // Known renames
  const RENAMES = { 'MATIC/USDT': 'POL/USDT', 'MATIC': 'POL' };
  const normalRaw = RENAMES[raw] || raw;

  try {
    const analysis = await performDeepAnalysis(normalRaw, marketType);
    res.json(analysis);
  } catch (error) {
    const msg = error.message || '';
    if (msg.includes('does not have market') || msg.includes('not supported') || msg.includes('invalid symbol') || msg.includes('No market')) {
      res.status(404).json({ error: `Par ${raw} não encontrado no mercado ${marketType}.` });
    } else {
      res.status(500).json({ error: msg });
    }
  }
});

// === LEGACY ICO ENDPOINTS (Preserved) ===
app.get('/api/scan-icos', async (req, res) => {
  try {
    const results = await aggregateICOs();
    res.json(results);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Multi-Exchange Hub rodando na porta ${PORT} (Acessível em toda a rede)`);
});

