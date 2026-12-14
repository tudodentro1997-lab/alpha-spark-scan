import { exchange } from '../services/exchange.js';
import { analyzeAsset } from '../services/analysis/index.js';
import { buildTraditionalTradePlan } from '../services/analysis/traditionalTradePlanEngine.js';
import { runRotatingScanner } from '../services/scanner/scannerV2.js';
import { GLOBAL_AUTOSCAN_PROFILE } from '../services/scanner/automaticScanProfile.js';
import { tickerPrefilter, structurePrefilter } from '../services/scanner/prefilter.js';
import { buildHybridTriggerDecision, detectRegimeMicroTrigger } from '../services/scanner/hybridTrigger.js';
import { getBacktestStats } from '../services/analysis/backtestService.js';
import { getSignalMetrics, recordSignal } from '../services/signalJournal.js';
import { getSocialSentiment } from '../services/analysis/sentimentService.js';
import { newsService } from '../services/newsService.js';
import { fundamentalService } from '../services/fundamentalService.js';
import { fundamentalEntryAnalysisService } from '../services/fundamentalEntryAnalysisService.js';
import { createSharedLoader, loadManualSharedEnrichments } from '../services/manualAnalysisPipeline.js';
import { beginManualAnalysis, endManualAnalysis } from '../services/analysisWorkloadCoordinator.js';
import { getAssetDnaProfile } from '../services/analysis/assetDnaProfile.js';
import { getAutoSignalFeed } from '../services/autoSignalFeedService.js';
import { canAccessMarket, MARKET_FEATURES } from '../services/marketAccessPolicy.js';
import { normalizeClosedCandles } from '../services/analysis/closedCandleNormalizer.js';
import { buildManualAnalysisCacheKey } from '../services/manualAnalysisCacheIdentity.js';
import { macroService } from '../services/analysis/macroService.js';
import { icoService } from '../services/analysis/icoService.js';
import { geminiService } from '../services/analysis/geminiService.js';
import { sendSuccess, sendError } from '../utils/response.js';
import { analysisCache } from '../utils/cache.js';
import { limitConcurrency } from '../utils/concurrency.js';
import { isAdminUser } from '../middlewares/auth.js';
import logger from '../utils/logger.js';
import mongoose from 'mongoose';
import { getLastDbWriteError } from '../utils/dbErrorTracker.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RADAR_REPORTS_DIR = path.resolve(__dirname, '../../data/reports');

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

const normalizeScreenshotMarket = (value = 'spot') => {
  const market = String(value || 'spot').trim().toLowerCase();
  if (market === 'stocks') return 'stock';
  if (market === 'commodities') return 'commodity';
  if (['forex', 'stock', 'commodity'].includes(market)) return market;
  return market === 'spot' ? 'spot' : 'futures';
};

const normalizeMarketForUser = (req, value = 'spot') => {
  const requested = normalizeScreenshotMarket(value);
  // Normal users can access futures as well to follow the same mode as admin.
  return requested;
};

const isTraditionalMarketType = (marketType = '') => (
  ['forex', 'stock', 'stocks', 'commodity', 'commodities'].includes(String(marketType || '').toLowerCase())
);

const buildSupportResistanceFromCandles = (candles = [], marketType = 'stock', symbol = '') => {
  const valid = (candles || [])
    .filter(c => [c?.high, c?.low].every(value => Number.isFinite(Number(value))));
  if (valid.length === 0) return [];
  const highs = valid.map(c => Number(c.high));
  const lows = valid.map(c => Number(c.low));
  const maxHigh = Math.max(...highs);
  const minLow = Math.min(...lows);
  const mid = (maxHigh + minLow) / 2;
  const isForex = String(marketType).toLowerCase() === 'forex';
  const isJpy = isForex && String(symbol || '').toUpperCase().includes('JPY');
  const precision = isForex ? (isJpy ? 3 : 5) : 2;
  return [minLow, mid, maxHigh].map(value => Number(value.toFixed(precision)));
};

const applyTraditionalManualPlan = (analysis = {}, context = {}) => {
  const { marketType, symbol, price, candles = [] } = context;
  if (!isTraditionalMarketType(marketType)) return analysis;

  const direction = directionFromAnalysis(analysis);
  const levels = buildSupportResistanceFromCandles(candles, marketType, symbol);
  const plan = buildTraditionalTradePlan({
    marketType,
    symbol,
    direction,
    price: Number(analysis.analysisPrice || analysis.price || analysis.entryPrice || price || 0),
    supportResistance: levels
  });

  const executionBlockers = plan.valid
    ? (analysis.executionBlockers || [])
    : [
        ...(analysis.executionBlockers || []),
        'TRADITIONAL_MANUAL_PLAN_NOT_OPERATIONAL',
        ...(plan.blockers || [])
      ];
  const executionWarnings = [
    ...(analysis.executionWarnings || []),
    'Mercado tradicional. Plano informativo validado por regras especificas do mercado.',
    ...(plan.warnings || [])
  ];
  const shouldDowngrade = !plan.valid && direction !== 'NO_TRADE';

  return {
    ...analysis,
    signalStage: shouldDowngrade ? 'WATCHING' : analysis.signalStage,
    isExecutable: false,
    blockedByGuard: shouldDowngrade ? true : analysis.blockedByGuard,
    executionBlockers,
    executionWarnings,
    noTradeReason: shouldDowngrade
      ? 'Plano tradicional nao possui entrada/stop/alvo com qualidade operacional suficiente.'
      : analysis.noTradeReason,
    entryPrice: plan.entry || analysis.entryPrice,
    entry: plan.entry || analysis.entry,
    stopLoss: plan.stopLoss || analysis.stopLoss,
    takeProfit1: plan.takeProfit1 || analysis.takeProfit1,
    takeProfit2: plan.takeProfit2 || analysis.takeProfit2,
    takeProfit3: plan.takeProfit3 || analysis.takeProfit3,
    riskReward: plan.riskReward || analysis.riskReward,
    tradeStrategy: {
      ...(analysis.tradeStrategy || {}),
      entry: plan.entry || analysis.tradeStrategy?.entry || analysis.entryPrice,
      plannedEntry: plan.entry || analysis.tradeStrategy?.plannedEntry || analysis.entryPrice,
      stopLoss: plan.stopLoss || analysis.tradeStrategy?.stopLoss || analysis.stopLoss,
      takeProfit: plan.takeProfit1 || analysis.tradeStrategy?.takeProfit || analysis.takeProfit1,
      takeProfit2: plan.takeProfit2 || analysis.tradeStrategy?.takeProfit2 || analysis.takeProfit2,
      takeProfit3: plan.takeProfit3 || analysis.tradeStrategy?.takeProfit3 || analysis.takeProfit3,
      riskReward: plan.riskReward || analysis.tradeStrategy?.riskReward || analysis.riskReward,
      netRiskReward: plan.netRiskReward || analysis.tradeStrategy?.netRiskReward || 0,
      tpSource: plan.targetSource || analysis.tradeStrategy?.tpSource || 'traditional_manual_plan',
      stopLossReason: `Plano manual tradicional por ${plan.stopSource || 'estrutura indisponivel'}.`,
      takeProfitReason: `Alvo manual tradicional por ${plan.targetSource || 'estrutura indisponivel'}.`,
      hasStructuralTarget: plan.targetSource === 'structure',
      hasStructuralTP1: plan.targetSource === 'structure',
      traditionalTradePlan: plan
    },
    traditionalManualPlan: plan
  };
};

const directionFromVisual = (result = {}) => {
  const decision = String(result.decision || '').toUpperCase();
  const bias = String(result.bias || '').toUpperCase();
  if (decision.includes('COMPR') || bias.includes('ALTA')) return 'LONG';
  if (decision.includes('VEND') || bias.includes('BAIX')) return 'SHORT';
  return 'NO_TRADE';
};

const directionFromAnalysis = (analysis = {}) => {
  const signal = String(analysis.rawSignal || analysis.signal || '').toUpperCase();
  if (signal.includes('LONG')) return 'LONG';
  if (signal.includes('SHORT')) return 'SHORT';
  return 'NO_TRADE';
};

const buildManualTimeframeSummary = (analysis = {}) => {
  const verdict = analysis.manualEntryVerdict || {};
  const direction = verdict.direction || directionFromAnalysis(analysis);
  const blockers = [
    ...(analysis.executionBlockers || []),
    ...(analysis.entryTiming?.blockers || [])
  ].filter(Boolean);
  const blocked = verdict.entryNow === false && direction !== 'NO_TRADE' &&
    (blockers.length > 0 || ['WAIT_PULLBACK', 'LATE_ENTRY_BLOCKED', 'SCOUT_ONLY', 'DIRECTION_ONLY'].includes(verdict.status || analysis.opportunityState));
  return {
    direction,
    displaySignal: direction === 'NO_TRADE'
      ? 'NO_TRADE'
      : verdict.entryNow
        ? `${direction} - entrada liberada`
        : `Direcao: ${direction}. Entrada agora: ${blocked ? 'NAO LIBERADA' : 'aguardar confirmacao'}`,
    entryStatus: verdict.status || (analysis.isExecutable ? 'ENTRY_RELEASED' : blocked ? 'WAIT_PULLBACK' : 'DIRECTION_ONLY'),
    stage: analysis.signalStage || 'NEUTRAL',
    opportunityState: analysis.opportunityState || null,
    isExecutable: analysis.isExecutable === true,
    blocked,
    blockers,
    waitReason: verdict.reason || analysis.validationPlan?.waitReason || analysis.noTradeReason || null,
    nextAction: verdict.nextAction || analysis.entryTiming?.presentation?.nextAction || analysis.validationPlan?.activeScenario?.triggerText || null
  };
};

const visualRegimeToDominant = (regime = '') => {
  const value = String(regime || '').toUpperCase();
  if (value.includes('SQUEEZE') || value.includes('COMPRESS')) return 'SQUEEZE';
  if (value.includes('REVERS')) return 'REVERSAL';
  if (value.includes('ROMP') || value.includes('BREAK')) return 'BREAKOUT';
  if (value.includes('LATER') || value.includes('RANGE')) return 'RANGE';
  if (value.includes('TEND')) return 'TREND';
  return 'UNKNOWN';
};

const buildVisualJournalAnalysis = (result = {}, meta = {}) => {
  const direction = directionFromVisual(result);
  const symbol = meta.symbol || result.symbol;
  if (!symbol || String(symbol).toUpperCase() === 'NAO_INFORMADO') return null;

  return {
    symbol,
    marketType: meta.marketType,
    rawSignal: direction,
    signal: direction === 'LONG' ? 'LONG' : direction === 'SHORT' ? 'SHORT' : 'NO_TRADE',
    confidenceScore: Number(result.confidence || 0),
    score100: Number(result.confidence || 0),
    signalStage: direction === 'NO_TRADE' ? 'WATCHING' : 'SETUP',
    isExecutable: false,
    setupQuality: 'SCREENSHOT_VISUAL_ONLY',
    setupType: result.setup || null,
    analysisMode: 'screenshot',
    executionTF: meta.timeframe || result.timeframe || null,
    executionBlockers: ['SCREENSHOT_VISUAL_ONLY_API_REQUIRED'],
    noTradeReason: 'Captura de tela exige validacao por candles reais antes de qualquer execucao.',
    marketRegime: {
      version: 'screenshot-visual-regime-v1',
      dominantRegime: visualRegimeToDominant(result.regime),
      action: result.decision || 'AGUARDAR',
      confidence: Number(result.confidence || 0),
      regimeScore: Number(result.confidence || 0) / 10,
      executionScore: 0,
      direction,
      scoreVector: {},
      conflicts: [],
      executionPolicy: {
        version: 'screenshot-visual-policy-v1',
        suggestedRouter: 'visual_context_only',
        regimeAllowsExecution: false,
        requiredTrigger: 'Validar com API/candles fechados.',
        blockers: ['SCREENSHOT_VISUAL_ONLY_API_REQUIRED'],
        hardBlockers: ['SCREENSHOT_VISUAL_ONLY_API_REQUIRED'],
        softBlockers: [],
        scoreCaps: [{ cap: 0, reason: 'SCREENSHOT_VISUAL_ONLY_API_REQUIRED', severity: 'hard' }]
      }
    }
  };
};

const buildApiValidationVerdict = (visualDirection, apiDirection, analysis) => {
  if (visualDirection === 'NO_TRADE' && apiDirection === 'NO_TRADE') {
    return {
      status: 'AMBOS_AGUARDAM',
      agreement: 'ALINHADO',
      summary: 'Print e API indicam que ainda nao existe entrada clara.',
      recommendation: 'Aguardar novo gatilho antes de qualquer ordem.'
    };
  }
  if (visualDirection !== 'NO_TRADE' && visualDirection === apiDirection) {
    return {
      status: analysis.isExecutable ? 'API_CONFIRMA_MAS_NAO_EXECUTA_PRINT' : 'API_CONFIRMA_DIRECAO',
      agreement: 'ALINHADO',
      summary: 'A API confirma a mesma direcao vista no print.',
      recommendation: analysis.isExecutable
        ? 'A tese existe nos candles reais, mas print continua sendo apoio. Nexus so executa pelo fluxo real do Radar/API.'
        : 'Monitorar confirmacao: ainda falta virar entrada executavel pelo motor real.'
    };
  }
  if (visualDirection !== 'NO_TRADE' && apiDirection === 'NO_TRADE') {
    return {
      status: 'PRINT_SEM_CONFIRMACAO_API',
      agreement: 'DIVERGENTE',
      summary: 'O print parece ter direcao, mas os candles reais ainda nao confirmam entrada.',
      recommendation: 'Nao executar. Esperar candle fechado, fluxo, reteste ou estrutura confirmar.'
    };
  }
  if (visualDirection === 'NO_TRADE' && apiDirection !== 'NO_TRADE') {
    return {
      status: 'API_VIU_TEXTO_NAO_VIU',
      agreement: 'PARCIAL',
      summary: 'A API encontrou uma tese que nao ficou clara no print.',
      recommendation: 'Dar prioridade aos candles reais e revisar o grafico ao vivo.'
    };
  }
  return {
    status: 'CONFLITO_DIRECIONAL',
    agreement: 'CONFLITO',
    summary: 'Print e API apontam direcoes diferentes.',
    recommendation: 'Nao executar. Conferir ativo, timeframe, candle fechado e se o print esta atualizado.'
  };
};

async function resolveTickerForAnalysis(rawSymbol, marketType = 'spot') {
  await exchange.initExchange();
  const normalizedInput = exchange.normalizeSymbol(String(rawSymbol || '').replace('-', '/'), marketType);
  const baseSymbol = normalizedInput || String(rawSymbol || '').trim().toUpperCase();
  const symbolFormats = [
    baseSymbol,
    baseSymbol.replace('/', ''),
    baseSymbol.includes(':') ? baseSymbol.split(':')[0] : baseSymbol,
    `${baseSymbol.split(':')[0]}:USDT`
  ];

  for (const exchangeId of ['binance', 'bybit']) {
    const client = exchange.getClient(exchangeId, marketType);
    for (const format of symbolFormats) {
      try {
        const ticker = await client.fetchTicker(format);
        if (ticker && ticker.last) {
          return {
            ticker,
            activeExchange: exchangeId,
            finalSymbol: ticker.symbol || format
          };
        }
      } catch (error) {
        continue;
      }
    }
  }

  throw new Error('Ativo nao encontrado para validar o print com API.');
}

async function validateScreenshotWithApi({ symbol, timeframe, marketType, visualResult }) {
  const resolved = await resolveTickerForAnalysis(symbol, marketType);
  const { ticker, activeExchange, finalSymbol } = resolved;
  const [k5m, k15m, k1h, k4h, k1d, k1w] = await Promise.all([
    exchange.fetchOHLCV(finalSymbol, '5m', 50, activeExchange, marketType),
    exchange.fetchOHLCV(finalSymbol, '15m', 50, activeExchange, marketType),
    exchange.fetchOHLCV(finalSymbol, '1h', 150, activeExchange, marketType),
    exchange.fetchOHLCV(finalSymbol, '4h', 150, activeExchange, marketType),
    exchange.fetchOHLCV(finalSymbol, '1d', 200, activeExchange, marketType),
    exchange.fetchOHLCV(finalSymbol, '1w', 52, activeExchange, marketType).catch(() => [])
  ]);

  let derivatives = { available: false, fundingRate: null, openInterest: null, openInterestUsd: null, oiHistory: [], oiChangePct: null, unavailableReason: 'DERIVATIVES_NOT_LOADED' };
  try {
    derivatives = await exchange.fetchDerivatives(finalSymbol, activeExchange, marketType);
    derivatives.orderFlow = await exchange.fetchAggressorFlow(finalSymbol, activeExchange, marketType);
  } catch (error) {}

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
    klines1w: k1w,
    derivatives
  };

  const targetTimeframe = timeframe === 'multi' ? 'multi' : timeframe;
  const analysis = await analyzeAsset(finalSymbol, analysisData, activeExchange, marketType, targetTimeframe, {
    requestedTimeframe: targetTimeframe,
    manualSelectedTimeframe: targetTimeframe,
    source: 'screenshot_api_validation',
    skipAI: true,
    useMtfConfluence: true
  });

  const visualDirection = directionFromVisual(visualResult);
  const apiDirection = directionFromAnalysis(analysis);
  const verdict = buildApiValidationVerdict(visualDirection, apiDirection, analysis);

  recordSignal(analysis, {
    source: 'screenshot_api_validation',
    mode: 'screenshot',
    marketType,
    decisionStatus: verdict.status,
    opportunityStage: 'SCREENSHOT_API_VALIDATION',
    rejectionReason: analysis.executionBlockers?.[0] || verdict.status,
    executionOutcome: 'VISUAL_VALIDATION_ONLY'
  });

  return {
    version: 'chart-screenshot-api-validation-v1',
    available: true,
    marketType,
    exchange: activeExchange,
    symbol: finalSymbol,
    timeframe: targetTimeframe,
    price: ticker.last,
    visualDirection,
    apiDirection,
    status: verdict.status,
    agreement: verdict.agreement,
    summary: verdict.summary,
    recommendation: verdict.recommendation,
    screenshotCanExecute: false,
    nexusCanExecuteFromScreenshot: false,
    apiSignalStage: analysis.signalStage,
    apiIsExecutable: analysis.isExecutable === true,
    apiScore: analysis.confidenceScore,
    apiRegime: analysis.marketRegime?.dominantRegime || null,
    apiRegimeAction: analysis.marketRegime?.action || null,
    apiExecutionScore: analysis.marketRegime?.executionScore ?? null,
    apiExecutionBlockers: analysis.executionBlockers || [],
    nextTrigger: analysis.marketRegime?.nextTrigger || analysis.noTradeReason || analysis.signalReason || null,
    warnings: [
      'Captura de tela nao executa ordem.',
      'A decisao operacional oficial vem dos candles fechados e do Nexus/Radar.'
    ],
    checkedAt: new Date().toISOString()
  };
}

export const getHealth = (req, res) => {
  const mongooseState = mongoose.connection.readyState;
  const states = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting' };
  
  const payload = {
    status: "ok",
    uptime: process.uptime(),
    database: {
      connection: states[mongooseState] || 'unknown'
    }
  };
  
  const lastError = getLastDbWriteError();
  if (lastError) {
    payload.database.lastWriteError = lastError;
    const errorAge = Date.now() - new Date(lastError.timestamp).getTime();
    // Se o erro ocorreu nos últimos 15 minutos, marca o status como degradado (visível no painel admin)
    if (errorAge < 15 * 60 * 1000) {
      payload.status = "degraded";
    }
  }
  
  sendSuccess(res, payload);
};

export const postChartScreenshotAnalysis = async (req, res) => {
  try {
    const { image, symbol = '', timeframe = '1h', notes = '', market = 'spot' } = req.body || {};

    if (!image || typeof image !== 'string') {
      return sendError(res, 'Envie uma captura do grafico para analisar.', 400);
    }

    const normalizedTimeframe = normalizeAnalysisTimeframe(timeframe);
    const marketType = normalizeMarketForUser(req, market);
    const requestedSymbol = String(symbol || '').trim().slice(0, 32);
    const result = await geminiService.analyzeChartScreenshot({
      image,
      symbol: requestedSymbol,
      timeframe: normalizedTimeframe,
      notes: String(notes || '').trim().slice(0, 600)
    });

    const journalSymbol = requestedSymbol || (result.symbol && String(result.symbol).toUpperCase() !== 'NAO_INFORMADO' ? result.symbol : '');
    const visualJournalAnalysis = buildVisualJournalAnalysis(result, {
      symbol: journalSymbol,
      timeframe: normalizedTimeframe,
      marketType
    });
    if (visualJournalAnalysis) {
      recordSignal(visualJournalAnalysis, {
        source: 'screenshot_visual',
        mode: 'screenshot',
        marketType,
        decisionStatus: 'VISUAL_ONLY',
        opportunityStage: 'SCREENSHOT_VISUAL_ONLY',
        rejectionReason: 'SCREENSHOT_VISUAL_ONLY_API_REQUIRED',
        executionOutcome: 'VISUAL_CONTEXT_ONLY'
      });
    }

    let apiValidation = {
      version: 'chart-screenshot-api-validation-v1',
      available: false,
      status: journalSymbol ? 'NAO_VALIDADO' : 'SEM_ATIVO_INFORMADO',
      agreement: 'NAO_VERIFICADO',
      summary: journalSymbol
        ? 'Nao foi possivel validar com API nesta chamada.'
        : 'Informe o ativo para comparar o print com candles reais.',
      recommendation: journalSymbol
        ? 'Use a leitura visual apenas como apoio ate a API confirmar.'
        : 'Digite o ativo, por exemplo BTC ou SOL, para validar com dados reais.',
      screenshotCanExecute: false,
      nexusCanExecuteFromScreenshot: false,
      warnings: ['Captura de tela nao executa ordem sozinha.']
    };

    if (journalSymbol) {
      try {
        apiValidation = await validateScreenshotWithApi({
          symbol: journalSymbol,
          timeframe: normalizedTimeframe,
          marketType,
          visualResult: result
        });
      } catch (validationError) {
        logger.warn(`[CHART-SCREENSHOT] Validacao API indisponivel para ${journalSymbol}: ${validationError.message}`);
        apiValidation = {
          ...apiValidation,
          status: 'VALIDACAO_API_FALHOU',
          summary: 'A leitura visual foi feita, mas nao consegui confirmar com candles reais agora.',
          recommendation: 'Nao executar pelo print. Tente novamente ou confira o grafico ao vivo.',
          error: validationError.message
        };
      }
    }

    result.apiValidation = apiValidation;
    sendSuccess(res, result);
  } catch (error) {
    logger.error(`[CHART-SCREENSHOT] Falha na analise do print: ${error.message}`);
    sendError(res, error, error.statusCode || 500);
  }
};

export const getPrice = async (req, res) => {
  try {
    const { symbol } = req.params;
    const market = normalizeScreenshotMarket(req.query.market || 'spot');
    const traditionalMarket = ['forex', 'stock', 'stocks', 'commodity', 'commodities'].includes(market);
    
    await exchange.initExchange();
    const normalized = exchange.normalizeSymbol(symbol, market);
    
    let ticker;
    if (traditionalMarket) {
      const client = exchange.getClient('yahoo', market);
      ticker = await client.fetchTicker(normalized);
    } else {
      try {
        const client = exchange.getClient('binance', market);
        ticker = await client.fetchTicker(normalized);
      } catch (e) {
        const client = exchange.getClient('bybit', market);
        ticker = await client.fetchTicker(normalized);
      }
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
    const { timeframe = '1h', limit = 100 } = req.query;
    const market = normalizeScreenshotMarket(req.query.market || 'spot');
    const traditionalMarket = ['forex', 'stock', 'stocks', 'commodity', 'commodities'].includes(market);
    let { symbol } = req.params;
    
    await exchange.initExchange();
    
    const normalizedSymbol = exchange.normalizeSymbol(symbol.replace('-', '/'), market);
    
    logger.info(`📊 [CANDLES] Solicitado: ${symbol} -> ${normalizedSymbol} (${timeframe}) [${market}]`);
    
    await exchange.initExchange();
    
    let activeExchange = traditionalMarket ? 'yahoo' : 'binance';
    let candles = [];

    if (traditionalMarket) {
      candles = await exchange.fetchOHLCV(normalizedSymbol, timeframe, parseInt(limit), 'yahoo', market);
    } else {
      try {
        candles = await exchange.fetchOHLCV(normalizedSymbol, timeframe, parseInt(limit), 'binance', market);
        if (!candles || candles.length === 0) {
          logger.warn(`⚠️ [CANDLES] Binance retornou vazio para ${normalizedSymbol}`);
          throw new Error('No data on binance');
        }
      } catch (err) {
        logger.info(`🔄 [CANDLES] Tentando Bybit para ${normalizedSymbol}...`);
        candles = await exchange.fetchOHLCV(normalizedSymbol, timeframe, parseInt(limit), 'bybit', market);
        activeExchange = 'bybit';
      }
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
  const requestStartedAt = Date.now();
  beginManualAnalysis();
  try {
    let { symbol, market: marketType, timeframe = '1h' } = req.query;

    if (!marketType) {
      const { User } = await import('../models/User.js');
      const user = await User.findOne({ 
        $or: [ { uid: req.user?.uid }, { email: req.user?.email } ]
      });
      const activeSegment = user?.settings?.activeSegment || 'crypto';
      marketType = activeSegment === 'crypto' ? 'spot' : activeSegment;
    }

    marketType = normalizeMarketForUser(req, marketType);
    const traditionalMarket = ['forex', 'stock', 'stocks', 'commodity', 'commodities'].includes(marketType);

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
    let activeExchange = traditionalMarket ? 'yahoo' : 'binance';
    let finalSymbol = symbol;
    
    const symbolFormats = traditionalMarket
      ? [symbol]
      : [
          symbol,
          symbol.replace('/', ''),
          symbol.includes(':') ? symbol.split(':')[0] : symbol,
          `${symbol.split(':')[0]}:USDT`
        ];

    logger.info(`🔄 [ENGINE] Iniciando busca multi-formato para ${symbol}...`);

    const providers = traditionalMarket ? ['yahoo'] : ['binance', 'bybit'];
    tickerSearch: for (const exchangeId of providers) {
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

    const analysisAsOfTime = Date.now();
    const cacheCandle = normalizeClosedCandles({
      candles: k1h,
      timeframe: '1h',
      asOfTime: analysisAsOfTime,
      source: 'manual_cache_identity',
    }).telemetry.maxCandleCloseTime;
    const cacheScoreVersion = process.env.SCORE_CALIBRATION_V2_ENABLED === 'true' ? 'score-calibration-v2' : 'score-calibration-v1';
    const cacheKey = buildManualAnalysisCacheKey({
      exchange: activeExchange,
      marketType,
      symbol: finalSymbol,
      engineVersion: 'analysis-engine-v1',
      scoreVersion: cacheScoreVersion,
      configHash: 'ordinal-score-config',
      maxCandleCloseTime: cacheCandle,
    });
    const cachedResult = analysisCache.get(cacheKey);
    if (cachedResult) {
      return sendSuccess(res, { ...cachedResult, isCached: true, processingTimeMs: Date.now() - requestStartedAt });
    }

    let derivatives = { available: false, fundingRate: null, openInterest: null, openInterestUsd: null, oiHistory: [], oiChangePct: null, unavailableReason: 'DERIVATIVES_NOT_LOADED' };
    const analysisClient = exchange.getClient(activeExchange, marketType);
    const loadSharedOrderBook = createSharedLoader(async () => {
      if (!analysisClient) return Promise.resolve(null);
      try {
        return await analysisClient.fetchOrderBook(finalSymbol, 100);
      } catch (error) {
        logger.warn(`[ENGINE] Order book compartilhado indisponivel para ${finalSymbol}: ${error.message}`);
        return null;
      }
    });
    const loadSharedAssetDna = createSharedLoader(() => getAssetDnaProfile(
      finalSymbol.includes('/') ? finalSymbol.split('/')[0] : finalSymbol.replace(/USDT.*$/i, '')
    ));
    const [derivativesResult, orderFlowResult] = await Promise.allSettled([
      exchange.fetchDerivatives(finalSymbol, activeExchange, marketType),
      exchange.fetchAggressorFlow(finalSymbol, activeExchange, marketType)
    ]);
    if (derivativesResult.status === 'fulfilled' && derivativesResult.value) {
      derivatives = derivativesResult.value;
    }
    derivatives.orderFlow = orderFlowResult.status === 'fulfilled'
      ? orderFlowResult.value
      : { available: false, reason: orderFlowResult.reason?.message || 'Fluxo agressor indisponivel' };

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
    const candlesByTimeframe = {
      '5m': k5m,
      '15m': k15m,
      '1h': k1h,
      '4h': k4h,
      '1d': k1d
    };
    const analyses = {};
    const summary = {};
    const base = finalSymbol.includes('/') ? finalSymbol.split('/')[0] : finalSymbol.replace(/USDT.*$/i, '');
    const scannerAsset = {
      base,
      symbol: finalSymbol,
      source: activeExchange,
      marketType,
      price: ticker.last,
      change24h: ticker.percentage || 0,
      volume24h: ticker.quoteVolume || 0,
      volumeReliable: !traditionalMarket,
      bid: ticker.bid,
      ask: ticker.ask
    };
    const tickerGate = tickerPrefilter(scannerAsset, { isFocused: false, marketType });
    const structureGate = tickerGate.pass
      ? structurePrefilter(scannerAsset, k1h, { mode: 'safe', isFocused: false, marketType })
      : { pass: false, reason: tickerGate.reason };
    const sharedAnalysisOptions = {
      skipAI: true,
      asOfTime: analysisAsOfTime,
      orderBookLoader: loadSharedOrderBook,
      assetDnaProfileLoader: loadSharedAssetDna,
      skipOrderBookFetch: true
    };
    const scannerLikePromise = structureGate.pass
      ? analyzeAsset(finalSymbol, analysisData, activeExchange, marketType, 'multi', {
        ...sharedAnalysisOptions,
        source: 'manual_scanner_equivalence',
        useMtfConfluence: true
      }).catch((error) => {
        logger.warn(`[ENGINE] Equivalencia com scanner indisponivel para ${finalSymbol}: ${error.message}`);
        return null;
      })
      : Promise.resolve(null);
    const sharedEnrichmentsPromise = loadManualSharedEnrichments({
      loadBacktest: () => getBacktestStats(finalSymbol),
      loadSentiment: traditionalMarket ? null : () => getSocialSentiment(finalSymbol),
      loadFundamentals: traditionalMarket ? null : () => fundamentalService.analyze(finalSymbol),
      timeoutMs: 8_000
    });

    try {
      await limitConcurrency(2, targetTimeframes, async (tf) => {
        try {
          let analysis = await analyzeAsset(finalSymbol, analysisData, activeExchange, marketType, tf, {
            ...sharedAnalysisOptions,
            requestedTimeframe: tf,
            manualSelectedTimeframe: tf,
            source: 'manual'
          });

          const manualMicroTrigger = detectRegimeMicroTrigger(k1m || [], analysis.rawSignal || analysis.signal, {
            result: analysis,
            executionPlan: analysis.executionPlan
          });
          analysis.hybridTrigger = buildHybridTriggerDecision(analysis, {
            symbol: finalSymbol,
            signal: analysis.rawSignal,
            score100: analysis.confidenceScore
          }, {
            phase: 'trigger',
            microTrigger: manualMicroTrigger,
            marketType
          });

          if (traditionalMarket) {
            analysis = applyTraditionalManualPlan(analysis, {
              marketType,
              symbol: finalSymbol,
              price: ticker.last,
              candles: candlesByTimeframe[tf] || []
            });
          }

          const [scannerLike, sharedEnrichments] = await Promise.all([
            scannerLikePromise,
            sharedEnrichmentsPromise
          ]);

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

          recordSignal(analysis, {
            source: `manual_${tf}`,
            mode: 'manual',
            marketType,
            decisionStatus: 'MANUAL_ANALYSIS',
            opportunityStage: 'MANUAL_REVIEW',
            rejectionReason: analysis.executionBlockers?.[0] || analysis.noTradeReason || null,
            executionOutcome: 'MANUAL_ANALYSIS_ONLY'
          });

          if (sharedEnrichments.backtestStats) analysis.backtestStats = sharedEnrichments.backtestStats;
          if (sharedEnrichments.socialSentiment) analysis.socialSentiment = sharedEnrichments.socialSentiment;
          if (sharedEnrichments.fundamentals) analysis.fundamentals = sharedEnrichments.fundamentals;
          if (sharedEnrichments.warnings.length > 0) {
            analysis.enrichmentWarnings = sharedEnrichments.warnings;
          }

          analysis.manualAction = {
            action: analysis.isExecutable === true ? 'SHOW_ENTRY_PLAN' : 'SHOW_WAIT_PLAN',
            reasonCode: analysis.isExecutable === true ? 'CENTRAL_PLAN_EXECUTABLE' : 'MANUAL_REVIEW_REQUIRED',
          };

          analyses[tf] = analysis;
          summary[tf] = buildManualTimeframeSummary(analysis);
        } catch (err) {
          logger.error(`❌ [ENGINE] Erro ao analisar timeframe ${tf} para ${finalSymbol}: ${err.message}`);
        }
      });

      const responsePayload = {
        isMultiTimeframe: true,
        symbol: finalSymbol,
        name: base,
        price: ticker.last,
        change24h: ticker.percentage || 0,
        marketType,
        summary,
        analyses,
        processingTimeMs: Date.now() - requestStartedAt
      };

      analysisCache.set(cacheKey, responsePayload);
      logger.info(`[ENGINE] Analise manual concluida para ${finalSymbol} em ${responsePayload.processingTimeMs}ms.`);
      sendSuccess(res, responsePayload);
    } catch (error) {
      sendError(res, error, 500);
    }
  } catch (error) {
    sendError(res, error, 500);
  } finally {
    endManualAnalysis();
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

export const getRadarAuditReport = async (req, res) => {
  try {
    const requestedDate = String(req.query.date || '').trim();
    if (requestedDate && !/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) {
      return sendError(res, 'Data invalida. Use YYYY-MM-DD.', 400);
    }

    if (!fs.existsSync(RADAR_REPORTS_DIR)) {
      return sendSuccess(res, {
        available: false,
        reportDate: null,
        generatedAt: null,
        sourceFile: null,
        availableReports: [],
        data: null
      });
    }

    const reportFiles = fs.readdirSync(RADAR_REPORTS_DIR)
      .filter(file => /^radar_report_\d{4}-\d{2}-\d{2}\.json$/.test(file))
      .sort()
      .reverse();

    const selectedFile = requestedDate
      ? `radar_report_${requestedDate}.json`
      : reportFiles[0];

    if (!selectedFile || !reportFiles.includes(selectedFile)) {
      return sendSuccess(res, {
        available: false,
        reportDate: requestedDate || null,
        generatedAt: null,
        sourceFile: null,
        availableReports: reportFiles.map(file => file.replace(/^radar_report_(.+)\.json$/, '$1')).slice(0, 30),
        data: null
      });
    }

    const reportPath = path.join(RADAR_REPORTS_DIR, selectedFile);
    const raw = fs.readFileSync(reportPath, 'utf8');
    const data = JSON.parse(raw);
    const stat = fs.statSync(reportPath);
    data.reportVersion = data.reportVersion || 'legacy-radar-report';
    data.timeWindowsAvailable = Boolean(data.timeWindows && Object.keys(data.timeWindows).length > 0);

    sendSuccess(res, {
      available: true,
      reportDate: selectedFile.replace(/^radar_report_(.+)\.json$/, '$1'),
      generatedAt: stat.mtime.toISOString(),
      sourceFile: selectedFile,
      availableReports: reportFiles.map(file => file.replace(/^radar_report_(.+)\.json$/, '$1')).slice(0, 30),
      data
    });
  } catch (error) {
    sendError(res, error, 500);
  }
};

export const getAutoScanAuditReport = async (req, res) => {
  try {
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@alphaspark.com').toLowerCase();
    const userEmail = (req.user?.email || '').toLowerCase();
    const isAdmin = userEmail === adminEmail || req.user?.isAdmin;

    if (!isAdmin) {
      return res.status(403).json({ success: false, error: 'Acesso restrito a administradores.' });
    }

    const { getJournalRecords } = await import('../services/signalJournal.js');
    const { analyzeGroups } = await import('../services/periodicEvaluator.js');

    const records = getJournalRecords();

    // Filtra apenas os sinais automáticos que não sejam rejeitados ou cooldown
    const autoscanSources = ['scheduler_scan', 'futures_fast_discovery', 'public_spot_scheduler', 'scheduler_boot', 'public_spot_boot'];
    const filteredSignals = records.filter(r => {
      const isAutoscanSource = autoscanSources.includes(r.source);
      const isRejected = r.decisionStatus === 'REJECTED' || (r.source && String(r.source).endsWith('_rejected'));
      const isCooldown = r.source && String(r.source).endsWith('_cooldown');
      return isAutoscanSource && !isRejected && !isCooldown;
    });

    const groupedData = analyzeGroups(filteredSignals);

    sendSuccess(res, {
      available: true,
      reportDate: new Date().toISOString().split('T')[0],
      generatedAt: new Date().toISOString(),
      sourceFile: 'signal_journal.json',
      data: groupedData
    });
  } catch (error) {
    logger.error(`[AUTOSCAN AUDIT] Erro ao gerar auditoria: ${error.message}`);
    sendError(res, error, 500);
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
    const market = normalizeMarketForUser(req, req.query.market || 'spot');
    const mode = req.query.mode === 'aggressive' ? 'aggressive' : 'safe';
    const scanProfile = req.query.scope === 'rotation'
      ? { scanScope: 'rotation', respectFocus: false }
      : GLOBAL_AUTOSCAN_PROFILE;
    const scanResult = await runRotatingScanner({
      ...scanProfile,
      market,
      mode,
      executeNexus: false,
      source: 'rest_scan',
      refreshUniverse: true,
      forceRestart: false,
      isolated: true
    });
    sendSuccess(res, {
      results: scanResult?.results || [],
      stats: {
        analyzed: Number(scanResult?.analyzed || 0),
        total: Number(scanResult?.universe || scanResult?.routeSize || scanResult?.analyzed || 0),
        routeSize: Number(scanResult?.routeSize || scanResult?.analyzed || 0),
        universe: Number(scanResult?.universe || 0),
        candidates: Number(scanResult?.candidates || 0),
        finalists: Number(scanResult?.finalists || 0),
        signals: Number(scanResult?.signals || 0),
        executable: Number(scanResult?.executable || 0),
        displayed: Number(scanResult?.displayed || scanResult?.results?.length || 0),
        radarOnly: scanResult?.radarOnly === true,
        radarCandidates: Number(scanResult?.radarCandidates || 0),
        avgQuality: 0,
        progressPercent: 100,
        running: scanResult?.running === true
      },
      detail: scanResult?.detail || 'Varredura concluida.',
      executableSymbols: scanResult?.executableSymbols || [],
      eliteSymbols: scanResult?.eliteSymbols || []
    });
  } catch (error) {
    sendError(res, error);
  }
};

export const getAutoSignals = async (req, res) => {
  try {
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@alphaspark.com').toLowerCase();
    const userEmail = (req.user?.email || '').toLowerCase();
    const isAdmin = userEmail === adminEmail || req.user?.isAdmin;

    const { User } = await import('../models/User.js');
    const user = await User.findOne({ 
      $or: [ { uid: req.user?.uid }, { email: req.user?.email } ]
    });

    const rawPlan = String(user?.plano || 'free').toLowerCase();

    // 1. Plan Gate: Block free plan users from accessing the API directly
    if (!isAdmin && rawPlan === 'free') {
      return res.status(403).json({
        success: false,
        error: 'Sinais automáticos exigem plano pago (PLUS ou PRO).',
        code: 'AUTO_SIGNALS_PLAN_GATE'
      });
    }

    if (!isAdmin) {
      if (!user || !user.autoSignalsEnabled) {
        return res.status(403).json({
          success: false,
          error: 'Sinais automáticos desativados. Ative a funcionalidade para receber o feed de sinais.',
          code: 'AUTO_SIGNALS_DISABLED'
        });
      }
    }

    // 2. Strict Market Parameter Validation
    const queryMarket = String(req.query.market || '').toLowerCase().trim();
    if (queryMarket && !['spot', 'futures', 'forex', 'stock', 'commodity', 'all', 'todos'].includes(queryMarket)) {
      return res.status(400).json({
        success: false,
        error: `Mercado inválido solicitado: ${req.query.market}`
      });
    }
    if (queryMarket === 'futures') {
      const access = canAccessMarket({ user, isAdmin, marketType: 'futures', feature: MARKET_FEATURES.AUTO_SIGNALS });
      if (!access.allowed) {
        return res.status(403).json({ success: false, error: 'Sinais Futures publicos nao estao disponiveis.', code: access.reasonCode });
      }
    }

    let activeSegment = 'crypto';
    if (user) {
      activeSegment = user.settings?.activeSegment || 'crypto';
    }

    const isAll = queryMarket === 'all' || queryMarket === 'todos' || activeSegment === 'all';
    const mode = req.query.mode === 'aggressive' ? 'aggressive' : 'safe';
    let feed;

    if (isAll) {
      // 3. Consolidated View ("Todos") Lógica:
      const marketsToFetch = ['spot', 'futures', 'forex', 'stock', 'commodity'].filter(marketName => (
        canAccessMarket({ user, isAdmin, marketType: marketName, feature: MARKET_FEATURES.AUTO_SIGNALS }).allowed
      ));
      const feeds = await Promise.all(
        marketsToFetch.map(m => getAutoSignalFeed({ market: m, mode }).catch(() => null))
      );

      let consolidatedSignals = [];
      let consolidatedWatchlist = [];
      let totalAnalyzed = 0;
      let totalUniverse = 0;
      let totalCandidates = 0;

      for (const f of feeds) {
        if (f) {
          const m = f.market;
          // Normalizar e adicionar badge do mercado nos itens de sinal
          const signalsWithMarket = (f.signals || []).map(s => ({ ...s, market: s.market || m }));
          const watchlistWithMarket = (f.watchlist || []).map(w => ({ ...w, market: w.market || m }));

          consolidatedSignals.push(...signalsWithMarket);
          consolidatedWatchlist.push(...watchlistWithMarket);
          totalAnalyzed += f.analyzed || 0;
          totalUniverse += f.universe || 0;
          totalCandidates += f.candidates || 0;
        }
      }

      // Ordenar por score decrescente
      consolidatedSignals.sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
      consolidatedWatchlist.sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));

      const { isRotatingScannerRunning } = await import('../services/scanner/scannerV2.js');
      const isRefreshing = isRotatingScannerRunning();

      feed = {
        market: 'all',
        mode,
        status: feeds.some(f => f && f.status === 'ACTIVE') ? 'ACTIVE' : 'STALE',
        generatedAt: new Date().toISOString(),
        analyzed: totalAnalyzed,
        universe: totalUniverse,
        candidates: totalCandidates,
        signals: consolidatedSignals,
        watchlist: consolidatedWatchlist,
        published: consolidatedSignals.length,
        watching: consolidatedWatchlist.length,
        refreshing: isRefreshing
      };
    } else {
      const market = ['forex', 'stock', 'commodity'].includes(activeSegment)
        ? activeSegment
        : normalizeMarketForUser(req, req.query.market || 'spot');

      const access = canAccessMarket({ user, isAdmin, marketType: market, feature: MARKET_FEATURES.AUTO_SIGNALS });
      if (!access.allowed) {
        return res.status(403).json({ success: false, error: 'Mercado indisponivel para este recurso.', code: access.reasonCode });
      }

      feed = await getAutoSignalFeed({ market, mode });
      if (market === 'futures') {
        const { isRotatingScannerRunning } = await import('../services/scanner/scannerV2.js');
        feed.refreshing = isRotatingScannerRunning();
      } else {
        feed.refreshing = false;
      }
    }

    // Limit returned signals and watchlist according to the user's plan
    if (!isAdmin && feed) {
      const { PLAN_LIMITS } = await import('../config/saasRules.js');
      const plan = rawPlan.toUpperCase() === 'PREMIUM' ? 'ULTRA' : rawPlan.toUpperCase();
      const limits = PLAN_LIMITS[plan] || PLAN_LIMITS.FREE;
      const maxCoins = limits.maxCoins || 3;

      if (Array.isArray(feed.signals)) {
        feed.signals = feed.signals.slice(0, maxCoins);
      }
      if (Array.isArray(feed.watchlist)) {
        feed.watchlist = feed.watchlist.slice(0, maxCoins);
      }
      feed.published = feed.signals ? feed.signals.length : 0;
      feed.watching = feed.watchlist ? feed.watchlist.length : 0;
    }

    // Mask sensitive fields if not unlocked or not admin
    if (feed) {
      const unlockedSet = new Set(user?.unlockedSignals || []);
      const maskSignal = (s) => {
        const isUnlocked = isAdmin || unlockedSet.has(s.id);
        if (isUnlocked) {
          return { ...s, isLocked: false };
        } else {
          return {
            id: s.id,
            symbol: s.symbol,
            market: s.market,
            timeframe: s.timeframe,
            score: s.score,
            stage: s.stage,
            readyToTrade: s.readyToTrade === true,
            detectedAt: s.detectedAt,
            publishedAt: s.publishedAt,
            lastSeenAt: s.lastSeenAt,
            isLocked: true,
            // Masked fields
            direction: null,
            directionLabel: "LOCK",
            entry: null,
            stopLoss: null,
            takeProfit1: null,
            takeProfit2: null,
            takeProfit3: null,
            riskReward: null,
            invalidation: "Unlock this signal for 10 credits to view operation details.",
            reason: "Signal protected by the institutional robot. Unlocks on demand.",
            setup: "Premium Setup"
          };
        }
      };

      if (Array.isArray(feed.signals)) {
        feed.signals = feed.signals.map(maskSignal);
      }
      if (Array.isArray(feed.watchlist)) {
        feed.watchlist = feed.watchlist.map(maskSignal);
      }
    }

    sendSuccess(res, feed);
  } catch (error) {
    sendError(res, error);
  }
};

export const unlockAutoSignal = async (req, res) => {
  try {
    const { signalId } = req.body;
    if (!signalId) {
      return res.status(400).json({ success: false, error: 'O ID do sinal é obrigatório.' });
    }

    const { User } = await import('../models/User.js');
    const user = await User.findOne({
      $or: [ { uid: req.user?.uid }, { email: req.user?.email } ]
    });

    if (!user) {
      return res.status(404).json({ success: false, error: 'Usuário não encontrado.' });
    }

    const { UserUnlock } = await import('../models/UserUnlock.js');

    // 1. Tentar criar o registro de desbloqueio pendente para travar concorrência
    let unlock;
    try {
      unlock = await UserUnlock.create({
        userId: user._id,
        itemId: signalId,
        type: 'signal',
        cost: 10,
        status: 'pending'
      });
    } catch (err) {
      if (err.code === 11000) {
        const existing = await UserUnlock.findOne({ userId: user._id, itemId: signalId });
        if (existing && existing.status === 'completed') {
          return res.json({ success: true, message: 'Sinal já desbloqueado anteriormente.' });
        }
        return res.status(409).json({
          success: false,
          error: 'Desbloqueio em processamento. Tente novamente em instantes.',
          code: 'UNLOCK_IN_PROGRESS'
        });
      }
      throw err;
    }

    const { saasManager } = await import('../services/saasManager.js');

    // 2. Consome créditos de forma atômica
    try {
      await saasManager.consumeCredits(user._id, 'unlock_signal', signalId);
      
      // 3. Marca como completo e adiciona à lista do usuário
      unlock.status = 'completed';
      await unlock.save();

      await User.updateOne(
        { _id: user._id },
        { $addToSet: { unlockedSignals: signalId } }
      );

      res.json({ success: true, message: 'Sinal desbloqueado com sucesso!' });
    } catch (err) {
      // 4. Se falhar a cobrança, limpa o bloqueador para permitir novas tentativas
      await UserUnlock.deleteOne({ _id: unlock._id });
      return res.status(402).json({
        success: false,
        error: err.message || 'Saldo de créditos insuficiente.',
        code: 'INSUFFICIENT_CREDITS',
        required: 10
      });
    }
  } catch (error) {
    sendError(res, error);
  }
};

export const getOpportunities = async (req, res) => {
  try {
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@alphaspark.com').toLowerCase();
    const userEmail = (req.user?.email || '').toLowerCase();
    const isAdmin = userEmail === adminEmail || req.user?.isAdmin;

    const { User } = await import('../models/User.js');
    const user = await User.findOne({
      $or: [ { uid: req.user?.uid }, { email: req.user?.email } ]
    });

    const unlockedSet = new Set(user?.unlockedSignals || []);

    // 1. Buscar feeds de Sinais Automáticos (Spot e Futures)
    const futuresAllowed = canAccessMarket({ user, isAdmin, marketType: 'futures', feature: MARKET_FEATURES.AUTO_SIGNALS }).allowed;
    const [spotFeed, futuresFeed] = await Promise.all([
      getAutoSignalFeed({ market: 'spot' }).catch(() => null),
      futuresAllowed ? getAutoSignalFeed({ market: 'futures' }).catch(() => null) : Promise.resolve(null)
    ]);

    const opportunities = [];

    const processAutoSignal = (sig) => {
      if (!sig) return;
      const isUnlocked = isAdmin || unlockedSet.has(sig.id);
      
      const entryVal = Number(sig.entry);
      const stopLossVal = Number(sig.stopLoss);
      const tp1Val = Number(sig.takeProfit1);
      const tp2Val = Number(sig.takeProfit2);
      const tp3Val = Number(sig.takeProfit3);
      
      const op = {
        id: sig.id,
        market: sig.symbol,
        direction: sig.direction === 'LONG' ? 'BUY' : 'SELL',
        source: 'AUTO_SIGNALS',
        title: 'Sinal Detectado',
        signalType: 'CONFIRMED',
        strength: Math.round(Number(sig.score) || 0),
        status: sig.setup || 'Indicadores validados',
        riskLevel: 'MEDIUM',
        costCredits: 20,
        timeframe: sig.timeframe || '15m',
        createdAt: sig.detectedAt || sig.publishedAt || new Date().toISOString(),
        isUnlocked
      };

      if (isUnlocked) {
        op.entry = Number.isFinite(entryVal) && entryVal > 0 ? entryVal : undefined;
        op.stopLoss = Number.isFinite(stopLossVal) && stopLossVal > 0 ? stopLossVal : undefined;
        op.takeProfits = [tp1Val, tp2Val, tp3Val].filter(v => Number.isFinite(v) && v > 0);
        op.aiReason = sig.reason || 'Confluência técnica aprovada pelo Autoscan.';
        op.indicators = sig.setup ? [sig.setup] : [];
      }
      opportunities.push(op);
    };

    if (spotFeed && Array.isArray(spotFeed.signals)) {
      spotFeed.signals.forEach(processAutoSignal);
    }
    if (futuresFeed && Array.isArray(futuresFeed.signals)) {
      futuresFeed.signals.forEach(processAutoSignal);
    }

    // 2. Buscar Nexus Radar
    const { radarService } = await import('../services/scanner/radarService.js');
    const radarAssets = await radarService.getActive().catch(() => []);

    for (const asset of radarAssets) {
      if (!asset) continue;
      if (!canAccessMarket({ user, isAdmin, marketType: asset.marketType, feature: MARKET_FEATURES.AUTO_SIGNALS }).allowed) continue;
      const opId = `radar_${asset._id.toString()}`;
      const isUnlocked = isAdmin || unlockedSet.has(opId);
      
      const direction = asset.signal === 'LONG' ? 'BUY' : asset.signal === 'SHORT' ? 'SELL' : null;
      const status = asset.qualityLabel || asset.watcherState || 'Pré-movimento, confirmação parcial';

      const entryVal = Number(asset.executionPlan?.levels?.entry || asset.keyLevel || asset.lastObservedPrice);
      const stopLossVal = Number(asset.executionPlan?.levels?.stopLoss || asset.invalidation);
      
      let tps = [];
      if (Array.isArray(asset.executionPlan?.levels?.targets)) {
        tps = asset.executionPlan.levels.targets.map(Number).filter(v => Number.isFinite(v) && v > 0);
      } else if (asset.executionPlan?.levels?.takeProfit1) {
        const tp1 = Number(asset.executionPlan.levels.takeProfit1);
        if (Number.isFinite(tp1) && tp1 > 0) tps.push(tp1);
      }

      const op = {
        id: opId,
        market: asset.symbol,
        direction,
        source: 'NEXUS_RADAR',
        title: 'Pré-Movimento Detectado',
        signalType: 'PRE_MOVEMENT',
        strength: Math.round(asset.score100 || asset.alphaScore || 0),
        status,
        riskLevel: 'HIGH',
        costCredits: 30,
        timeframe: asset.timeframe || '15m',
        createdAt: asset.createdAt ? asset.createdAt.toISOString() : new Date().toISOString(),
        isUnlocked
      };

      if (isUnlocked) {
        if (direction) {
          op.entry = Number.isFinite(entryVal) && entryVal > 0 ? entryVal : undefined;
          op.stopLoss = Number.isFinite(stopLossVal) && stopLossVal > 0 ? stopLossVal : undefined;
          op.takeProfits = tps;
        }
        op.aiReason = asset.reason || asset.triggerReason || 'Análise de pré-movimento identificada pelo Nexus.';
        op.indicators = asset.dominantRegime ? [asset.dominantRegime] : [];
      }
      opportunities.push(op);
    }

    // 3. Ordenar oportunidades
    opportunities.sort((a, b) => {
      if (b.strength !== a.strength) {
        return b.strength - a.strength;
      }
      if (a.source !== b.source) {
        return a.source === 'NEXUS_RADAR' ? -1 : 1;
      }
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    const resultOps = opportunities.slice(0, 3);
    sendSuccess(res, resultOps);
  } catch (error) {
    sendError(res, error);
  }
};

export const unlockOpportunity = async (req, res) => {
  try {
    const { opportunityId } = req.body;
    if (!opportunityId) {
      return res.status(400).json({ success: false, error: 'O ID da oportunidade é obrigatório.' });
    }

    const { User } = await import('../models/User.js');
    const user = await User.findOne({
      $or: [ { uid: req.user?.uid }, { email: req.user?.email } ]
    });

    if (!user) {
      return res.status(404).json({ success: false, error: 'Usuário não encontrado.' });
    }

    const isRadar = opportunityId.startsWith('radar_');
    const featureName = isRadar ? 'unlock_nexus_radar' : 'unlock_auto_signals';
    const cost = isRadar ? 30 : 20;
    const type = isRadar ? 'nexus_radar' : 'auto_signals';

    const { UserUnlock } = await import('../models/UserUnlock.js');

    // 1. Tentar criar o registro de desbloqueio pendente para travar concorrência
    let unlock;
    try {
      unlock = await UserUnlock.create({
        userId: user._id,
        itemId: opportunityId,
        type,
        cost,
        status: 'pending'
      });
    } catch (err) {
      if (err.code === 11000) {
        const existing = await UserUnlock.findOne({ userId: user._id, itemId: opportunityId });
        if (existing && existing.status === 'completed') {
          return res.json({ success: true, message: 'Oportunidade já desbloqueada anteriormente.' });
        }
        return res.status(409).json({
          success: false,
          error: 'Desbloqueio em processamento. Tente novamente em instantes.',
          code: 'UNLOCK_IN_PROGRESS'
        });
      }
      throw err;
    }

    const { saasManager } = await import('../services/saasManager.js');

    // 2. Consumir créditos
    try {
      await saasManager.consumeCredits(user._id, featureName, opportunityId);
      
      // 3. Marca como completo e adiciona à lista do usuário
      unlock.status = 'completed';
      await unlock.save();

      await User.updateOne(
        { _id: user._id },
        { $addToSet: { unlockedSignals: opportunityId } }
      );

      res.json({ success: true, message: 'Oportunidade desbloqueada com sucesso!' });
    } catch (err) {
      // 4. Se falhar a cobrança, limpa o bloqueador para permitir novas tentativas
      await UserUnlock.deleteOne({ _id: unlock._id });
      return res.status(402).json({
        success: false,
        error: err.message || 'Saldo de créditos insuficiente.',
        code: 'INSUFFICIENT_CREDITS',
        required: cost
      });
    }
  } catch (error) {
    sendError(res, error);
  }
};

export const getOverviewData = async () => {
  const macro = macroService.getMacroData();
  const moversPromise = exchange.fetchTopMovers('binance', 100);
  await exchange.initExchange();
  const btcTickerPromise = exchange.getClient('binance', 'spot').fetchTicker('BTC/USDT');

  let importantNews = [];
  try {
    importantNews = await newsService.getImportantNewsForOverview(3);
  } catch (error) {
    logger.warn(`[OVERVIEW] Alpha News indisponivel para resumo: ${error.message}`);
  }

  const [movers, btcTicker] = await Promise.all([
    moversPromise.catch(() => []),
    btcTickerPromise.catch(() => ({ last: null }))
  ]);

  return {
    marketCap: macro.totalMarketCap ?? null,
    volume24h: macro.totalVolume24h ?? null,
    btcDominance: macro.btcDominance ?? null,
    ethDominance: macro.ethDominance ?? null,
    fearGreed: macro.fearGreed ?? null,
    fearGreedClassification: macro.fngClassification || null,
    trend: macro.marketPhase?.toLowerCase().includes('bull') ? 'bullish' : macro.marketPhase?.toLowerCase().includes('bear') ? 'bearish' : 'neutral',
    btcPrice: btcTicker.last ?? null,
    fundingRate: macro.fundingRate ?? null,
    openInterest: macro.openInterest ?? null,
    longShortRatio: macro.longShortRatio ?? null,
    volatilityIndex: macro.btcVolatility24h ?? null,
    oiIncreasing: null,
    derivativesFallback: !macro.sources?.fundingRate || !macro.sources?.openInterest,
    topGainers: movers.filter(m => m.change > 0).slice(0, 30),
    topLosers: movers.filter(m => m.change < 0).slice(0, 30),
    btcCorrelation: macro.btcCorrelation ?? null,
    recommendedAction: macro.recommendedAction || 'Dados macro insuficientes.',
    dataSources: macro.sources || {},
    updatedAt: macro.timestamp || null,
    importantNews,
    unavailable: {
      marketCap: macro.totalMarketCap == null,
      volume24h: macro.totalVolume24h == null,
      btcDominance: macro.btcDominance == null,
      fearGreed: macro.fearGreed == null,
      fundingRate: macro.fundingRate == null,
      openInterest: macro.openInterest == null,
      longShortRatio: macro.longShortRatio == null,
      volatilityIndex: macro.btcVolatility24h == null
    }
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
    const normalizedSymbol = String(symbol || '').trim();
    if (!normalizedSymbol) {
      return sendError(res, 'Symbol e obrigatorio para analise fundamentalista.', 400);
    }
    if (normalizedSymbol.length > 80 || !/^[a-zA-Z0-9 ._:-]+$/.test(normalizedSymbol)) {
      return sendError(res, 'Identificador de ativo invalido.', 400);
    }
    const analysis = await fundamentalService.analyze(normalizedSymbol);
    sendSuccess(res, analysis);
  } catch (error) {
    sendError(res, error, error.statusCode || 500);
  }
};

export const getFundamentalEntryAnalysis = async (req, res) => {
  try {
    const rawSymbol = String(req.query.symbol || '').trim().toUpperCase();
    if (!rawSymbol || rawSymbol.length > 20 || !/^[A-Z0-9/:-]+$/.test(rawSymbol)) {
      return sendError(res, 'Simbolo invalido para analise de entrada.', 400);
    }
    await exchange.initExchange();
    const requested = rawSymbol.includes('/') ? rawSymbol : `${rawSymbol}/USDT`;
    const normalized = exchange.normalizeSymbol(requested, 'spot');
    let ticker = null;
    let activeExchange = null;
    let finalSymbol = normalized;
    for (const exchangeId of ['binance', 'bybit']) {
      try {
        const candidate = await exchange.getClient(exchangeId, 'spot').fetchTicker(normalized);
        if (candidate?.last) {
          ticker = candidate;
          activeExchange = exchangeId;
          finalSymbol = candidate.symbol || normalized;
          break;
        }
      } catch (error) {
        continue;
      }
    }
    if (!ticker || !activeExchange) return sendError(res, 'Ativo nao encontrado em Binance ou Bybit Spot.', 404);

    const [dailyCandles, weeklyCandles, monthlyCandles] = await Promise.all([
      exchange.fetchOHLCV(finalSymbol, '1d', 400, activeExchange, 'spot'),
      exchange.fetchOHLCV(finalSymbol, '1w', 180, activeExchange, 'spot'),
      exchange.fetchOHLCV(finalSymbol, '1M', 60, activeExchange, 'spot').catch(() => []),
    ]);
    const analysis = fundamentalEntryAnalysisService.analyze({
      dailyCandles,
      weeklyCandles,
      monthlyCandles,
      currentPrice: ticker.last,
    });
    sendSuccess(res, { ...analysis, symbol: finalSymbol, exchange: activeExchange, market: 'spot' });
  } catch (error) {
    logger.error(`[FUNDAMENTAL ENTRY] Falha: ${error.message}`);
    sendError(res, error, error.statusCode || 500);
  }
};

export const getFundamentalScan = async (req, res) => {
  try {
    const limit = Math.max(3, Math.min(Number(req.query.limit || 12), 25));
    const maxUniverse = Math.max(limit, Math.min(Number(req.query.maxUniverse || limit), 25));
    const rawUniverse = String(req.query.symbols || '')
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item && item.length <= 80 && /^[a-zA-Z0-9 ._:-]+$/.test(item));
    const scan = await fundamentalService.scanHoldOpportunities({
      limit,
      maxUniverse,
      symbols: rawUniverse.length ? rawUniverse : undefined
    });
    sendSuccess(res, scan);
  } catch (error) {
    sendError(res, error, error.statusCode || 500);
  }
};

export const getPatternHunterCards = async (req, res) => {
  try {
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@alphaspark.com').toLowerCase();
    const userEmail = (req.user?.email || '').toLowerCase();
    const isAdmin = userEmail === adminEmail || req.user?.isAdmin;

    const { User } = await import('../models/User.js');
    const user = await User.findOne({
      $or: [ { uid: req.user?.uid }, { email: req.user?.email } ]
    });

    const unlockedSet = new Set(user?.unlockedSignals || []);

    const { PatternHunterDetection } = await import('../models/PatternHunterDetection.js');
    const { PATTERN_NAMES_PT, STATUS_LABELS_PT, DIRECTION_LABELS_PT } = await import('../services/patternHunterAgent.js');
    
    // Buscar os top 3 padrões recentes com score >= 70
    const detections = await PatternHunterDetection.find({
      strengthScore: { $gte: 70 },
      patternStatus: { $ne: 'INVALIDATED' }
    })
    .sort({ strengthScore: -1, detectedAt: -1 })
    .limit(3)
    .lean();

    const cards = detections.map(det => {
      const cardId = `pattern_${det._id.toString()}`;
      const isUnlocked = isAdmin || unlockedSet.has(cardId);
      
      const card = {
        id: cardId,
        asset: det.asset,
        market: det.market,
        timeframe: det.timeframe,
        patternType: det.patternType,
        patternName: PATTERN_NAMES_PT[det.patternType] || det.patternType,
        detectedAt: det.detectedAt,
        patternStatus: det.patternStatus,
        patternStatusPt: STATUS_LABELS_PT[det.patternStatus] || det.patternStatus,
        directionBias: det.directionBias,
        directionBiasPt: DIRECTION_LABELS_PT[det.directionBias] || det.directionBias,
        strengthScore: det.strengthScore,
        riskLevel: det.riskLevel,
        costCredits: 20,
        isUnlocked
      };

      if (isUnlocked) {
        card.entryTrigger = det.entryTrigger;
        card.aggressiveEntry = det.aggressiveEntry;
        card.conservativeEntry = det.conservativeEntry;
        card.invalidationLevel = det.invalidationLevel;
        card.stopSuggestion = det.stopSuggestion;
        card.technicalTargets = det.technicalTargets;
        card.currentDistanceToBreakout = det.currentDistanceToBreakout;
        card.candlesSinceBreakout = det.candlesSinceBreakout;
        card.volumeConfirmation = det.volumeConfirmation;
        card.multiTimeframeContext = det.multiTimeframeContext;
      } else {
        // Mascara os preços e níveis sensíveis se não estiver desbloqueado
        card.entryTrigger = undefined;
        card.aggressiveEntry = undefined;
        card.conservativeEntry = undefined;
        card.invalidationLevel = undefined;
        card.stopSuggestion = undefined;
        card.technicalTargets = undefined;
      }

      return card;
    });

    sendSuccess(res, cards);
  } catch (error) {
    sendError(res, error);
  }
};

export const unlockPatternHunterCard = async (req, res) => {
  try {
    const { cardId } = req.body;
    if (!cardId) {
      return res.status(400).json({ success: false, error: 'O ID do card é obrigatório.' });
    }

    const { User } = await import('../models/User.js');
    const user = await User.findOne({
      $or: [ { uid: req.user?.uid }, { email: req.user?.email } ]
    });

    if (!user) {
      return res.status(404).json({ success: false, error: 'Usuário não encontrado.' });
    }

    const { UserUnlock } = await import('../models/UserUnlock.js');

    // 1. Tentar criar o registro de desbloqueio pendente para travar concorrência
    let unlock;
    try {
      unlock = await UserUnlock.create({
        userId: user._id,
        itemId: cardId,
        type: 'pattern_hunter',
        cost: 20,
        status: 'pending'
      });
    } catch (err) {
      if (err.code === 11000) {
        const existing = await UserUnlock.findOne({ userId: user._id, itemId: cardId });
        if (existing && existing.status === 'completed') {
          return res.json({ success: true, message: 'Card já desbloqueado anteriormente.' });
        }
        return res.status(409).json({
          success: false,
          error: 'Desbloqueio em processamento. Tente novamente em instantes.',
          code: 'UNLOCK_IN_PROGRESS'
        });
      }
      throw err;
    }

    const { saasManager } = await import('../services/saasManager.js');

    // 2. Consome créditos de forma atômica
    try {
      await saasManager.consumeCredits(user._id, 'unlock_pattern_hunter', cardId);
      
      // 3. Marca como completo e adiciona à lista do usuário
      unlock.status = 'completed';
      await unlock.save();

      await User.updateOne(
        { _id: user._id },
        { $addToSet: { unlockedSignals: cardId } }
      );

      res.json({ success: true, message: 'Card desbloqueado com sucesso!' });
    } catch (err) {
      // 4. Se falhar a cobrança, limpa o bloqueador para permitir novas tentativas
      await UserUnlock.deleteOne({ _id: unlock._id });
      return res.status(402).json({
        success: false,
        error: err.message || 'Saldo de créditos insuficiente.',
        code: 'INSUFFICIENT_CREDITS',
        required: 20
      });
    }
  } catch (error) {
    sendError(res, error);
  }
};

export const getPatternHunterAnalysis = async (req, res) => {
  try {
    const { id } = req.params;
    const cleanId = id.replace('pattern_', '');

    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@alphaspark.com').toLowerCase();
    const userEmail = (req.user?.email || '').toLowerCase();
    const isAdmin = userEmail === adminEmail || req.user?.isAdmin;

    const { User } = await import('../models/User.js');
    const user = await User.findOne({
      $or: [ { uid: req.user?.uid }, { email: req.user?.email } ]
    });

    const unlockedSet = new Set(user?.unlockedSignals || []);
    const isUnlocked = isAdmin || unlockedSet.has(id) || unlockedSet.has(`pattern_${cleanId}`);

    if (!isUnlocked) {
      return res.status(403).json({
        success: false,
        error: 'Acesso negado. Desbloqueie este padrão gráfico para ver a análise completa.',
        code: 'PATTERN_LOCKED'
      });
    }

    const { PatternHunterDetection } = await import('../models/PatternHunterDetection.js');
    const detection = await PatternHunterDetection.findById(cleanId).lean();

    if (!detection) {
      return res.status(404).json({ success: false, error: 'Padrão gráfico não encontrado.' });
    }

    const { generatePatternContextAnalysis } = await import('../services/patternHunterAgent.js');
    const analysis = await generatePatternContextAnalysis(detection);

    sendSuccess(res, analysis);
  } catch (error) {
    sendError(res, error);
  }
};
