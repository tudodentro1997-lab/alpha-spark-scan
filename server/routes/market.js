import express from 'express';
import { exchangeManager } from '../exchanges/ExchangeManager.js';
import { unifiedWS } from '../websocket.js';
import { analyzeAsset, calcIndicatorsForScore } from '../utils/AnalysisEngine.js';
import { getDerivativesData } from '../services/DerivativesService.js';
import { sendSuccess, sendError } from '../response.js';
import { logger } from '../logger.js';

const router = express.Router();

/**
 * Configure exchange API keys
 */
router.post('/exchanges/setup', async (req, res) => {
  const { exchangeId, apiKey, secret, password } = req.body;
  try {
    await exchangeManager.addExchange(exchangeId, apiKey, secret, password);
    sendSuccess(res, { message: `${exchangeId} configurada com sucesso.` });
  } catch (error) {
    sendError(res, error);
  }
});

router.get('/price/:symbol', async (req, res) => {
  const symbol = req.params.symbol.replace('-', '/').toUpperCase();
  try {
    const data = await exchangeManager.getPrice(symbol);
    unifiedWS.broadcastPrice(data.exchange, data.symbol, data.price);
    sendSuccess(res, data);
  } catch (error) {
    sendError(res, error);
  }
});

router.get('/candles/:symbol', async (req, res) => {
  const symbol = req.params.symbol.replace('-', '/').toUpperCase();
  const { timeframe, limit } = req.query;
  try {
    const data = await exchangeManager.smartFetch('getCandles', symbol, timeframe, parseInt(limit));
    sendSuccess(res, data);
  } catch (error) {
    sendError(res, error);
  }
});

router.get('/depth/:symbol', async (req, res) => {
  const symbol = req.params.symbol.replace('-', '/').toUpperCase();
  try {
    const data = await exchangeManager.smartFetch('getOrderBook', symbol);
    sendSuccess(res, data);
  } catch (error) {
    sendError(res, error);
  }
});

router.get('/futures/positions', async (req, res) => {
  const { exchange } = req.query;
  try {
    const adapter = exchangeManager.getAdapter(exchange || 'binance');
    if (!adapter) throw new Error(`Exchange ${exchange || 'binance'} não vinculada.`);
    const positions = await adapter.getPositions();
    sendSuccess(res, positions);
  } catch (error) {
    sendError(res, error);
  }
});

/**
 * Global Market Overview Aggregator
 */
router.get('/overview', async (req, res) => {
  try {
    const [
      fngData,
      globalData,
      derivatives,
      topMovers,
    ] = await Promise.all([
      fetch('https://api.alternative.me/fng/?limit=1').then(r => r.json()).catch(() => ({ data: [{ value: "50" }] })),
      fetch('https://api.coingecko.com/api/v3/global').then(r => r.json()).catch(() => ({ data: { total_market_cap: { usd: 0 }, total_volume: { usd: 0 }, market_cap_percentage: { btc: 52, eth: 18 } } })),
      getDerivativesData('BTCUSDT'),
      exchangeManager.getTopMovers(),
    ]);

    const fearGreed    = parseInt(fngData.data[0].value);
    const marketCap    = globalData.data?.total_market_cap?.usd || 0;
    const volume24h    = globalData.data?.total_volume?.usd || 0;
    const btcDominance = parseFloat((globalData.data?.market_cap_percentage?.btc || 52).toFixed(1));
    const ethDominance = parseFloat((globalData.data?.market_cap_percentage?.eth || 18).toFixed(1));

    let btcPrice = 0;
    try {
      const tickerRes = await exchangeManager.smartFetch('fetchTickerNormalized', 'BTC/USDT');
      btcPrice = tickerRes.data.price;
    } catch (_) {}

    let trend = 'neutral';
    try {
      const ohlcvRes = await exchangeManager.smartFetch('getCandles', 'BTC/USDT', '4h', 60);
      const klines = ohlcvRes.data;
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
    sendSuccess(res, overview);
  } catch (error) {
    sendError(res, error);
  }
});

/**
 * Derivatives endpoint
 */
router.get('/derivatives', handleDerivatives);
router.get('/derivatives/:symbol', handleDerivatives);

async function handleDerivatives(req, res) {
  const symbol = ((req.params.symbol || 'BTCUSDT')).toUpperCase().replace('/', '');
  try {
    const data = await getDerivativesData(symbol);
    sendSuccess(res, data);
  } catch (error) {
    sendError(res, error);
  }
}

/**
 * Market Score endpoint
 */
router.get('/score', async (req, res) => {
  try {
    const [
      ohlcvRes,
      derivatives,
      fngData,
      globalData,
    ] = await Promise.all([
      exchangeManager.smartFetch('getCandles', 'BTC/USDT', '1h', 100),
      getDerivativesData('BTCUSDT'),
      fetch('https://api.alternative.me/fng/?limit=1').then(r => r.json()).catch(() => ({ data: [{ value: "50" }] })),
      fetch('https://api.coingecko.com/api/v3/global').then(r => r.json()).catch(() => ({ data: { market_cap_percentage: { btc: 52 } } })),
    ]);

    const klines = ohlcvRes.data;
    const indicators  = calcIndicatorsForScore(klines);
    const fearGreed   = parseInt(fngData.data[0].value);
    const btcDominance = globalData.data?.market_cap_percentage?.btc || 52;

    const result = computeMarketScore({
      indicators,
      fundingRate:  derivatives.fundingRate,
      oiIncreasing: derivatives.oiIncreasing,
      fearGreed,
      btcDominance,
    });

    sendSuccess(res, {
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
      }
    });
  } catch (error) {
    sendError(res, error);
  }
});

/**
 * Deep Analysis of a specific symbol
 */
router.get('/analyze/:symbol', async (req, res) => {
  const raw        = req.params.symbol.toUpperCase();
  const marketType = req.query.market === 'futures' ? 'futures' : 'spot';
  const RENAMES = { 'MATIC/USDT': 'POL/USDT', 'MATIC': 'POL' };
  const normalRaw = RENAMES[raw] || raw;

  try {
    const analysis = await performDeepAnalysis(normalRaw, marketType);
    sendSuccess(res, analysis);
  } catch (error) {
    const msg = error.message || '';
    if (msg.includes('does not have market') || msg.includes('not supported') || msg.includes('invalid symbol') || msg.includes('No market')) {
      sendError(res, new Error(`Par ${raw} não encontrado no mercado ${marketType}`), 404);
    } else {
      sendError(res, error);
    }
  }
});

/**
 * Market Scan Endpoint
 */
router.get('/scan', async (req, res) => {
  const SCAN_SYMBOLS = [
    'BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BNB/USDT', 'XRP/USDT',
    'ADA/USDT', 'AVAX/USDT', 'DOGE/USDT', 'DOT/USDT', 'LINK/USDT',
    'POL/USDT', 'NEAR/USDT', 'APT/USDT', 'ARB/USDT', 'OP/USDT',
    'SUI/USDT', 'UNI/USDT', 'LTC/USDT', 'ATOM/USDT', 'TRX/USDT'
  ];

  logger.info('🔍 Iniciando varredura de mercado no servidor...');
  const results = [];

  for (const symbol of SCAN_SYMBOLS) {
    try {
      const analysis = await performDeepAnalysis(symbol);
      results.push(analysis);
    } catch (error) {
      logger.warn(`[Scan] ⚠️ Falha ao analisar ${symbol}:`, error.message);
    }
  }

  const sorted = results.sort((a, b) => b.confidenceScore - a.confidenceScore);
  sendSuccess(res, sorted);
});

// Helper for deep analysis
export async function performDeepAnalysis(rawSymbol, marketType = 'spot') {
  let symbol = rawSymbol.toUpperCase().replace('-', '/');
  if (!symbol.includes('/')) {
    if (symbol.endsWith('USDT')) {
      symbol = symbol.replace('USDT', '/USDT');
    } else {
      symbol = symbol + '/USDT';
    }
  }

  try {
    const [tickerRes, candles1hRes, candlesDailyRes] = await Promise.all([
      exchangeManager.smartFetch('fetchTickerNormalized', symbol),
      exchangeManager.smartFetch('getCandles', symbol, '1h', 100),
      exchangeManager.smartFetch('getCandles', symbol, '1d', 50).catch(() => ({ data: [] }))
    ]);

    const tickerData = tickerRes.data;
    const candles1h = candles1hRes.data;
    const candlesDaily = candlesDailyRes.data;

    if (!Array.isArray(candles1h)) {
      throw new Error(`Erro de estrutura de dados para ${symbol}`);
    }

    if (candles1h.length < 20) throw new Error(`Candles insuficientes para ${symbol}`);

    const tickerForEngine = { 
      lastPrice: tickerData.price, 
      priceChangePercent: tickerData.change24h || 0,
      quoteVolume: tickerData.volume || 0,
      source: tickerRes.meta.source,
      fallbackActive: tickerRes.meta.fallbackActive
    };
    
    return await analyzeAsset(
      symbol.split(':')[0],
      tickerForEngine,
      candles1h,
      candlesDaily,
      tickerRes.meta.source || 'binance',
      marketType
    );
  } catch (err) {
    logger.error(`[Analysis] ❌ Falha crítica em ${symbol}:`, err.message);
    throw err; 
  }
}

// Score helper logic
function computeMarketScore({ indicators, fundingRate, oiIncreasing, fearGreed, btcDominance }) {
  let score = 0;
  let available = 0;
  const breakdown = [];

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

  if (indicators?.adx != null) {
    available++;
    const adx = indicators.adx;
    if (adx > 30)      { score += 15; breakdown.push({ name: 'ADX', pts: 15, max: 15, label: `${adx.toFixed(0)} — Tendência forte`,    color: 'bullish' }); }
    else if (adx > 20) { score += 10; breakdown.push({ name: 'ADX', pts: 10, max: 15, label: `${adx.toFixed(0)} — Tendência moderada`, color: 'neutral' }); }
    else               { score += 5;  breakdown.push({ name: 'ADX', pts: 5,  max: 15, label: `${adx.toFixed(0)} — Tendência fraca`,    color: 'bearish' }); }
  }

  if (indicators?.rsi != null) {
    available++;
    const rsi = indicators.rsi;
    if (rsi >= 50 && rsi <= 65) { score += 10; breakdown.push({ name: 'RSI', pts: 10, max: 10, label: `${rsi.toFixed(0)} — Momentum ideal`,    color: 'bullish' }); }
    else if (rsi > 65)          { score += 6;  breakdown.push({ name: 'RSI', pts: 6,  max: 10, label: `${rsi.toFixed(0)} — Sobrecomprado`,      color: 'neutral' }); }
    else if (rsi < 40)          { score += 2;  breakdown.push({ name: 'RSI', pts: 2,  max: 10, label: `${rsi.toFixed(0)} — Momentum fraco`,     color: 'bearish' }); }
    else                        { score += 5;  breakdown.push({ name: 'RSI', pts: 5,  max: 10, label: `${rsi.toFixed(0)} — Neutro`,            color: 'neutral' }); }
  }

  if (indicators?.volume != null && indicators?.volumeMA != null) {
    available++;
    if (indicators.volume > indicators.volumeMA)
      { score += 10; breakdown.push({ name: 'Volume', pts: 10, max: 10, label: 'Acima da média — força real',   color: 'bullish' }); }
    else
      { score += 5;  breakdown.push({ name: 'Volume', pts: 5,  max: 10, label: 'Abaixo da média — força fraca', color: 'neutral' }); }
  }

  if (fundingRate !== null && fundingRate !== undefined) {
    available++;
    const fr = fundingRate;
    if (fr > 0 && fr < 0.02) { score += 10; breakdown.push({ name: 'Funding Rate', pts: 10, max: 10, label: `${fr.toFixed(4)}% — Saudável`,                color: 'bullish' }); }
    else if (fr >= 0.02)     { score += 5;  breakdown.push({ name: 'Funding Rate', pts: 5,  max: 10, label: `${fr.toFixed(4)}% — Longs sobrecarregados`, color: 'neutral' }); }
    else                     { score += 3;  breakdown.push({ name: 'Funding Rate', pts: 3,  max: 10, label: `${fr.toFixed(4)}% — Negativo (shorts pagam)`, color: 'bearish' }); }
  }

  if (oiIncreasing !== null && oiIncreasing !== undefined) {
    available++;
    if (oiIncreasing) { score += 10; breakdown.push({ name: 'Open Interest', pts: 10, max: 10, label: 'OI crescente — capital entrando',      color: 'bullish' }); }
    else              { score += 5;  breakdown.push({ name: 'Open Interest', pts: 5,  max: 10, label: 'OI estável/queda — capital saíndo',   color: 'neutral' }); }
  }

  if (fearGreed !== null && fearGreed !== undefined) {
    available++;
    if (fearGreed < 30)      { score += 10; breakdown.push({ name: 'Fear & Greed', pts: 10, max: 10, label: `${fearGreed} — Medo extremo (contrarian)`, color: 'bullish' }); }
    else if (fearGreed < 60) { score += 7;  breakdown.push({ name: 'Fear & Greed', pts: 7,  max: 10, label: `${fearGreed} — Moderado`,               color: 'neutral' }); }
    else                     { score += 4;  breakdown.push({ name: 'Fear & Greed', pts: 4,  max: 10, label: `${fearGreed} — Ganância elevada`,         color: 'neutral' }); }
  }

  if (btcDominance !== null && btcDominance !== undefined) {
    available++;
    if (btcDominance < 50) { score += 10; breakdown.push({ name: 'BTC Dominância', pts: 10, max: 10, label: `${btcDominance.toFixed(1)}% — Alt season`,      color: 'bullish' }); }
    else                   { score += 5;  breakdown.push({ name: 'BTC Dominância', pts: 5,  max: 10, label: `${btcDominance.toFixed(1)}% — BTC dominante`, color: 'neutral' }); }
  }

  const missing = 8 - available;
  if (missing > 2) return { score: null, signal: 'INSUFFICIENT', breakdown, available, missing };

  const signal = score >= 70 ? 'LONG' : score <= 30 ? 'SHORT' : 'NEUTRO';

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

export default router;
