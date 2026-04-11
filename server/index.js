import express from 'express';
import cors from 'cors';
import http from 'http';
import { exchangeManager } from './exchanges/ExchangeManager.js';
import { unifiedWS } from './exchanges/websocket/UnifiedWS.js';
import { aggregateICOs } from './aggregator.js';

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
    unifiedWS.broadcast(data.exchange, data.symbol, data.price);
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

