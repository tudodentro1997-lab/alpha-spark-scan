import { exchange } from '../services/exchange.js';
import { analyzeAsset } from '../services/analysis/index.js';
import { runRotatingScanner } from '../services/scanner/scannerV2.js';
import { tickerPrefilter, structurePrefilter } from '../services/scanner/prefilter.js';
import { buildHybridTriggerDecision, detectMicroReversalTrigger } from '../services/scanner/hybridTrigger.js';
import { getBacktestStats } from '../services/analysis/backtestService.js';
import { getSignalMetrics } from '../services/signalJournal.js';
import { getSocialSentiment } from '../services/analysis/sentimentService.js';
import { newsService } from '../services/newsService.js';
import { fundamentalService } from '../services/fundamentalService.js';
import { macroService } from '../services/analysis/macroService.js';
import { icoService } from '../services/analysis/icoService.js';
import { geminiService } from '../services/analysis/geminiService.js';
import { sendSuccess, sendError } from '../utils/response.js';
import { analysisCache } from '../utils/cache.js';
import logger from '../utils/logger.js';
import fs from 'fs';

const normalizeAnalysisTimeframe = (value = '1h') => {
  const tf = String(value || '1h').trim().toLowerCase();
  const aliases = {
    '5': '5m',
    'm5': '5m',
    '15': '15m',
    'm15': '15m',
    'h1': '1h',
    'h4': '4h',
    'd': '1d',
    '1day': '1d',
    'day': '1d',
    'daily': '1d',
    'diario': '1d',
    'diário': '1d',
    'multi-timeframe': 'multi',
    'multitimeframe': 'multi',
    'mtf': 'multi',
  };
  const normalized = aliases[tf] || tf;
  const validTFs = ['5m', '15m', '1h', '4h', '1d', '1w', 'multi'];
  return validTFs.includes(normalized) ? normalized : '1h';
};

export const getHealth = (req, res) => {
  sendSuccess(res, { status: "ok", uptime: process.uptime() });
};

export const postChartScreenshotAnalysis = async (req, res) => {
  try {
    const { image, symbol = '', timeframe = '1h', notes = '' } = req.body || {};

    if (!image || typeof image !== 'string') {
      return sendError(res, 'Envie uma captura do grafico para analisar.', 400);
    }

    const normalizedTimeframe = normalizeAnalysisTimeframe(timeframe);
    const result = await geminiService.analyzeChartScreenshot({
      image,
      symbol: String(symbol || '').trim().slice(0, 32),
      timeframe: normalizedTimeframe,
      notes: String(notes || '').trim().slice(0, 600)
    });

    sendSuccess(res, result);
  } catch (error) {
    logger.error(`[CHART-SCREENSHOT] Falha na analise do print: ${error.message}`);
    sendError(res, error, error.statusCode || 500);
  }
};

export const getPrice = async (req, res) => {
  try {
    const { symbol } = req.params;
    const { market = 'spot' } = req.query;
    
    await exchange.initExchange();
    const normalized = exchange.normalizeSymbol(symbol, market);
    
    // Tenta Binance, depois Bybit
    let ticker;
    try {
      const client = exchange.getClient('binance', market);
      ticker = await client.fetchTicker(normalized);
    } catch (e) {
      const client = exchange.getClient('bybit', market);
      ticker = await client.fetchTicker(normalized);
    }

    sendSuccess(res, {
      symbol: normalized,
      price: ticker.last,
      timestamp: Date.now()
    });
  } catch (error) {
    logger.error(`❌ [PRICE] Erro ao buscar ${req.params.symbol}: ${error.message}`);
    sendError(res, error, 404);
  }
};

export const getCandles = async (req, res) => {
  try {
    const { timeframe = '1h', limit = 100, market = 'spot' } = req.query;
    let { symbol } = req.params;
    
    await exchange.initExchange();
    
    const normalizedSymbol = exchange.normalizeSymbol(symbol.replace('-', '/'), market);
    
    logger.info(`📊 [CANDLES] Solicitado: ${symbol} -> ${normalizedSymbol} (${timeframe}) [${market}]`);
    
    await exchange.initExchange();
    
    let activeExchange = 'binance';
    let candles = [];
    
    try {
      const client = exchange.getClient('binance', market);
      candles = await exchange.fetchOHLCV(normalizedSymbol, timeframe, parseInt(limit), 'binance', market);
      if (!candles || candles.length === 0) {
        logger.warn(`⚠️ [CANDLES] Binance retornou vazio para ${normalizedSymbol}`);
        throw new Error("No data on binance");
      }
    } catch (err) {
      logger.info(`🔄 [CANDLES] Tentando Bybit para ${normalizedSymbol}...`);
      candles = await exchange.fetchOHLCV(normalizedSymbol, timeframe, parseInt(limit), 'bybit', market);
      activeExchange = 'bybit';
    }

    if (!candles || candles.length === 0) {
      logger.error(`❌ [CANDLES] Nenhuma das exchanges retornou dados para ${normalizedSymbol}`);
    } else {
      logger.info(`✅ [CANDLES] Sucesso: ${candles.length} candles retornados via ${activeExchange}`);
    }

    sendSuccess(res, candles);
  } catch (error) {
    logger.error(`❌ [CANDLES] Erro ao buscar: ${error.message}`);
    sendError(res, error);
  }
};

export const getAnalyze = async (req, res) => {
  try {
    let { symbol, market: marketType = 'spot', timeframe = '1h' } = req.query;

    if (!symbol) {
      return res.status(400).json({ success: false, error: "Symbol é obrigatório" });
    }

    await exchange.initExchange();
    
    symbol = exchange.normalizeSymbol(symbol, marketType);
    if (!symbol) {
      return res.status(400).json({ success: false, error: "Símbolo inválido ou não suportado." });
    }

    logger.info(`🔍 [ENGINE] Analisando: ${symbol} | Mercado: ${marketType}`);

    let ticker = null;
    let activeExchange = 'binance';
    let finalSymbol = symbol;
    
    const symbolFormats = [
      symbol,
      symbol.replace('/', ''),
      symbol.includes(':') ? symbol.split(':')[0] : symbol,
      `${symbol.split(':')[0]}:USDT`
    ];

    logger.info(`🔄 [ENGINE] Iniciando busca multi-formato para ${symbol}...`);

    tickerSearch: for (const exchangeId of ['binance', 'bybit']) {
      const client = exchange.getClient(exchangeId, marketType);
      for (const format of symbolFormats) {
        try {
          logger.info(`   - Tentando ${exchangeId}: ${format}`);
          const foundTicker = await client.fetchTicker(format);
          if (foundTicker && foundTicker.last) {
            ticker = foundTicker;
            activeExchange = exchangeId;
            finalSymbol = foundTicker.symbol || format;
            logger.info(`   ✅ Ativo encontrado! [${exchangeId}] format: ${format} -> symbol: ${finalSymbol}`);
            break tickerSearch;
          }
        } catch (e) {
          continue; 
        }
      }
    }

    if (!ticker) {
      logger.error(`❌ [ENGINE] Ativo ${symbol} não encontrado.`);
      return sendError(res, `Ativo não encontrado.`, 404);
    }

    const cacheKey = `${finalSymbol}_${marketType}_multi_tf`;
    const cachedResult = analysisCache.get(cacheKey);
    if (cachedResult) {
      return sendSuccess(res, { ...cachedResult, isCached: true });
    }

    let k1m, k5m, k15m, k1h, k4h, k1d, k1w;
    try {
      [k1m, k5m, k15m, k1h, k4h, k1d, k1w] = await Promise.all([
        exchange.fetchOHLCV(finalSymbol, '1m',  40,  activeExchange, marketType).catch(() => []),
        exchange.fetchOHLCV(finalSymbol, '5m',  50,  activeExchange, marketType),
        exchange.fetchOHLCV(finalSymbol, '15m', 50,  activeExchange, marketType),
        exchange.fetchOHLCV(finalSymbol, '1h',  150, activeExchange, marketType),
        exchange.fetchOHLCV(finalSymbol, '4h',  150, activeExchange, marketType),
        exchange.fetchOHLCV(finalSymbol, '1d',  200, activeExchange, marketType),
        exchange.fetchOHLCV(finalSymbol, '1w',  52,  activeExchange, marketType).catch(() => []),
      ]);
    } catch (e) {
      return sendError(res, "Falha ao coletar dados históricos.", 500);
    }

    let derivatives = { fundingRate: 0, openInterest: 0, openInterestUsd: 0, oiHistory: [], oiChangePct: 0 };
    try {
      derivatives = await exchange.fetchDerivatives(finalSymbol, activeExchange, marketType);
      derivatives.orderFlow = await exchange.fetchAggressorFlow(finalSymbol, activeExchange, marketType);
    } catch (err) {}

    const analysisData = {
      ticker: {
        lastPrice:          ticker.last,
        priceChangePercent: ticker.percentage,
        quoteVolume:        ticker.quoteVolume || 0,
        high:               ticker.high,
        low:                ticker.low
      },
      klines5m:  k5m,
      klines15m: k15m,
      klines1h:  k1h,
      klines4h:  k4h,
      klines1d:  k1d,
      klines1w:  k1w,
      derivatives
    };

    const targetTimeframes = ['5m', '15m', '1h', '4h', '1d'];
    const analyses = {};
    const summary = {};

    try {
      await Promise.all(targetTimeframes.map(async (tf) => {
        try {
          const analysis = await analyzeAsset(finalSymbol, analysisData, activeExchange, marketType, tf, {
            requestedTimeframe: tf,
            manualSelectedTimeframe: tf,
            source: 'manual'
          });

          const manualMicroTrigger = detectMicroReversalTrigger(k1m || [], analysis.rawSignal || analysis.signal);
          analysis.hybridTrigger = buildHybridTriggerDecision(analysis, {
            symbol: finalSymbol,
            signal: analysis.rawSignal,
            score100: analysis.confidenceScore
          }, {
            phase: 'trigger',
            microTrigger: manualMicroTrigger
          });

          const base = finalSymbol.includes('/') ? finalSymbol.split('/')[0] : finalSymbol.replace(/USDT.*$/i, '');
          const scannerAsset = {
            base,
            symbol: finalSymbol,
            source: activeExchange,
            volume24h: ticker.quoteVolume || 0
          };
          const tickerGate = tickerPrefilter(scannerAsset, { isFocused: false });
          const structureGate = tickerGate.pass
            ? structurePrefilter(scannerAsset, k1h, { mode: 'safe', isFocused: false })
            : { pass: false, reason: tickerGate.reason };

          let scannerLike = null;
          if (structureGate.pass) {
            scannerLike = await analyzeAsset(finalSymbol, analysisData, activeExchange, marketType, 'multi', {
              skipAI: true,
              source: 'manual_scanner_equivalence',
              useMtfConfluence: true
            });
          }

          analysis.scannerEquivalence = {
            version: 'manual-scanner-equivalence-v1',
            manual: {
              requestedTimeframe: tf,
              executionTF: analysis.executionTF,
              rawSignal: analysis.rawSignal,
              signalStage: analysis.signalStage,
              confidenceScore: analysis.confidenceScore,
              dominantRegime: analysis.marketRegime?.dominantRegime || null,
              regimeAction: analysis.marketRegime?.action || null,
              regimeExecutionScore: analysis.marketRegime?.executionScore ?? null
            },
            scannerPolicy: {
              targetTimeframe: 'multi',
              executionTF: '1h',
              tickerPrefilter: tickerGate,
              structurePrefilter: {
                pass: structureGate.pass,
                reason: structureGate.reason || null,
                isSqueezeCandidate: structureGate.isSqueezeCandidate === true,
                compression: structureGate.compression || null
              },
              scannerWouldAnalyze: structureGate.pass === true
            },
            scannerLike: scannerLike ? {
              rawSignal: scannerLike.rawSignal,
              signalStage: scannerLike.signalStage,
              confidenceScore: scannerLike.confidenceScore,
              isExecutable: scannerLike.isExecutable === true,
              dominantRegime: scannerLike.marketRegime?.dominantRegime || null,
              regimeAction: scannerLike.marketRegime?.action || null,
              regimeExecutionScore: scannerLike.marketRegime?.executionScore ?? null,
              executionBlockers: scannerLike.executionBlockers || []
            } : null,
            difference: scannerLike ? {
              signalDiffers: analysis.rawSignal !== scannerLike.rawSignal,
              stageDiffers: analysis.signalStage !== scannerLike.signalStage,
              regimeDiffers: analysis.marketRegime?.dominantRegime !== scannerLike.marketRegime?.dominantRegime,
              scoreDelta: Number((Number(analysis.confidenceScore || 0) - Number(scannerLike.confidenceScore || 0)).toFixed(1))
            } : {
              signalDiffers: true,
              stageDiffers: true,
              regimeDiffers: true,
              scoreDelta: null
            }
          };

          try { analysis.backtestStats = await getBacktestStats(finalSymbol); } catch (e) {}
          try { analysis.socialSentiment = await getSocialSentiment(finalSymbol); } catch (e) {}
          try { analysis.fundamentals = await fundamentalService.analyze(finalSymbol); } catch (fErr) {}

          analyses[tf] = analysis;
          summary[tf] = analysis.rawSignal || analysis.signal || 'NO_TRADE';
        } catch (err) {
          logger.error(`❌ [ENGINE] Erro ao analisar timeframe ${tf} para ${finalSymbol}: ${err.message}`);
        }
      }));

      const base = finalSymbol.includes('/') ? finalSymbol.split('/')[0] : finalSymbol.replace(/USDT.*$/i, '');
      const responsePayload = {
        isMultiTimeframe: true,
        symbol: finalSymbol,
        name: base,
        price: ticker.last,
        change24h: ticker.percentage || 0,
        marketType,
        summary,
        analyses
      };

      analysisCache.set(cacheKey, responsePayload);
      sendSuccess(res, responsePayload);
    } catch (error) {
      sendError(res, error, 500);
    }
  } catch (error) {
    sendError(res, error, 500);
  }
};

export const getSignalMetricsController = async (req, res) => {
  try {
    const { symbol } = req.query;
    sendSuccess(res, getSignalMetrics({ symbol }));
  } catch (error) {
    sendError(res, error);
  }
};

export const getScore = async (req, res) => {
  try {
    const macro = macroService.getMacroData();
    await exchange.initExchange();
    const btcCandles = await exchange.fetchOHLCV('BTC/USDT', '4h', 50);
    const btcCloses = btcCandles.map(k => k.close);
    const lastBtc = btcCloses[btcCloses.length - 1];
    const prevBtc = btcCloses[btcCloses.length - 20];
    const btcTrend = lastBtc > prevBtc ? "Bullish" : "Bearish";

    const score = macro.fearGreed ? (macro.fearGreed * 0.4 + (btcTrend === "Bullish" ? 40 : 10) + (macro.sp500Change > 0 ? 20 : 0)) : 50;
    const finalScore = Math.min(100, Math.max(0, score));

    const data = {
      score: Math.round(finalScore),
      signal: finalScore > 70 ? "LONG" : finalScore < 30 ? "SHORT" : "NEUTRO",
      insight: `Mercado em fase de ${macro.marketPhase}.`,
      timestamp: Date.now()
    };

    sendSuccess(res, data);
  } catch (error) {
    sendError(res, error);
  }
};

export const getScan = async (req, res) => {
  try {
    const market = req.query.market === 'spot' ? 'spot' : 'futures';
    const mode = req.query.mode === 'aggressive' ? 'aggressive' : 'safe';
    const scanResult = await runRotatingScanner({
      market, mode, executeBebel: false, source: 'rest_scan', scanScope: 'full', respectFocus: false, refreshUniverse: true, forceRestart: true
    });
    sendSuccess(res, scanResult?.results || []);
  } catch (error) {
    sendError(res, error);
  }
};

export const getOverviewData = async () => {
  const macro = macroService.getMacroData();
  const moversPromise = exchange.fetchTopMovers('binance', 100);
  await exchange.initExchange();
  const btcTickerPromise = exchange.getClient('binance', 'spot').fetchTicker('BTC/USDT');

  const [movers, btcTicker] = await Promise.all([
    moversPromise.catch(e => []),
    btcTickerPromise.catch(e => ({ last: 0 }))
  ]);

  return {
    marketCap: macro.totalMarketCap || 2420000000000,
    volume24h: macro.totalVolume24h || 98500000000,
    btcDominance: macro.btcDominance || 52,
    ethDominance: macro.ethDominance || 18.2,
    fearGreed: macro.fearGreed || 50,
    trend: macro.marketPhase?.toLowerCase().includes('bull') ? 'bullish' : macro.marketPhase?.toLowerCase().includes('bear') ? 'bearish' : 'neutral',
    btcPrice: btcTicker.last,
    fundingRate: macro.fundingRate || 0.01,
    openInterest: macro.openInterest || 18500000000,
    oiIncreasing: true,
    derivativesFallback: false,
    topGainers: movers.filter(m => m.change > 0).slice(0, 30),
    topLosers: movers.filter(m => m.change < 0).slice(0, 30),
    btcCorrelation: macro.btcCorrelation || 85,
    recommendedAction: macro.recommendedAction || "Aguardar confirmação de volume."
  };
};

export const getOverview = async (req, res) => {
  try {
    const data = await getOverviewData();
    sendSuccess(res, data);
  } catch (error) {
    logger.error(`❌ [OVERVIEW] Erro: ${error.message}`);
    sendError(res, error);
  }
};

export const getLogs = (req, res) => {
  try {
    const combined = fs.existsSync('backend/logs/combined.log') ? fs.readFileSync('backend/logs/combined.log', 'utf8') : '';
    const errorLog = fs.existsSync('backend/logs/error.log') ? fs.readFileSync('backend/logs/error.log', 'utf8') : '';
    res.json({ success: true, combined: combined.split('\n').slice(-50), errorLog: errorLog.split('\n').slice(-50) });
  } catch(e) { res.json({ error: e.message }); }
};

export const getScanICOs = async (req, res) => {
  try {
    const icos = await icoService.getICOs();
    sendSuccess(res, icos);
  } catch (error) {
    sendError(res, error);
  }
};

export const getExchangeInfo = async (req, res) => {
  try {
    const { market = 'spot' } = req.query;
    await exchange.initExchange();
    let client = exchange.getClient('binance', market);
    let marketsData = client.markets;
    const symbols = Object.values(marketsData)
      .filter(m => market === 'futures' ? m.linear || m.contract : !m.contract)
      .map(m => ({ symbol: m.id, base: m.base, quote: m.quote, type: m.type }));
    sendSuccess(res, { exchange: 'binance', symbols });
  } catch (error) {
    sendError(res, error);
  }
};

export const getNews = async (req, res) => {
  try {
    const news = await newsService.fetchAll();
    sendSuccess(res, news);
  } catch (error) {
    sendError(res, error);
  }
};

export const getFundamentalAnalysis = async (req, res) => {
  try {
    const { symbol } = req.query;
    const analysis = await fundamentalService.analyze(symbol);
    sendSuccess(res, analysis);
  } catch (error) {
    sendError(res, error);
  }
};
