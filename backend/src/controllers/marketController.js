import { exchange } from '../services/exchange.js';
import { analyzeAsset, stageOneQuickScan } from '../services/analysis/index.js';
import { getBacktestStats } from '../services/analysis/backtestService.js';
import { getSignalMetrics } from '../services/signalJournal.js';
import { getSocialSentiment } from '../services/analysis/sentimentService.js';
import { newsService } from '../services/newsService.js';
import { fundamentalService } from '../services/fundamentalService.js';
import { macroService } from '../services/analysis/macroService.js';
import { icoService } from '../services/analysis/icoService.js';
import { sendSuccess, sendError } from '../utils/response.js';
import { analysisCache } from '../utils/cache.js';
import logger from '../utils/logger.js';

export const getHealth = (req, res) => {
  sendSuccess(res, { status: "ok", uptime: process.uptime() });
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
    
    // Normalização centralizada (importante para FUTURES ex: BTC/USDT:USDT)
    const normalizedSymbol = exchange.normalizeSymbol(symbol.replace('-', '/'), market);
    
    logger.info(`📊 [CANDLES] Solicitado: ${symbol} -> ${normalizedSymbol} (${timeframe}) [${market}]`);
    
    await exchange.initExchange();
    
    // Tenta primeiro Binance, depois Bybit se falhar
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

    // Estratégia de Busca Multi-Formato (Binance & Bybit)
    let ticker = null;
    let activeExchange = 'binance';
    let finalSymbol = symbol;
    
    // Lista de formatos para testar (do mais provável para o menos provável)
    const symbolFormats = [
      symbol,                             // Formato normalizado (ex: BTC/USDT)
      symbol.replace('/', ''),            // Formato raw (ex: BTCUSDT)
      symbol.includes(':') ? symbol.split(':')[0] : symbol, // Sem sufixo swap
      `${symbol.split(':')[0]}:USDT`      // Formato swap unificado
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
            finalSymbol = foundTicker.symbol || format; // Usa o símbolo oficial da CCXT
            logger.info(`   ✅ Ativo encontrado! [${exchangeId}] format: ${format} -> symbol: ${finalSymbol}`);
            break tickerSearch; // Encontrou? Para tudo e usa o que funcionou.
          }
        } catch (e) {
          continue; 
        }
      }
    }

    if (!ticker) {
      logger.error(`❌ [ENGINE] Ativo ${symbol} não encontrado após ${symbolFormats.length * 2} tentativas.`);
      return sendError(res, `Ativo não encontrado. Certifique-se de que o símbolo existe na Binance ou Bybit e que você selecionou o mercado correto (${marketType.toUpperCase()}).`, 404);
    }

    const validTFs = ['15m', '1h', '4h', '1d', '1w', 'multi'];
    const resolvedTF = validTFs.includes(timeframe) ? timeframe : '1h';
    const engineTF = 'multi';
    logger.info(`🔍 [ENGINE] Analisando: ${finalSymbol} | Exchange: ${activeExchange} | Mercado: ${marketType} | TF solicitado: ${resolvedTF} | Motor: ${engineTF}`);

    // Fetch historical data
    const cacheKey = `${finalSymbol}_${marketType}_${engineTF}_${resolvedTF}`;
    const cachedResult = analysisCache.get(cacheKey);
    if (cachedResult) {
      logger.info(`⚡ [CACHE] Servindo análise de ${finalSymbol} (${engineTF}/${resolvedTF}) via cache.`);
      return sendSuccess(res, { ...cachedResult, isCached: true });
    }

    // Always fetch all TFs — multi mode and HTF bias need 4h/1d/1w
    let k5m, k15m, k1h, k4h, k1d, k1w;
    try {
      [k5m, k15m, k1h, k4h, k1d, k1w] = await Promise.all([
        exchange.fetchOHLCV(finalSymbol, '5m',  50,  activeExchange, marketType),
        exchange.fetchOHLCV(finalSymbol, '15m', 50,  activeExchange, marketType),
        exchange.fetchOHLCV(finalSymbol, '1h',  150, activeExchange, marketType),
        exchange.fetchOHLCV(finalSymbol, '4h',  150, activeExchange, marketType),
        exchange.fetchOHLCV(finalSymbol, '1d',  200, activeExchange, marketType),
        exchange.fetchOHLCV(finalSymbol, '1w',  52,  activeExchange, marketType).catch(() => []),
      ]);
    } catch (e) {
      logger.error(`❌ [ENGINE] Falha ao coletar OHLCV para ${finalSymbol}: ${e.message}`);
      return sendError(res, "Falha ao coletar dados históricos da exchange.", 500);
    }

    let derivatives = { fundingRate: 0, openInterest: 0, openInterestUsd: 0, oiHistory: [], oiChangePct: 0 };
    try {
      derivatives = await exchange.fetchDerivatives(finalSymbol, activeExchange, marketType);
    } catch (err) {}
    try {
      derivatives.orderFlow = await exchange.fetchAggressorFlow(finalSymbol, activeExchange, marketType);
    } catch (err) {
      derivatives.orderFlow = { available: false, reason: err.message };
    }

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

    try {
      const analysis = await analyzeAsset(finalSymbol, analysisData, activeExchange, marketType, engineTF, {
        requestedTimeframe: resolvedTF,
        source: 'manual'
      });
      
      // Enrich with backtest, sentiment and fundamentals (ENRICHMENTS SHOULD NOT CRASH THE WHOLE ANALYSIS)
      try {
        analysis.backtestStats = await getBacktestStats(finalSymbol);
      } catch (e) {
        logger.warn(`[ANALYSIS] Falha ao obter backtest para ${finalSymbol}: ${e.message}`);
      }

      try {
        analysis.socialSentiment = await getSocialSentiment(finalSymbol);
      } catch (e) {
        logger.warn(`[ANALYSIS] Falha ao obter sentimento para ${finalSymbol}: ${e.message}`);
        analysis.socialSentiment = { score: 50, label: "Neutro (Offline)", mentions24h: 0 };
      }
      
      try {
        analysis.fundamentals = await fundamentalService.analyze(finalSymbol);
      } catch (fErr) {
        logger.warn(`[ANALYSIS] Falha ao obter dados fundamentais para ${finalSymbol}: ${fErr.message}`);
        analysis.fundamentals = null;
      }

      // Guardar no cache por 1 minuto
      analysisCache.set(cacheKey, analysis);

      logger.info(`✅ [ENGINE] Análise concluída: ${finalSymbol} (Signal: ${analysis.signal})`);
      sendSuccess(res, analysis);
    } catch (error) {
      logger.error(`❌ [ENGINE] Erro no processamento de ${finalSymbol}: ${error.message}`);
      const msg = error.message || '';
      if (msg.includes('Dados insuficientes')) {
        return res.status(422).json({ success: false, message: msg });
      }
      sendError(res, error, 500);
    }
  } catch (error) {
    logger.error(`❌ [ENGINE] Erro crítico no getAnalyze: ${error.message}`);
    sendError(res, error, 500);
  }
};

export const getSignalMetricsController = async (req, res) => {
  try {
    const { symbol } = req.query;
    sendSuccess(res, getSignalMetrics({ symbol }));
  } catch (error) {
    logger.error(`[SIGNAL METRICS] Erro: ${error.message}`);
    sendError(res, error);
  }
};

export const getScore = async (req, res) => {
  try {
    const macro = macroService.getMacroData();
    
    // Quick scan of BTC for trend context
    await exchange.initExchange();
    const btcCandles = await exchange.fetchOHLCV('BTC/USDT', '4h', 50);
    const btcCloses = btcCandles.map(k => k.close);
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
        fundingRate: macro.fundingRate || 0.01,
        btcDominance: macro.btcDominance,
        fearGreed: macro.fearGreed,
        openInterest: macro.openInterest,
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
  const SCAN_SYMBOLS = ['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BNB/USDT', 'XRP/USDT', 'ADA/USDT', 'AVAX/USDT', 'DOT/USDT', 'MATIC/USDT', 'LINK/USDT'];
  try {
    const results = [];
    await exchange.initExchange();
    
    // Process in smaller batches to avoid rate limiting
    for (const symbol of SCAN_SYMBOLS) {
      try {
        logger.info(`📡 [SCAN] Processando ${symbol}...`);
        
        const [ticker, k5m, k15m, k1h, k4h, k1d, derivatives] = await Promise.all([
          exchange.exchange.fetchTicker(symbol),
          exchange.fetchOHLCV(symbol, '5m', 50),
          exchange.fetchOHLCV(symbol, '15m', 50),
          exchange.fetchOHLCV(symbol, '1h', 50),
          exchange.fetchOHLCV(symbol, '4h', 50),
          exchange.fetchOHLCV(symbol, '1d', 100),
          exchange.fetchDerivatives(symbol, 'binance', 'futures').catch(() => (
            { fundingRate: 0, openInterest: 0, openInterestUsd: 0, oiHistory: [], oiChangePct: 0 }
          ))
        ]);

        const analysisData = {
          ticker: {
            lastPrice: ticker.last,
            priceChangePercent: ticker.percentage,
            quoteVolume: ticker.quoteVolume || 0,
            high: ticker.high,
            low: ticker.low
          },
          klines5m: k5m,
          klines15m: k15m,
          klines1h: k1h,
          klines4h: k4h,
          klines1d: k1d,
          derivatives
        };
        try {
          derivatives.orderFlow = await exchange.fetchAggressorFlow(symbol, 'binance', 'futures');
        } catch (flowErr) {
          derivatives.orderFlow = { available: false, reason: flowErr.message };
        }

        const analysis = await analyzeAsset(symbol, analysisData, 'binance', 'futures', 'multi', { skipAI: true });
        results.push(analysis);
      } catch (err) {
        logger.warn(`[SCAN] Falha em ${symbol}: ${err.message}`);
      }
    }
    
    sendSuccess(res, results.sort((a, b) => b.confidenceScore - a.confidenceScore));
  } catch (error) {
    logger.error(`❌ [SCAN] Erro crítico: ${error.message}`);
    sendError(res, error);
  }
};

export const getOverview = async (req, res) => {
  try {
    const macro = macroService.getMacroData();
    const moversPromise = exchange.fetchTopMovers('binance', 100);
    await exchange.initExchange();
    const btcTickerPromise = exchange.getClient('binance', 'spot').fetchTicker('BTC/USDT');

    const [movers, btcTicker] = await Promise.all([
      moversPromise.catch(e => []),
      btcTickerPromise.catch(e => ({ last: 0 }))
    ]);

    const data = {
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
    
    // Tenta carregar da Binance
    let activeExchange = 'binance';
    let marketsData;
    
    try {
      const client = exchange.getClient('binance', market);
      marketsData = client.markets;
      if (!marketsData || Object.keys(marketsData).length === 0) throw new Error("No markets");
    } catch (err) {
      const client = exchange.getClient('bybit', market);
      marketsData = client.markets;
      activeExchange = 'bybit';
    }

    const symbols = Object.values(marketsData)
      .filter(m => market === 'futures' ? m.linear || m.contract : !m.contract)
      .map(m => ({
        symbol: m.id,
        base: m.base,
        quote: m.quote,
        type: m.type
      }));

    sendSuccess(res, { exchange: activeExchange, symbols });
  } catch (error) {
    sendError(res, error);
  }
};

export const getNews = async (req, res) => {
  try {
    const news = await newsService.fetchAll();
    sendSuccess(res, news);
  } catch (error) {
    logger.error(`❌ [NEWS] Erro: ${error.message}`);
    sendError(res, error);
  }
};

export const getFundamentalAnalysis = async (req, res) => {
  try {
    const { symbol } = req.query;
    if (!symbol) return res.status(400).json({ success: false, error: "Symbol é obrigatório" });
    
    const analysis = await fundamentalService.analyze(symbol);
    sendSuccess(res, analysis);
  } catch (error) {
    logger.error(`❌ [FUNDAMENTAL] Erro ao analisar ${req.query.symbol}: ${error.message}`);
    sendError(res, error, error.message?.includes('não encontrada') ? 404 : 500);
  }
};
