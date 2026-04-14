import { exchangeService } from '../services/exchange/index.js';
import { analyzeAsset } from '../services/analysis/index.js';
import { sendSuccess, sendError } from '../utils/response.js';
import logger from '../utils/logger.js';

export const getHealth = (req, res) => {
  sendSuccess(res, { status: "ok", uptime: process.uptime() });
};

export const getPrice = async (req, res) => {
  try {
    const symbol = req.params.symbol.replace('-', '/').toUpperCase();
    const data = await exchangeService.getPrice(symbol);
    sendSuccess(res, data);
  } catch (error) {
    sendError(res, error);
  }
};

export const getAnalyze = async (req, res) => {
  try {
    const symbol = req.params.symbol.replace('-', '/').toUpperCase();
    const marketType = req.query.market || 'spot';

    const [ticker, candles1h] = await Promise.all([
      exchangeService.smartFetch('fetchTickerNormalized', symbol),
      exchangeService.smartFetch('getCandles', symbol, '1h', 100)
    ]);

    const result = await analyzeAsset(symbol, ticker.data, candles1h.data, null, ticker.meta.source, marketType);
    sendSuccess(res, result);
  } catch (error) {
    sendError(res, error);
  }
};

export const getScan = async (req, res) => {
  const SCAN_SYMBOLS = ['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BNB/USDT', 'XRP/USDT'];
  try {
    const results = [];
    for (const symbol of SCAN_SYMBOLS) {
      try {
        const [ticker, candles1h] = await Promise.all([
          exchangeService.smartFetch('fetchTickerNormalized', symbol),
          exchangeService.smartFetch('getCandles', symbol, '1h', 100)
        ]);
        const analysis = await analyzeAsset(symbol, ticker.data, candles1h.data, null, ticker.meta.source);
        results.push(analysis);
      } catch (err) {
        logger.warn(`[SCAN] Falha em ${symbol}: ${err.message}`);
      }
    }
    sendSuccess(res, results.sort((a, b) => b.confidenceScore - a.confidenceScore));
  } catch (error) {
    sendError(res, error);
  }
};
