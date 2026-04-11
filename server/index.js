import express from 'express';
import cors from 'cors';
import http from 'http';
import { exchangeManager } from './exchanges/ExchangeManager.js';
import { unifiedWS } from './exchanges/websocket/UnifiedWS.js';
import { aggregateICOs } from './aggregator.js';
import { analyzeAsset } from './utils/AnalysisEngine.js';

const app = express();
const PORT = 3001;
const server = http.createServer(app);

app.use(cors());
app.use(express.json());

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
 * Global Market Overview Aggregator
 */
app.get('/api/market/overview', async (req, res) => {
  try {
    // 1. Fetch Fear & Greed
    const fngRes = await fetch('https://api.alternative.me/fng/?limit=1');
    const fngData = await fngRes.json();
    const fearGreed = parseInt(fngData.data[0].value);

    // 2. Fetch Global Market Data (CoinGecko)
    const globalRes = await fetch('https://api.coingecko.com/api/v3/global');
    const globalData = await globalRes.json();
    const marketCap = globalData.data.total_market_cap.usd;
    const volume24h = globalData.data.total_volume.usd;
    const btcDominance = globalData.data.market_cap_percentage.btc;
    const ethDominance = globalData.data.market_cap_percentage.eth;

    // 3. Get BTC Price and Top Movers from Hub
    const btcPriceData = await exchangeManager.getPrice('BTC/USDT').catch(() => ({ price: 0 }));
    const topMovers = await exchangeManager.getTopMovers();

    const overview = {
      marketCap,
      volume24h,
      btcDominance: parseFloat(btcDominance.toFixed(1)),
      ethDominance: parseFloat(ethDominance.toFixed(1)),
      fearGreed,
      trend: btcPriceData.price > 60000 ? 'bullish' : 'neutral', // Simplified logic
      btcPrice: btcPriceData.price,
      fundingRate: 0.012, // Placeholder for futures data
      openInterest: 15400000000, // Placeholder
      topGainers: topMovers.gainers,
      topLosers: topMovers.losers,
      timestamp: Date.now()
    };

    // Broadcast update via WS
    unifiedWS.broadcastOverview(overview);

    res.json(overview);
  } catch (error) {
    console.error('❌ Erro no overview aggregation:', error.message);
    res.status(500).json({ error: 'Erro ao agregar dados de mercado.' });
  }
});

/**
 * Technical Analysis Orchestrator Helper
 */
async function performDeepAnalysis(symbol, exchangeId = 'binance') {
  const adapter = exchangeManager.getAdapter(exchangeId) || exchangeManager.getAdapter('binance');
  if (!adapter) throw new Error(`Exchange ${exchangeId} não configurada.`);

  const tickerData = await adapter.exchange.fetchTicker(symbol);
  const klines1h = await adapter.getCandles(symbol, '1h', 100);
  const klinesDaily = await adapter.getCandles(symbol, '1d', 50).catch(() => []);

  // AnalysisEngine expects objects with: open, high, low, close, volume
  // BaseAdapter.getCandles already returns this format now.
  const candles1h = klines1h;
  const candlesDaily = klinesDaily;

  const result = await analyzeAsset(
    symbol, 
    { 
      lastPrice: tickerData.last, 
      priceChangePercent: tickerData.percentage || 0, 
      quoteVolume: tickerData.quoteVolume || tickerData.baseVolume * tickerData.last || 0 
    },
    candles1h,
    candlesDaily,
    exchangeId,
    symbol.includes('USDT') ? 'spot' : 'futures'
  );

  return result;
}

/**
 * Market Scan Endpoint
 */
app.get('/api/market/scan', async (req, res) => {
  const SCAN_SYMBOLS = ["BTC/USDT", "ETH/USDT", "SOL/USDT", "BNB/USDT", "XRP/USDT", "ADA/USDT", "AVAX/USDT", "DOT/USDT", "LINKUSDT", "MATIC/USDT"];
  const results = [];

  console.log('🔍 Iniciando varredura no servidor...');
  
  for (const symbol of SCAN_SYMBOLS) {
    try {
      const analysis = await performDeepAnalysis(symbol);
      if (analysis.scanClassification !== "IGNORAR") {
        results.push(analysis);
      }
    } catch (error) {
      console.warn(`⚠️ Falha ao analisar ${symbol}:`, error.message);
    }
  }

  // Final sorting by score
  const sorted = results.sort((a, b) => b.confidenceScore - a.confidenceScore);
  res.json(sorted);
});

/**
 * Deep Analysis of a specific symbol
 */
app.get('/api/market/analyze/:symbol', async (req, res) => {
  const symbol = req.params.symbol.replace('-', '/').toUpperCase();
  try {
    const analysis = await performDeepAnalysis(symbol);
    res.json(analysis);
  } catch (error) {
    res.status(500).json({ error: error.message });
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

server.listen(PORT, () => {
  console.log(`🚀 Multi-Exchange Hub rodando na porta ${PORT}`);
});

