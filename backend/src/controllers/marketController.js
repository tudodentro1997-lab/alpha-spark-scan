import { exchangeService } from '../services/exchange/index.js';
import { analyzeAsset } from '../services/analysis/index.js';
import { macroService } from '../services/analysis/macroService.js';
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

    logger.info(`🔍 [ENGINE] Analisando ${symbol} (${marketType})...`);

    const [ticker, k5m, k15m, k1h, k4h, k1d] = await Promise.all([
      exchangeService.smartFetch('fetchTickerNormalized', symbol),
      exchangeService.smartFetch('getCandles', symbol, '5m', 50),
      exchangeService.smartFetch('getCandles', symbol, '15m', 50),
      exchangeService.smartFetch('getCandles', symbol, '1h', 100),
      exchangeService.smartFetch('getCandles', symbol, '4h', 100),
      exchangeService.smartFetch('getCandles', symbol, '1d', 200)
    ]);

    let derivatives = { fundingRate: "indisponível", openInterest: "indisponível" };
    if (marketType === 'futures') {
      try {
        const derivData = await exchangeService.smartFetch('fetchDerivativesNormalized', symbol);
        derivatives = derivData.data;
      } catch (err) {
        logger.warn(`⚠️ [ENGINE] Dados de derivativos indisponíveis para ${symbol}`);
      }
    }

    const analysisData = {
      ticker: ticker.data,
      klines5m: k5m.data,
      klines15m: k15m.data,
      klines1h: k1h.data,
      klines4h: k4h.data,
      klines1d: k1d.data,
      derivatives
    };

    const result = await analyzeAsset(symbol, analysisData, ticker.meta.source, marketType);
    sendSuccess(res, result);
  } catch (error) {
    logger.error(`❌ [ENGINE] Erro ao analisar ${symbol}: ${error.message}`);
    sendError(res, error);
  }
};

export const getScore = async (req, res) => {
  try {
    const macro = await macroService.getMacroData();
    
    // Quick scan of BTC for trend context
    const btcCandles = await exchangeService.smartFetch('getCandles', 'BTC/USDT', '4h', 50);
    const btcCloses = btcCandles.data.map(k => k.close);
    const lastBtc = btcCloses[btcCloses.length - 1];
    const prevBtc = btcCloses[btcCloses.length - 20];
    const btcTrend = lastBtc > prevBtc ? "Bullish" : "Bearish";

    // Build standard MarketScore response
    const score = macro.fearGreed ? (macro.fearGreed * 0.4 + (btcTrend === "Bullish" ? 40 : 10) + (macro.sp500Change > 0 ? 20 : 0)) : 50;
    const finalScore = Math.min(100, Math.max(0, score));

    const breakdown = [
      { 
        name: "Fear & Greed", 
        pts: Math.round(macro.fearGreed / 10 * 2), 
        max: 10, 
        label: macro.fngClassification, 
        color: macro.fearGreed > 60 ? "bullish" : macro.fearGreed < 40 ? "bearish" : "neutral" 
      },
      { 
        name: "BTC Dominance", 
        pts: macro.btcDominance > 50 ? 8 : 4, 
        max: 10, 
        label: `${macro.btcDominance}%`, 
        color: macro.btcDominance > 50 ? "bullish" : "neutral" 
      },
      { 
        name: "Tendência BTC", 
        pts: btcTrend === "Bullish" ? 10 : 2, 
        max: 10, 
        label: btcTrend, 
        color: btcTrend === "Bullish" ? "bullish" : "bearish" 
      },
      { 
        name: "Macro (S&P/DXY)", 
        pts: macro.sp500Change > 0 ? 10 : 3, 
        max: 10, 
        label: `S&P500 ${macro.sp500Change}%`, 
        color: macro.sp500Change > 0 ? "bullish" : "bearish" 
      }
    ];

    const data = {
      score: Math.round(finalScore),
      signal: finalScore > 70 ? "LONG" : finalScore < 30 ? "SHORT" : "NEUTRO",
      breakdown: breakdown.slice(0, 5),
      insight: `Mercado em fase de ${macro.marketPhase}. ${btcTrend === "Bullish" ? "BTC mostrando força" : "BTC em correção"}. Dominância em ${macro.btcDominance}%.`,
      available: breakdown.length,
      missing: 0,
      rawData: {
        price: lastBtc,
        fundingRate: 0.01, // Mock or fetch real if needed
        btcDominance: macro.btcDominance,
        fearGreed: macro.fearGreed,
        sp500: macro.sp500Change,
        dxy: macro.dxyChange
      },
      timestamp: Date.now()
    };

    sendSuccess(res, data);
  } catch (error) {
    logger.error(`❌ [SCORE] Erro: ${error.message}`);
    sendError(res, error);
  }
};

export const getScan = async (req, res) => {
  const SCAN_SYMBOLS = ['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BNB/USDT', 'XRP/USDT', 'ADA/USDT', 'AVAX/USDT'];
  try {
    const results = [];
    for (const symbol of SCAN_SYMBOLS) {
      try {
        // Simpler fetch for scan to avoid heavy latency
        const [ticker, k1h, k4h, k1d] = await Promise.all([
          exchangeService.smartFetch('fetchTickerNormalized', symbol),
          exchangeService.smartFetch('getCandles', symbol, '1h', 50),
          exchangeService.smartFetch('getCandles', symbol, '4h', 50),
          exchangeService.smartFetch('getCandles', symbol, '1d', 100)
        ]);

        // Mock smaller data for analyzeAsset during scan
        const analysisData = {
          ticker: ticker.data,
          klines5m: k1h.data.slice(-5), // Mock
          klines15m: k1h.data.slice(-15), // Mock
          klines1h: k1h.data,
          klines4h: k4h.data,
          klines1d: k1d.data,
          derivatives: null
        };

        const analysis = await analyzeAsset(symbol, analysisData, ticker.meta.source);
        results.push(analysis);
      } catch (err) {
        logger.warn(`[SCAN] Falha em ${symbol}: ${err.message}`);
      }
    }
    sendSuccess(res, results.sort((a, b) => b.signal.score - a.signal.score));
  } catch (error) {
    sendError(res, error);
  }
};
