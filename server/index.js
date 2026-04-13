import express from 'express';
import cors from 'cors';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

import { exchangeManager } from './exchanges/ExchangeManager.js';
import { unifiedWS } from './websocket.js';
import { logger } from './logger.js';
import { sendSuccess, sendError } from './response.js';

// Modular Routes
import marketRoutes, { performDeepAnalysis } from './routes/market.js';
import authRoutes from './auth-routes.js';
import { aggregateICOs } from './aggregator.js';

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 3001;

// Fix __dirname for ESM
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ================== MIDDLEWARE ==================

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || 
        origin.includes('localhost') || 
        origin.includes('127.0.0.1') ||
        origin.includes('lovable.app') || 
        origin.includes('gptengineer.run') || 
        origin.includes('lovableproject.com')) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true
}));

app.use(express.json());

// Global Request Logger
app.use((req, res, next) => {
  logger.info(`${req.method} ${req.url}`);
  next();
});

// ================== INITIALIZATION ==================

(async () => {
  try {
    await exchangeManager.initialize();
    logger.info('✅ Exchange Manager pronto.');
  } catch (err) {
    logger.error('❌ Falha crítica ao inicializar ExchangeManager:', err.message);
  }
})();

// ================== ROUTES ==================

app.use('/api/auth', authRoutes);
app.use('/api/market', marketRoutes);

// Health Check
app.get('/api/health', (req, res) => sendSuccess(res, { status: 'ok', uptime: process.uptime() }));

// Legacy ICO Enpoint
app.get('/api/scan-icos', async (req, res) => {
  try {
    const results = await aggregateICOs();
    sendSuccess(res, results);
  } catch (error) {
    sendError(res, error);
  }
});

// API 404
app.use('/api', (req, res) => {
  return sendError(res, new Error(`API route not found: ${req.originalUrl}`), 404);
});

// ================== STATIC FRONTEND ==================

// Serve static files from React build
app.use(express.static(path.join(__dirname, 'dist')));

// SPA fallback (Express 5 SAFE)
// This must be after all specific routes
app.use((req, res, next) => {
  // If it's an API request that reached here, it's already handled by /api 404 above.
  // This is for frontend routes and static files not found.
  if (req.url.startsWith('/api')) return next();
  
  res.sendFile(path.join(__dirname, 'dist', 'index.html'), (err) => {
    if (err) {
      logger.error('❌ Erro ao servir frontend:', err.message);
      res.status(500).send('Erro ao carregar frontend');
    }
  });
});

// ================== ERROR HANDLER ==================

app.use((err, req, res, next) => {
  logger.error('Unhandled Exception:', err);
  sendError(res, err, err.status || 500);
});

// ================== WEBSOCKET ==================

unifiedWS.initialize(server);

// WS Scan Logic integration
async function runStreamingScan(options = {}) {
  const marketType = options.market || 'spot';
  const SCAN_SYMBOLS = [
    'BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BNB/USDT', 'XRP/USDT',
    'ADA/USDT', 'AVAX/USDT', 'DOGE/USDT', 'DOT/USDT', 'LINK/USDT',
    'POL/USDT', 'NEAR/USDT', 'APT/USDT', 'ARB/USDT', 'OP/USDT',
    'SUI/USDT', 'UNI/USDT', 'LTC/USDT', 'ATOM/USDT', 'TRX/USDT'
  ];

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  logger.info(`🔍 [WS] Iniciando varredura streaming (${marketType.toUpperCase()})...`);
  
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
      logger.info(`[WS Scan] ✅ ${symbol} finalizado.`);
    } catch (error) {
      logger.warn(`[WS Scan] ⚠️ Falha em ${symbol}:`, error.message);
      unifiedWS.broadcastScanUpdate('ERRO', `Falha ao analisar ${symbol}: ${error.message.substring(0, 40)}...`, symbol);
    }
  }

  unifiedWS.broadcastScanComplete(SCAN_SYMBOLS.length);
}

unifiedWS.onStartScan(runStreamingScan);

// Debug upgrade
server.on('upgrade', (req, socket, head) => {
  const ip = req.socket.remoteAddress;
  logger.info(`⚡ [WS Upgrade Request] de ${ip} para ${req.url}`);
});

// ================== START ==================

server.listen(PORT, '0.0.0.0', () => {
  logger.info(`🚀 Multi-Exchange Hub rodando na porta ${PORT}`);
});
