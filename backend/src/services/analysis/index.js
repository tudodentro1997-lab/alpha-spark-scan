import { createHash } from 'node:crypto';
import { buildConfirmedPivotReference } from './marketStructureEngine.js';
import * as indicators from './indicators.js';
import { prepareAnalysisIndicators } from '../quant/analysisIntegration.js';
import { reviewSignalSnapshot } from '../quant/advisoryClient.js';
import * as smartMoney from './smartMoney.js';
import { detectPatterns as detectChartPatterns } from './patternEngine.js';
import { detectCandlestickPatterns } from './candlestickEngine.js';
import { renderPatternChart, svgToDataUri } from './patternChartRenderer.js';
import { detectReversal } from './reversalDetector.js';
import { getMultiTFReversalConfluence } from './multiTFConfluence.js';
import { macroService } from './macroService.js';
import { generateDetailedReasoning, generateCockpitData } from './detailedReasoning.js';
import { institutionalConfluence } from './institutionalConfluence.js';
import { institutionalShortConfluence } from './institutionalShortConfluence.js';
import { aiProvider } from '../ai/aiProvider.js';
import { sessionFilter } from './sessionFilter.js';
import { analyzeOrderBook, getOrderBookScoreBonus } from './orderBookAnalyzer.js';
import { exchange as exchangeService } from '../exchange.js';
import { newsGuard } from './newsGuard.js';
import { getScoreBucket } from '../signalJournal.js';
import { riskGuard } from '../riskGuard.js';
import { buildDirectionalDecision } from './decisionEngine.js';
import { buildZoneMap } from './zoneEngine.js';
import { buildAntiRepaintLedger } from './antiRepaintLedger.js';
import { CANDLE_TIMEFRAME_MS, getCandleCloseTime, inspectCandleSeries, resolveAnalysisAsOfTime, selectClosedCandles } from './candleIntegrity.js';
import { getTechnicalScoreSemantics } from './scoreSemantics.js';
import { calibrateFinalScore } from './scoreCalibration.js';
import { analyzeMarketRegime } from './marketRegimeEngine.js';
import { classifyTradeContext } from './tradeContextClassifier.js';
import { detectEarlyMove } from './earlyMoveEngine.js';
import { formatRawPrice } from '../../utils/formatter.js';
import { analyzeMovementLifecycle, buildMovementStageObservation } from './movementLifecycleEngine.js';
import { analyzePreMoveIntelligence } from './preMoveIntelligenceEngine.js';
import { buildMovingAverageContext, buildMultiTimeframeMAContext } from './movingAverageContext.js';
import { applyEntryTimingToExecutionQuality, classifyEntryTiming } from './entryTimingEngine.js';
import logger from '../../utils/logger.js';
import { cvdStreamService } from '../cvdStreamService.js';
import { usableCvdEvidence } from './cvdEvidence.js';
import { assessSetupReadiness } from './setupReadiness.js';
import { buildInputDataQuality, recheckInputFreshness } from './marketDataContract.js';
import { captureOfficialAtr } from './radarAtrOriginal.js';
import { buildUnavailableDerivatives, markDerivativesAvailable } from '../scanner/marketDataAvailability.js';
import { signalInputDiagnostics } from '../observability/signalInputDiagnostics.js';
import { detectLateEntryBlocker } from './lateEntryBlocker.js';
import { getAssetDnaProfile, resolveAssetDnaThreshold } from './assetDnaProfile.js';
import { generateVisualReplaySvg } from './visualReplayGenerator.js';
import { registerRadarObservationCandles } from './radarObservationChart.js';
import { decisionAutoLearner } from './decisionAutoLearner.js';
import { buildValidationMapVolumeData, generateValidationMap } from './validationMap.js';
import { runNexusAgents } from '../nexusAgents/index.js';
import { aggregateContextualTimeframeStates, classifyContextualTimeframeState } from './mtfAdapter.js';
import {
  buildDecisionTrace,
  buildFinalExecutionDecision,
  buildTradePlanContract,
  normalizeExecutionBlockers,
  resolveCanonicalMarketState
} from './executionDecision.js';
import {
  buildManualEntryVerdict,
  hasTimingBlocker,
  isManualTimingSource,
  manualStageFromTiming
} from './manualEntryVerdict.js';


// ─── BTC Global State (cache para evitar re-fetch a cada análise) ──────────
let _btcBiasCache = { trend1h: 'neutral', trend4h: 'neutral', change24h: 0, timestamp: 0 };
let _btcBiasPending = null;
const BTC_CACHE_MS = 5 * 60 * 1000; // Atualizar a cada 5 min

async function getBTCBias(options = {}) {
  if (options.btcBias) return options.btcBias;
  const now = Date.now();
  if (now - _btcBiasCache.timestamp < BTC_CACHE_MS) return _btcBiasCache;
  if (_btcBiasPending) return _btcBiasPending;

  _btcBiasPending = (async () => {
    try {
      const [klines1h, klines4h] = await Promise.all([
        exchangeService.fetchOHLCV('BTC/USDT', '1h', 60, 'binance', 'spot'),
        exchangeService.fetchOHLCV('BTC/USDT', '4h', 60, 'binance', 'spot'),
      ]);
      const closedBtc1h = safeSlice(klines1h);
      const closedBtc4h = safeSlice(klines4h);
      const struct1h = smartMoney.detectStructure(closedBtc1h, '1h');
      const struct4h = smartMoney.detectStructure(closedBtc4h, '4h');

      let btcChange24h = 0;
      if (closedBtc1h.length >= 25) {
        const currentBTCPrice = closedBtc1h[closedBtc1h.length - 1].close;
        const prev24hBTCPrice = closedBtc1h[closedBtc1h.length - 25].close;
        if (prev24hBTCPrice > 0) {
          btcChange24h = ((currentBTCPrice - prev24hBTCPrice) / prev24hBTCPrice) * 100;
        }
      }

      _btcBiasCache = {
        trend1h: struct1h.trend,
        trend4h: struct4h.trend,
        change24h: btcChange24h,
        timestamp: now,
      };
      logger.info(`[BTC GUARD] Bias atualizado: 1H=${struct1h.trend} | 4H=${struct4h.trend} | 24H_Change=${btcChange24h.toFixed(2)}%`);
    } catch (e) {
      logger.warn(`[BTC GUARD] Falha ao buscar bias do BTC: ${e.message}`);
    }
    return _btcBiasCache;
  })();

  try {
    return await _btcBiasPending;
  } finally {
    _btcBiasPending = null;
  }
}

// ─── Helpers ─────────────────────────────────────────────────
export function safeSlice(arr) {
  return selectClosedCandles(arr);
}

const DATA_QUALITY_MIN_CANDLES = {
  '5m': 30,
  '15m': 30,
  '1h': 30,
  '4h': 30,
  '1d': 30,
  '1w': 12,
};

export function buildDataQualityGate({
  selectedTimeframe = '1h',
  executionTimeframe = '1h',
  asOfTime = null,
  decisionTime = null,
  inputQuality = null,
  allowDegradedHtfForScout = false,
  closed5m = [],
  closed15m = [],
  closed1h = [],
  closed4h = [],
  closed1d = [],
  closed1w = [],
} = {}) {
  const candlesByTf = {
    '5m': closed5m,
    '15m': closed15m,
    '1h': closed1h,
    '4h': closed4h,
    '1d': closed1d,
    '1w': closed1w,
  };
  const timeframes = Object.entries(candlesByTf).reduce((acc, [tf, candles]) => {
    const count = Array.isArray(candles) ? candles.length : 0;
    const minimum = DATA_QUALITY_MIN_CANDLES[tf] || 30;
    const integrity = inspectCandleSeries(candles, tf, decisionTime ?? asOfTime);
    acc[tf] = {
      available: count >= minimum,
      integritySafe: integrity.executionSafe,
      count,
      minimum,
      integrity,
      role: tf === executionTimeframe
        ? 'execution'
        : ['4h', '1d'].includes(tf)
          ? 'macro_context'
          : tf === '1w'
            ? 'macro_optional'
            : 'trigger_context'
    };
    return acc;
  }, {});

  const required = new Set([
    '1h',
    executionTimeframe,
    ...(allowDegradedHtfForScout ? [] : ['4h', '1d'])
  ]);
  if (selectedTimeframe === 'multi') {
    required.add('15m');
    required.add('5m');
  }

  const insufficientRequired = [...required]
    .filter(tf => timeframes[tf] && !timeframes[tf].available);
  const unsafeRequired = [...required]
    .filter(tf => timeframes[tf]?.available && !timeframes[tf].integritySafe);
  const warnings = [];
  const hardBlockers = [];
  const softBlockers = [];
  if (!timeframes['1h'].available || !timeframes['1h'].integritySafe) {
    hardBlockers.push('LIFECYCLE_1H_DATA_UNAVAILABLE');
  }
  if (inputQuality) {
    hardBlockers.push(...inputQuality.hardBlockers);
    warnings.push(...inputQuality.warnings);
  }

  if (timeframes[executionTimeframe] && !timeframes[executionTimeframe].available) {
    hardBlockers.push('EXECUTION_TF_DATA_INSUFFICIENT');
  }
  if (timeframes[executionTimeframe]?.available && !timeframes[executionTimeframe].integritySafe) {
    hardBlockers.push('EXECUTION_TF_DATA_INTEGRITY_FAILED');
  }
  const htfMissing = ['4h', '1d'].filter(tf => timeframes[tf] && !timeframes[tf].available);
  if (htfMissing.length > 0) {
    if (allowDegradedHtfForScout) softBlockers.push('HTF_DATA_DEGRADED_SCOUT_ONLY');
    else hardBlockers.push('HTF_DATA_INSUFFICIENT');
    warnings.push(`Contexto macro incompleto: ${htfMissing.join(', ')}`);
  }
  const htfUnsafe = ['4h', '1d'].filter(tf => timeframes[tf]?.available && !timeframes[tf].integritySafe);
  if (htfUnsafe.length > 0) {
    hardBlockers.push('HTF_DATA_INTEGRITY_FAILED');
    warnings.push(`Integridade do contexto macro reprovada: ${htfUnsafe.join(', ')}`);
  }
  for (const [tf, row] of Object.entries(timeframes)) {
    const integrity = row.integrity;
    if (integrity.gapCount > 0) warnings.push(`CANDLES_WITH_GAPS_${tf}`);
    if (!integrity.executionSafe && row.available) warnings.push(`CANDLE_INTEGRITY_FAILED_${tf}`);
  }
  if (!timeframes['1w']?.available) {
    warnings.push('Sem candle semanal suficiente; semanal marcado como indisponivel.');
  }

  const qualityScore = Math.max(
    0,
    Math.round(100 - insufficientRequired.length * 18 - unsafeRequired.length * 18 - (warnings.length ? Math.min(12, warnings.length * 4) : 0))
  );

  return {
    version: 'data-quality-v2',
    selectedTimeframe,
    executionTimeframe,
    timeframes,
    required: [...required],
    insufficientRequired,
    unsafeRequired,
    allowDegradedHtfForScout,
    degradedHtf: [...new Set([...htfMissing, ...htfUnsafe])],
    qualityScore,
    executionAllowed: hardBlockers.length === 0,
    hardBlockers: [...new Set(hardBlockers)],
    softBlockers: [...new Set(softBlockers)],
    warnings: [...new Set(warnings)]
  };
}

function shouldRunNexusAgentsShadow(options = {}) {
  if (options.disableNexusAgentsShadow === true) return false;
  return String(process.env.NEXUS_AGENTS_SHADOW_DISABLED || '').toLowerCase() !== 'true';
}

function buildNexusAgentsShadowInput({
  baseSymbol,
  marketType,
  execTF,
  execKlines,
  closed5m,
  closed15m,
  closed1h,
  closed4h,
  closed1d,
  supportLevels,
  resistanceLevels,
  supportZones,
  resistanceZones,
  stage1_exec,
  stage1_4h,
  stage1_1d,
  marketRegime,
  currentPrice,
  atr,
  rsiMain,
  macdData,
  adxData,
  derivatives,
  aiResult,
  result,
  maContext,
  multiTimeframeMAContext
}) {
  const legacyDirection = aiResult?.signal === 'LONG' || aiResult?.signal === 'SHORT'
    ? aiResult.signal
    : 'NEUTRAL';

  return {
    symbol: baseSymbol,
    market: marketType || 'crypto',
    timeframe: execTF,
    candles: execKlines,
    indicators: {
      atr,
      rsi: rsiMain,
      macd: macdData,
      adx: adxData,
      currentPrice,
      derivatives
    },
    levels: {
      support: supportLevels,
      resistance: resistanceLevels,
      supportZones,
      resistanceZones
    },
    marketContext: {
      stage1: stage1_exec,
      stage4h: stage1_4h,
      stage1d: stage1_1d,
      marketRegime,
      entryTiming: result?.entryTiming || null,
      movementLifecycle: result?.movementLifecycle || null,
      earlyMove: result?.earlyMove || null,
      smartMoneyData: result?.smartMoneyData || result?.smartMoney || null,
      executionPlan: result?.executionPlan || null,
      tradeStrategy: result?.tradeStrategy || null,
      opportunityQuality: result?.opportunityQuality || null,
      maContext: maContext || result?.maContext || null,
      multiTimeframeMAContext: multiTimeframeMAContext || result?.multiTimeframeMAContext || null,
      legacy: {
        signalStage: result?.signalStage || 'NEUTRAL',
        opportunityState: result?.opportunityState || 'NO_OPPORTUNITY',
        direction: legacyDirection,
        confidenceScore: result?.confidenceScore || 0,
        isExecutable: result?.isExecutable === true
      }
    },
    executionPlan: result?.executionPlan || null,
    tradeStrategy: result?.tradeStrategy || null,
    opportunityQuality: result?.opportunityQuality || null,
    higherTimeframes: {
      '5m': closed5m,
      '15m': closed15m,
      '1h': closed1h,
      '4h': closed4h,
      '1d': closed1d
    },
    scanScope: {
      source: 'analysis_shadow',
      legacySignalStage: result?.signalStage || 'NEUTRAL',
      legacyRawSignal: aiResult?.signal || 'NO_TRADE'
    },
    thesis: legacyDirection === 'NEUTRAL' ? null : {
      agent: 'LegacyAnalysis',
      direction: legacyDirection,
      pattern: result?.setupType || result?.rawSetupType || 'legacy_analysis',
      phase: result?.signalStage || 'NEUTRAL',
      confidence: result?.confidenceScore || 0,
      entryZone: result?.tradeStrategy?.entryZone || (Number(aiResult?.entry) > 0 ? {
        bottom: Number(aiResult.entry),
        top: Number(aiResult.entry),
        midpoint: Number(aiResult.entry)
      } : null),
      triggerPrice: Number(aiResult?.entry || currentPrice),
      stopLoss: Number(aiResult?.stopLoss),
      takeProfit: [Number(aiResult?.takeProfit1), Number(aiResult?.takeProfit2), Number(aiResult?.takeProfit3)].filter(Number.isFinite),
      riskReward: Number(aiResult?.riskRewardRatio),
      executionPlan: result?.executionPlan || null,
      tradeStrategy: result?.tradeStrategy || null,
      opportunityQuality: result?.opportunityQuality || null,
      reason: aiResult?.reason || result?.signalReason || ''
    },
    timestamp: new Date().toISOString()
  };
}

function resolveOpportunityState({
  signalStage = 'NEUTRAL',
  hasDirectionalIntent = false,
  isExecutable = false,
  blockedByGuard = false,
  dataQualityGate = null,
  entryTiming = {},
  marketRegime = {},
  riskAdjustment = {},
  tradeContext = {},
  executionBlockers = []
} = {}) {
  if (!hasDirectionalIntent) return 'NO_OPPORTUNITY';
  if (executionBlockers.includes('ENTRY_TOO_LATE_WAIT_PULLBACK') ||
      executionBlockers.includes('LATE_ENTRY_SEVERE_RISK_EXCEEDED') ||
      executionBlockers.includes('LATE_ENTRY_SEVERE_ATR_EXCEEDED') ||
      executionBlockers.includes('BLOCK_CHASE_EXHAUSTION') ||
      entryTiming?.blocked === true ||
      entryTiming?.action === 'WAIT_PULLBACK') {
    return executionBlockers.some(reason => String(reason).startsWith('LATE_ENTRY_SEVERE')) ? 'LATE_ENTRY_BLOCKED' : 'WAIT_PULLBACK';
  }
  if (entryTiming?.action === 'SCOUT_ONLY' || entryTiming?.action === 'SCOUT_ALLOWED') return 'SCOUT_ONLY';
  if (blockedByGuard) return 'GUARD_BLOCKED';
  if (dataQualityGate?.executionAllowed === false) return 'DATA_BLOCKED';
  if (isExecutable) return 'FULL_EXECUTABLE';
  if (riskAdjustment?.executionModeOverride === 'SCOUT') return 'SCOUT_READY';
  if (entryTiming?.action === 'SCOUT_ALLOWED' || entryTiming?.action === 'SCOUT_ONLY') return 'SCOUT_READY';
  if (marketRegime?.action === 'WATCH_REVERSAL_FORMING' || /REVERSAL/i.test(String(tradeContext?.tradeType || ''))) {
    return executionBlockers.includes('REVERSAL_FORMING_WAIT_FIRST_REACTION')
      ? 'REVERSAL_SCOUT'
      : 'REVERSAL_WATCH';
  }
  if (signalStage === 'ENTRY') return 'ENTRY_READY';
  if (signalStage === 'ENTRY_RELEASED') return 'ENTRY_RELEASED';
  if (signalStage === 'WAIT_PULLBACK') return 'WAIT_PULLBACK';
  if (signalStage === 'LATE_ENTRY_BLOCKED') return 'LATE_ENTRY_BLOCKED';
  if (signalStage === 'SCOUT_ONLY') return 'SCOUT_ONLY';
  if (signalStage === 'DIRECTION_ONLY') return 'DIRECTION_ONLY';
  if (signalStage === 'SETUP') return 'SETUP_READY';
  if (signalStage === 'WATCHING') return 'WATCHING';
  if (signalStage === 'BLOCKED') return 'BLOCKED';
  return 'WATCHING';
}

function getDecisionActionLabel({ signalStage, opportunityState, isActiveSignal }) {
  if (opportunityState === 'LATE_ENTRY_BLOCKED' || signalStage === 'LATE_ENTRY_BLOCKED') return 'Entrada bloqueada: movimento esticado';
  if (opportunityState === 'WAIT_PULLBACK' || signalStage === 'WAIT_PULLBACK') return 'Aguardar pullback/reteste';
  if (opportunityState === 'SCOUT_ONLY' || signalStage === 'SCOUT_ONLY') return 'Apenas scout pequeno';
  if (opportunityState === 'DIRECTION_ONLY' || signalStage === 'DIRECTION_ONLY') return 'Direcao provavel, sem entrada';
  if (signalStage === 'ENTRY_RELEASED') return 'Entrada liberada';
  if (!isActiveSignal) return 'Esperar';
  if (opportunityState === 'FULL_EXECUTABLE' || signalStage === 'EXECUTABLE') return 'Entrada liberada';
  if (opportunityState === 'SCOUT_READY') return 'Scout pronto';
  if (opportunityState === 'REVERSAL_SCOUT') return 'Reversao em scout';
  if (opportunityState === 'ENTRY_READY' || signalStage === 'ENTRY') return 'Gatilho proximo';
  if (opportunityState === 'DATA_BLOCKED') return 'Aguardar dados';
  if (opportunityState === 'GUARD_BLOCKED') return 'Nao executar';
  return 'Observar';
}

const FALLBACK_STAGE2 = (price, mult = 1.05) => ({
  liquidityZones: [], stopHuntDetected: false,
  nearestLiquidityAbove: price * mult,
  nearestLiquidityBelow: price * (2 - mult),
});

const SUPPORTED_EXECUTION_TIMEFRAMES = ['5m', '15m', '1h', '4h', '1d', '1w', 'multi'];
const MANUAL_MTF_ORDER = ['5m', '15m', '1h', '4h', '1d'];
const MANUAL_MTF_WEIGHTS = {
  '5m': 0.85,
  '15m': 1.0,
  '1h': 1.25,
  '4h': 1.55,
  '1d': 1.75,
};

const clampNumber = (value, min, max) => Math.max(min, Math.min(max, value));
const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const lastFinite = (values = []) => [...values].reverse().find(isFiniteNumber);
const toUiSignal = (direction) => (
  direction === 'LONG' ? 'Long' : direction === 'SHORT' ? 'Short' : 'Aguardar'
);

function buildZoneContexts(contexts = []) {
  const seen = new Set();
  return contexts.filter((context) => {
    if (!context?.timeframe || seen.has(context.timeframe)) return false;
    seen.add(context.timeframe);
    return Array.isArray(context.candles) && context.candles.length >= 20;
  });
}

export function buildTimeframeReading(timeframe, candles = [], selectedTimeframe = '1h') {
  if (!Array.isArray(candles) || candles.length < 20) {
    return {
      timeframe,
      available: false,
      candleCount: Array.isArray(candles) ? candles.length : 0,
      reason: 'insufficient_closed_candles',
      weight: MANUAL_MTF_WEIGHTS[timeframe] || 1,
      signal: 'Aguardar',
      direction: 'NEUTRAL',
      confidence: 0,
      biasScore: 0,
      longScore: 0,
      shortScore: 0,
      state: 'NO_DATA',
      trendStrength: 0,
      exhaustionRisk: 0,
      reversalPressure: 0,
      compressionPressure: 0,
      timingQuality: 0,
      evidence: [],
    };
  }

  const closes = candles.map(k => Number(k.close)).filter(Number.isFinite);
  const last = candles[candles.length - 1];
  const structure = smartMoney.detectStructure(candles, timeframe) || {};
  const rsi = indicators.calcRSI(closes);
  const macd = indicators.calcMACD(closes);
  const previousMacd = closes.length > 21 ? indicators.calcMACD(closes.slice(0, -1)) : null;
  const adx = indicators.calcADX(candles);
  const previousAdx = candles.length > 20 ? indicators.calcADX(candles.slice(0, -1)) : null;
  const atrValues = indicators.calcATR(candles, 14);
  const atr = Array.isArray(atrValues) ? lastFinite(atrValues) : Number(atrValues);
  const ema21 = lastFinite(indicators.calcEMA(closes, 21) || []);
  const ema50 = lastFinite(indicators.calcEMA(closes, 50) || []);
  const currentClose = Number(last?.close || closes[closes.length - 1] || 0);
  const volumeWindow = candles.slice(-20).map(k => Number(k.volume || 0));
  const avgVolume = volumeWindow.length
    ? volumeWindow.reduce((sum, value) => sum + value, 0) / volumeWindow.length
    : 0;
  const lastVolume = Number(last?.volume || 0);
  const reasons = [];
  let longScore = 0;
  let shortScore = 0;

  if (structure.trend === 'bullish') {
    longScore += 34;
    reasons.push('structure_bullish');
  } else if (structure.trend === 'bearish') {
    shortScore += 34;
    reasons.push('structure_bearish');
  } else {
    reasons.push('structure_ranging');
  }

  if (structure.bos && structure.trend === 'bullish') {
    longScore += 12;
    reasons.push('bos_bullish');
  }
  if (structure.bos && structure.trend === 'bearish') {
    shortScore += 12;
    reasons.push('bos_bearish');
  }
  if (structure.choch && structure.trend === 'bullish') {
    longScore += 10;
    reasons.push('choch_bullish');
  }
  if (structure.choch && structure.trend === 'bearish') {
    shortScore += 10;
    reasons.push('choch_bearish');
  }
  if (structure.phase === 'pullback' && structure.trend === 'bullish') longScore += 5;
  if (structure.phase === 'pullback' && structure.trend === 'bearish') shortScore += 5;

  if (isFiniteNumber(rsi)) {
    if (rsi >= 55 && rsi <= 72) longScore += 10;
    if (rsi <= 45 && rsi >= 28) shortScore += 10;
    if (rsi > 72) {
      longScore += 4;
      reasons.push('rsi_overheated');
    }
    if (rsi < 28) {
      shortScore += 4;
      reasons.push('rsi_oversold');
    }
  }

  if (isFiniteNumber(macd?.histogram)) {
    if (macd.histogram > 0) longScore += 9;
    if (macd.histogram < 0) shortScore += 9;
  }

  if (isFiniteNumber(currentClose) && isFiniteNumber(ema21) && isFiniteNumber(ema50)) {
    if (currentClose > ema21 && ema21 > ema50) {
      longScore += 12;
      reasons.push('ema_stack_bullish');
    }
    if (currentClose < ema21 && ema21 < ema50) {
      shortScore += 12;
      reasons.push('ema_stack_bearish');
    }
  }

  const adxValue = adx?.value ?? adx?.adx;
  const previousAdxValue = previousAdx?.value ?? previousAdx?.adx;
  if (isFiniteNumber(adxValue)) {
    if (adxValue >= 25 && structure.trend === 'bullish') longScore += 8;
    if (adxValue >= 25 && structure.trend === 'bearish') shortScore += 8;
    if (adxValue > 0 && adxValue < 18) reasons.push('low_adx_chop_risk');
  }

  if (avgVolume > 0 && lastVolume > avgVolume * 1.15) {
    if (longScore > shortScore) longScore += 4;
    if (shortScore > longScore) shortScore += 4;
    reasons.push('volume_expansion');
  }

  const weight = (MANUAL_MTF_WEIGHTS[timeframe] || 1) + (selectedTimeframe === timeframe ? 0.35 : 0);
  longScore = clampNumber(longScore, 0, 100);
  shortScore = clampNumber(shortScore, 0, 100);
  const biasScore = clampNumber(longScore - shortScore, -100, 100);
  const direction = biasScore >= 8 ? 'LONG' : biasScore <= -8 ? 'SHORT' : 'NEUTRAL';
  const confidence = direction === 'NEUTRAL'
    ? clampNumber(Math.round(45 - Math.min(15, Math.abs(biasScore))), 0, 100)
    : clampNumber(Math.round(42 + Math.abs(biasScore) * 0.7 + (adxValue >= 25 ? 6 : 0)), 0, 100);
  const macdLosing = isFiniteNumber(macd?.histogram) && isFiniteNumber(previousMacd?.histogram)
    && Math.abs(macd.histogram) < Math.abs(previousMacd.histogram);
  const adxLosing = isFiniteNumber(adxValue) && isFiniteNumber(previousAdxValue) && adxValue < previousAdxValue;
  const rsiExtreme = isFiniteNumber(rsi) && (rsi >= 72 || rsi <= 28);
  const body = Math.abs(Number(last?.close || 0) - Number(last?.open || 0));
  const range = Math.max(0, Number(last?.high || 0) - Number(last?.low || 0));
  const bodyEfficiency = range > 0 ? body / range : 0;
  const upperWick = range > 0 ? (Number(last.high) - Math.max(Number(last.open), Number(last.close))) / range : 0;
  const lowerWick = range > 0 ? (Math.min(Number(last.open), Number(last.close)) - Number(last.low)) / range : 0;
  const wickAgainst = direction === 'LONG' ? upperWick >= 0.42 : direction === 'SHORT' ? lowerWick >= 0.42 : false;
  const distanceFromEma21Atr = isFiniteNumber(atr) && atr > 0 && isFiniteNumber(ema21)
    ? Math.abs(currentClose - ema21) / atr
    : null;
  const extended = isFiniteNumber(distanceFromEma21Atr) && distanceFromEma21Atr >= 1.8;
  const contextualState = classifyContextualTimeframeState({
    direction,
    structure,
    rsiExtreme,
    macdLosing,
    adxLosing,
    adxValue,
    wickAgainst,
    extended,
    lowVolume: avgVolume > 0 && lastVolume < avgVolume * 0.8,
    bodyEfficiency
  });
  const { state, trendStrength, exhaustionRisk, reversalPressure, compressionPressure, timingQuality, evidence } = contextualState;

  return {
    timeframe,
    available: true,
    candleCount: candles.length,
    isExecutionTimeframe: selectedTimeframe === timeframe,
    weight: Number(weight.toFixed(2)),
    direction,
    signal: toUiSignal(direction),
    confidence,
    biasScore,
    longScore,
    shortScore,
    state,
    trendStrength,
    exhaustionRisk,
    reversalPressure,
    compressionPressure,
    timingQuality,
    evidence,
    close: currentClose,
    structure: {
      trend: structure.trend || 'ranging',
      phase: structure.phase || 'unknown',
      regime: structure.regime || null,
      bos: !!structure.bos,
      choch: !!structure.choch,
      positionInZone: structure.positionInZone,
    },
    indicators: {
      rsi: isFiniteNumber(rsi) ? Number(rsi.toFixed(2)) : null,
      macdHistogram: isFiniteNumber(macd?.histogram) ? Number(macd.histogram.toFixed(8)) : null,
      adx: isFiniteNumber(adxValue) ? Number(adxValue.toFixed(2)) : null,
      ema21: isFiniteNumber(ema21) ? ema21 : null,
      ema50: isFiniteNumber(ema50) ? ema50 : null,
    },
    reasons,
  };
}

export function buildMultiTimeframeComposite({
  selectedTimeframe,
  executionTimeframe,
  closed5m,
  closed15m,
  closed1h,
  closed4h,
  closed1d,
}) {
  const tfCandles = {
    '5m': closed5m,
    '15m': closed15m,
    '1h': closed1h,
    '4h': closed4h,
    '1d': closed1d,
  };
  const effectiveSelected = selectedTimeframe === 'multi' ? executionTimeframe : selectedTimeframe;
  const readings = MANUAL_MTF_ORDER.map(tf => buildTimeframeReading(tf, tfCandles[tf], effectiveSelected));
  const available = readings.filter(item => item.available);
  const totalWeight = available.reduce((sum, item) => sum + item.weight, 0) || 1;
  const weightedLong = available.reduce((sum, item) => sum + item.longScore * item.weight, 0) / totalWeight;
  const weightedShort = available.reduce((sum, item) => sum + item.shortScore * item.weight, 0) / totalWeight;
  const weightedBias = available.reduce((sum, item) => sum + item.biasScore * item.weight, 0) / totalWeight;
  const direction = weightedBias >= 8 ? 'LONG' : weightedBias <= -8 ? 'SHORT' : 'NEUTRAL';
  const alignedWeight = direction === 'NEUTRAL'
    ? 0
    : available
      .filter(item => item.direction === direction)
      .reduce((sum, item) => sum + item.weight, 0);
  const opposingWeight = direction === 'NEUTRAL'
    ? 0
    : available
      .filter(item => item.direction !== 'NEUTRAL' && item.direction !== direction)
      .reduce((sum, item) => sum + item.weight, 0);
  const alignmentPct = totalWeight > 0 ? alignedWeight / totalWeight : 0;
  const opposingPct = totalWeight > 0 ? opposingWeight / totalWeight : 0;
  const confidence = direction === 'NEUTRAL'
    ? clampNumber(Math.round(45 - Math.min(20, Math.abs(weightedBias) * 0.4)), 0, 100)
    : clampNumber(Math.round(35 + Math.abs(weightedBias) * 0.55 + alignmentPct * 35 - opposingPct * 10), 0, 100);
  const dominant = available.reduce((best, item) => (
    !best || Math.abs(item.biasScore * item.weight) > Math.abs(best.biasScore * best.weight) ? item : best
  ), null);
  const consensus = {
    m5: toUiSignal(readings.find(item => item.timeframe === '5m')?.direction),
    m15: toUiSignal(readings.find(item => item.timeframe === '15m')?.direction),
    h1: toUiSignal(readings.find(item => item.timeframe === '1h')?.direction),
    h4: toUiSignal(readings.find(item => item.timeframe === '4h')?.direction),
    daily: toUiSignal(readings.find(item => item.timeframe === '1d')?.direction),
    weekly: 'Aguardar',
    composite: toUiSignal(direction),
  };
  const contextualComposite = aggregateContextualTimeframeStates(available, opposingPct, direction);

  return {
    version: 'manual-mtf-composite-v1',
    selectedTimeframe,
    executionTimeframe,
    direction,
    signal: toUiSignal(direction),
    confidence,
    weightedBias: Number(weightedBias.toFixed(2)),
    weightedLong: Number(weightedLong.toFixed(2)),
    weightedShort: Number(weightedShort.toFixed(2)),
    alignmentPct: Number((alignmentPct * 100).toFixed(1)),
    opposingPct: Number((opposingPct * 100).toFixed(1)),
    agreement: alignmentPct >= 0.72 ? 'aligned' : opposingPct >= 0.35 ? 'conflicted' : 'mixed',
    stateCounts: contextualComposite.stateCounts,
    elevatedConflict: contextualComposite.elevatedConflict,
    entryAction: contextualComposite.entryAction,
    dominantTimeframe: dominant?.timeframe || null,
    timeframes: readings,
    consensus,
  };
}

// ─── Main Export ──────────────────────────────────────────────
/**
 * @param {string} symbol
 * @param {object} data          — { ticker, klines5m…klines1w, derivatives }
 * @param {string} exchange
 * @param {string} marketType
 * @param {string} targetTimeframe — '15m'|'1h'|'4h'|'1d'|'1w'|'multi'
 * @param {object} options         — { skipAI: true }
 */
export async function analyzeAsset(symbol, data, exchange = 'binance', marketType = 'spot', targetTimeframe = '1h', options = {}) {
  // The integration shares the exact existing close policy; it cannot authorize orders.
  if (!['spot', 'futures'].includes(marketType)) return analyzeAssetCore(symbol, data, exchange, marketType, targetTimeframe, options);
  const closedByTimeframe = Object.fromEntries(['5m', '15m', '1h', '4h', '1d', '1w'].map(tf => [tf, safeSlice(data?.[`klines${tf}`])]));
  const normalizedTF = SUPPORTED_EXECUTION_TIMEFRAMES.includes(targetTimeframe) ? targetTimeframe : '1h';
  const requiredTimeframes = [...new Set(['1h', normalizedTF === 'multi' ? '1h' : normalizedTF,
    ...['4h', '1d'].filter(tf => options.allowDegradedHtfForScout !== true || closedByTimeframe[tf].length > 0),
    ...(normalizedTF === 'multi' ? ['5m', '15m'] : []),
    ...(SUPPORTED_EXECUTION_TIMEFRAMES.includes(options.triggerTimeframe) && options.triggerTimeframe !== 'multi' ? [options.triggerTimeframe] : [])])];
  const asOf = options.backtestMode ? data.replayDecisionTime ?? Math.max(...Object.entries(closedByTimeframe).map(([tf, rows]) => resolveAnalysisAsOfTime(rows, tf) || 0)) : Date.now();
  let prepared;
  try {
    prepared = await prepareAnalysisIndicators({ symbol, exchange, market: marketType, closedByTimeframe, asOf, requiredTimeframes });
  } catch {
    return { symbol, signal: 'Aguardar', rawSignal: 'NO_TRADE', isExecutable: false, scoutReady: false,
      noTradeReason: 'INDICATOR_PROVIDER_UNAVAILABLE', executionBlockers: ['INDICATOR_PROVIDER_UNAVAILABLE'],
      finalExecutionDecision: buildFinalExecutionDecision({ dataQuality: { executionAllowed: false, hardBlockers: ['INDICATOR_PROVIDER_UNAVAILABLE'] },
        directionalDecision: { signal: 'NO_TRADE' }, executionBlockers: ['INDICATOR_PROVIDER_UNAVAILABLE'] }),
      indicatorProvenance: { available: false, reason: 'REQUIRED_PROVIDER_UNAVAILABLE' } };
  }
  const effectiveData = { ...data };
  if (prepared.provider === 'talib') for (const error of prepared.errors) if (!requiredTimeframes.includes(error.timeframe)) effectiveData[`klines${error.timeframe}`] = [];
  const result = await prepared.run(() => analyzeAssetCore(symbol, effectiveData, exchange, marketType, targetTimeframe, options));
  const selectedTF = normalizedTF === 'multi' ? '1h' : normalizedTF;
  const chart = prepared.entries.find(e => e.chart.timeframe === selectedTF)?.chart;
  const chartQuality = result.inputDataQuality?.timeframes?.[selectedTF];
  result.chartIndicatorSnapshot = chart ? { ...chart, confirmed: chart.confirmed === true &&
    chartQuality?.identityStatus === 'VERIFIED' && chartQuality.integritySafe === true &&
    chartQuality.absoluteFresh === true && chartQuality.reasons?.length === 0 } : null;
  result.auxiliaryOpinion = options.skipAI || options.backtestMode
    ? { status: 'UNAVAILABLE', operational: false, reason: 'SKIPPED_BY_CALLER' }
    : await reviewSignalSnapshot(result, result.chartIndicatorSnapshot);
  // An optional text review must not let a previously valid entry age past
  // the same freshness authority already enforced by the core pipeline.
  if (!options.backtestMode && (result.isExecutable || result.scoutReady)) {
    const lateBlockers = recheckInputFreshness(result, Date.now());
    if (lateBlockers.length) {
      result.executionBlockers = [...new Set([...(result.executionBlockers || []), ...lateBlockers])];
      result.dataQualityGate = { ...result.dataQualityGate, executionAllowed: false, hardBlockers: [...new Set([...(result.dataQualityGate?.hardBlockers || []), ...lateBlockers])] };
      result.finalExecutionDecision = buildFinalExecutionDecision({ dataQuality: { ...result.dataQualityGate, executionAllowed: false, hardBlockers: lateBlockers },
        directionalDecision: { signal: result.rawSignal }, tradePlan: result.tradePlan, executionBlockers: result.executionBlockers });
      result.isExecutable = false; result.scoutReady = false;
      if (result.scoutPlan) result.scoutPlan = { ...result.scoutPlan, ready: false };
      result.publicStatus = 'BLOCKED'; result.publicLabel = 'Entrada bloqueada';
      result.publicExplanation = 'Os dados expiraram durante o enriquecimento opcional.';
    }
  }
  result.indicatorProvenance = { provider: prepared.provider, errors: prepared.errors,
    snapshots: prepared.entries.map(e => ({ snapshotId: e.envelope.snapshotId, timeframe: e.chart.timeframe,
      engineVersion: e.chart.engineVersion, comparison: e.comparison })),
    coverage: 'Shared indicators.js exports; structural ATR helpers and VWAP remain explicitly Andros',
    stabilityValidated: false };
  return result;
}

async function analyzeAssetCore(symbol, data, exchange = 'binance', marketType = 'spot', targetTimeframe = '1h', options = {}) {
  try {
    if (!symbol || typeof symbol !== 'string') throw new Error('Symbol inválido ou ausente');
    
    if (!options.skipAutoLearner) {
      await decisionAutoLearner.init();
    }
    const adaptiveWeights = decisionAutoLearner.getAdaptiveWeights();

    const { ticker, klines5m, klines15m, klines1h, klines4h, klines1d, klines1w } = data;
    let derivatives = markDerivativesAvailable(data.derivatives || {});

    const normalizedTargetTimeframe = SUPPORTED_EXECUTION_TIMEFRAMES.includes(targetTimeframe) ? targetTimeframe : '1h';
    const isMulti = normalizedTargetTimeframe === 'multi';
    const backtestMode = options.backtestMode || false;
    const tickerPrice = Number(ticker.lastPrice || ticker.last || 0);
    const baseSymbol = (symbol || '').includes('/') ? symbol.split('/')[0] : (symbol || '').replace('USDT', '');

    // ── Closed klines (anti-repainting) ──────────────────────
    const rawByTimeframe = { '5m': klines5m, '15m': klines15m, '1h': klines1h, '4h': klines4h, '1d': klines1d, '1w': klines1w };
    const inputClosed = Object.fromEntries(Object.entries(rawByTimeframe).map(([tf, candles]) => [tf, safeSlice(candles)]));
    const decisionTime = backtestMode
      ? data.replayDecisionTime ?? Math.max(...Object.entries(inputClosed).map(([tf, candles]) => resolveAnalysisAsOfTime(candles, tf) || 0))
      : Date.now();
    const requiredInputTfs = [...new Set(['1h', isMulti ? '1h' : normalizedTargetTimeframe,
      ...['4h', '1d'].filter(tf => options.allowDegradedHtfForScout !== true || inputClosed[tf].length > 0),
      ...(isMulti ? ['5m', '15m'] : []),
      ...(SUPPORTED_EXECUTION_TIMEFRAMES.includes(options.triggerTimeframe) && options.triggerTimeframe !== 'multi' ? [options.triggerTimeframe] : [])])];
    const inputDataQuality = buildInputDataQuality({ closedByTimeframe: inputClosed, rawByTimeframe, requiredTimeframes: requiredInputTfs,
      decisionTime, exchange, marketType, symbol, ticker, collection: data.scannerDataQuality?.timings });
    const derivativesReceivedAt = data.scannerDataQuality?.timings?.derivatives?.receivedAt ?? data.derivatives?.receivedAt;
    const derivativesAgeMs = Number.isFinite(derivativesReceivedAt) ? decisionTime - derivativesReceivedAt : null;
    if (!backtestMode && (derivativesAgeMs === null || derivativesAgeMs < 0 || derivativesAgeMs > 300000)) {
      derivatives = buildUnavailableDerivatives(derivativesAgeMs === null ? 'DERIVATIVES_FRESHNESS_UNVERIFIED' : 'DERIVATIVES_STALE');
    }
    inputDataQuality.optionalData = { derivatives: { available: derivatives.available === true,
      receivedAt: derivativesReceivedAt ?? null, ageMs: derivativesAgeMs, reason: derivatives.reason ?? null } };
    if (!backtestMode) signalInputDiagnostics.record(inputDataQuality, { stage: 'INPUT' });
    for (const [tf, row] of Object.entries(inputDataQuality.timeframes)) {
      row.cacheAgeMs = data.scannerDataQuality?.optionalCache?.[tf]?.ageMs ?? null;
      if (row.reasons.includes(`DATA_RECEIVED_AFTER_DECISION_${tf}`)) {
        inputClosed[tf] = [];
        continue;
      }
      if (Number.isFinite(decisionTime)) {
        inputClosed[tf] = inputClosed[tf].filter(candle => {
          const close = getCandleCloseTime(candle, tf);
          return close === null || close <= decisionTime;
        });
      }
      // Invalid lifecycle context and optional inputs must not contribute confluence.
      if ((tf === '1h' || !requiredInputTfs.includes(tf)) &&
        (!row.integritySafe || !row.absoluteFresh || row.identityStatus === 'MISMATCH' ||
          (!requiredInputTfs.includes(tf) && row.identityStatus !== 'VERIFIED'))) inputClosed[tf] = [];
    }
    const { '5m': closed5m, '15m': closed15m, '1h': closed1h, '4h': closed4h, '1d': closed1d, '1w': closed1w } = inputClosed;

    // CVD live nunca deve contaminar replay historico/backtest.
    if (!backtestMode) {
      cvdStreamService.subscribe(symbol);
    }

    // ── Execution TF (SL + entry): always 1h for multi ───────
    const closedByTimeframe = { '5m': closed5m, '15m': closed15m, '1h': closed1h, '4h': closed4h, '1d': closed1d, '1w': closed1w };
    let execTF, execKlines;
    if (isMulti) {
      execTF = '1h'; execKlines = closed1h;
    } else {
      execTF = normalizedTargetTimeframe;
      execKlines = closedByTimeframe[normalizedTargetTimeframe] || closed1h;
    }
    const requestedTriggerTF = SUPPORTED_EXECUTION_TIMEFRAMES.includes(options.triggerTimeframe)
      ? options.triggerTimeframe
      : null;
    const triggerTF = requestedTriggerTF && requestedTriggerTF !== 'multi'
      ? requestedTriggerTF
      : isMulti
        ? (closed15m.length >= 30 ? '15m' : closed5m.length >= 30 ? '5m' : execTF)
        : execTF;
    const triggerKlines = closedByTimeframe[triggerTF] || execKlines;

    if (!execKlines || execKlines.length < 20) {
      if (inputDataQuality.timeframes?.[execTF]?.reasons?.includes(`DATA_RECEIVED_AFTER_DECISION_${execTF}`)) {
        const gate = buildDataQualityGate({ selectedTimeframe: normalizedTargetTimeframe, executionTimeframe: execTF,
          decisionTime, inputQuality: inputDataQuality, allowDegradedHtfForScout: options.allowDegradedHtfForScout === true,
          closed5m, closed15m, closed1h, closed4h, closed1d, closed1w });
        const directionalDecision = { signal: 'NO_TRADE' };
        return { symbol: baseSymbol, marketType, analysisIdentity: { symbol: symbol.toUpperCase(), exchange: String(exchange).toLowerCase(), marketType },
          signal: 'Aguardar', rawSignal: 'NO_TRADE', noTradeReason: `DATA_RECEIVED_AFTER_DECISION_${execTF}`,
          confidenceScore: 0, isExecutable: false, scoutReady: false, signalStage: 'BLOCKED', publicStatus: 'BLOCKED',
          publicLabel: 'Entrada bloqueada', publicExplanation: 'Dados recebidos depois do instante da decisao.',
          inputDataQuality, dataQualityGate: gate,
          executionBlockers: gate.hardBlockers, directionalDecision, tradePlan: null,
          finalExecutionDecision: buildFinalExecutionDecision({ dataQuality: gate, directionalDecision, executionBlockers: gate.hardBlockers }) };
      }
      throw new Error(`Dados insuficientes para análise em ${execTF}. Mínimo de 20 velas fechadas necessárias.`);
    }

    const asOfTime = resolveAnalysisAsOfTime(execKlines, execTF);
    const dataQualityGate = buildDataQualityGate({
      selectedTimeframe: normalizedTargetTimeframe,
      executionTimeframe: execTF,
      asOfTime,
      decisionTime,
      inputQuality: inputDataQuality,
      allowDegradedHtfForScout: options.allowDegradedHtfForScout === true,
      closed5m,
      closed15m,
      closed1h,
      closed4h,
      closed1d,
      closed1w,
    });

    const closedExecutionPrice = execKlines?.[execKlines.length - 1]?.close || tickerPrice || 0;
    const currentPrice = closedExecutionPrice;
    const displayPrice = tickerPrice || closedExecutionPrice;
    const antiRepaintLedger = buildAntiRepaintLedger({
      executionTF: execTF,
      asOfTime: decisionTime,
      backtestMode,
      analysisPrice: currentPrice,
      displayPrice,
      timeframes: {
        '5m': { raw: klines5m, closed: closed5m },
        '15m': { raw: klines15m, closed: closed15m },
        '1h': { raw: klines1h, closed: closed1h },
        '4h': { raw: klines4h, closed: closed4h },
        '1d': { raw: klines1d, closed: closed1d },
        '1w': { raw: klines1w, closed: closed1w }
      }
    });
    const marketSnapshot = {
      version: 'market-snapshot-v1',
      backtestMode,
      asOfTime,
      executionTF: execTF,
      analysisPrice: currentPrice,
      displayPrice,
      closedCandles: {
        '5m': closed5m.length,
        '15m': closed15m.length,
        '1h': closed1h.length,
        '4h': closed4h.length,
        '1d': closed1d.length,
        '1w': closed1w.length
      },
      dataPolicy: {
        usesClosedCandles: true,
        liveCvdAllowed: !backtestMode,
        adrUsesClosedDailyCandles: true
      },
      antiRepaintLedgerVersion: antiRepaintLedger.version,
      repaintRisk: antiRepaintLedger.verdict.repaintRisk,
      ledgerWarnings: antiRepaintLedger.warnings
    };

    // ── Classic Indicators (execution TF) ────────────────────
    const closesExec = execKlines.map(k => k.close);
    const rsiMain = indicators.calcRSI(closesExec);
    const adxData = indicators.calcADX(execKlines);
    const macdData = indicators.calcMACD(closesExec);

    // Arrays for reversalDetector
    const rsiArray = indicators.calcRSI(closesExec, 14, true);
    const macdArrays = indicators.calcMACD(closesExec, true);
    const atrArray = indicators.calcATR(execKlines, 14, true);
    const obvData = indicators.calcOBV(execKlines);
    const bbArrays = indicators.calcBollingerBands(closesExec, 20, true);
    const vwapData = indicators.calcVWAP(execKlines, { timeframe: execTF });
    const vwapAnalysis = indicators.analyzeVWAPPosition(currentPrice, vwapData);

    // ── Stage 1: Structure ────────────────────────────────────
    const stage1_exec = smartMoney.detectStructure(execKlines, execTF);
    const stage1_4h = smartMoney.detectStructure(closed4h, '4h');
    const stage1_1d = smartMoney.detectStructure(closed1d, '1d');
    const htfBias = { stage1_4h, stage1_1d };

    // ── Stage 2: Liquidity (separate for TP layering) ─────────
    // TP1 = 1h internal, TP2 = 4h institutional, TP3 = 1d extreme
    const stage2_exec = smartMoney.detectLiquidity(execKlines) || FALLBACK_STAGE2(currentPrice, 1.02);
    const stage2_4h = smartMoney.detectLiquidity(closed4h) || FALLBACK_STAGE2(currentPrice, 1.05);
    const stage2_1d = smartMoney.detectLiquidity(closed1d) || FALLBACK_STAGE2(currentPrice, 1.10);

    // ── Stage 3: OB + FVG ─────────────────────────────────────
    const stage3 = smartMoney.detectSmartMoneyZones(execKlines) || { orderBlocks: [], fairValueGaps: [] };
    const stage3_4h = smartMoney.detectSmartMoneyZones(closed4h) || { orderBlocks: [], fairValueGaps: [] };
    const stage3_1d = smartMoney.detectSmartMoneyZones(closed1d) || { orderBlocks: [], fairValueGaps: [] };
    const zoneMap = buildZoneMap({
      currentPrice,
      contexts: buildZoneContexts([
        {
          timeframe: execTF,
          candles: execKlines,
          structure: stage1_exec,
          liquidity: stage2_exec,
          smartMoneyZones: stage3
        },
        {
          timeframe: '4h',
          candles: closed4h,
          structure: stage1_4h,
          liquidity: stage2_4h,
          smartMoneyZones: stage3_4h
        },
        {
          timeframe: '1d',
          candles: closed1d,
          structure: stage1_1d,
          liquidity: stage2_1d,
          smartMoneyZones: stage3_1d
        }
      ])
    });

    // ── Stage 4: Derivatives + Volume ─────────────────────────
    const stage4 = smartMoney.detectDerivativesAndVolume(execKlines, ticker, derivatives);

    // ── Stage 5: Pattern Engine (REAL — patternEngine.js) ─────
    const chartPatterns = detectChartPatterns(execKlines, stage1_exec, execTF);
    const stage5 = {
      patterns: chartPatterns,
      tradablePatterns: chartPatterns.filter(pattern => pattern.tradable === true),
      visualOnlyPatterns: chartPatterns.filter(pattern => pattern.tradable !== true),
      candlestickPatterns: detectCandlestickPatterns(execKlines, { stage1: stage1_exec, timeframe: execTF })
    };

    // ── Stage 6: Reversal Detector (now active) ───────────────
    const stage6 = detectReversal(closed5m, closed15m, execKlines, closed4h, {
      rsi: rsiArray,
      macdHistogram: macdArrays?.histogram,
      atr: atrArray,
      obv: obvData?.values,
      bollingerBands: bbArrays,
    });

    // ── Multi-TF Confluence (now active) ─────────────────────
    const mtfConfluence = getMultiTFReversalConfluence(closed5m, closed15m, closed1h, closed4h, closed1d);
    const selectedTimeframe = options.manualSelectedTimeframe || options.requestedTimeframe || normalizedTargetTimeframe;
    const multiTimeframeComposite = buildMultiTimeframeComposite({
      selectedTimeframe,
      executionTimeframe: execTF,
      closed5m,
      closed15m,
      closed1h,
      closed4h,
      closed1d,
    });
    const maContext = buildMovingAverageContext(execKlines, 'RADAR_PRE_MOVEMENT');
    const multiTimeframeMAContext = buildMultiTimeframeMAContext({
      selectedTimeframe,
      executionTimeframe: execTF,
      closed5m,
      closed15m,
      closed1h,
      closed4h,
      closed1d,
    });
    // AUDIT FIX: MTF Confluence sempre ativo para garantir coerência entre modo manual e automático.
    // Antes, análises manuais em TFs específicos (ex: '1h') podiam ignorar confluência HTF.
    const useMtfConfluence = true;

    // ── Stage: Institutional Confluence (FLOW) ────────────────
    const stageInst = institutionalConfluence({
      candles: execKlines,
      oiData: derivatives?.oiHistory || [],
      rsiArray: rsiArray,
      volumeArray: execKlines.map(k => k.volume),
      fundingRate: derivatives?.fundingRate || 0
    });

    const stageInstShort = institutionalShortConfluence({
      candles: execKlines,
      oiData: derivatives?.oiHistory || [],
      rsiArray: rsiArray,
      volumeArray: execKlines.map(k => k.volume),
      fundingRate: derivatives?.fundingRate || 0
    });

    // Busca o dado ao vivo do CVD WebSocket somente em producao/live.
    const cvdNow = backtestMode ? asOfTime : Date.now();
    const cvdSnapshot = backtestMode
      ? (options.historicalCvdSnapshot || null)
      : cvdStreamService.getCvdData(symbol, { exchange, marketType, allowFuturesContext: options.allowFuturesCvdContext === true, now: cvdNow });
    const realCvd = usableCvdEvidence(cvdSnapshot, { now: cvdNow, exchange, marketType, symbol,
      allowFuturesContext: options.allowFuturesCvdContext === true, historical: backtestMode });
    if (realCvd && derivatives) {
      derivatives.orderFlow = { ...derivatives.orderFlow, realCvd };
    }

    const earlyMove = detectEarlyMove({
      klines5m: closed5m,
      klines15m: closed15m,
      derivatives,
      stage1: stage1_exec,
      currentPrice
    });
    const movementLifecycle = options.disableMovementLifecycle === true
      ? {
          version: 'movement-lifecycle-disabled',
          available: false,
          phase: 'DISABLED',
          direction: 'NEUTRAL',
          scores: {
            compressionScore: 0,
            ignitionScore: 0,
            continuationEntryScore: 0,
            exhaustionScore: 0,
            reversalFormationScore: 0,
            lateEntryRisk: 0
          },
          reasons: ['movement_lifecycle_disabled_for_baseline'],
          shouldWatch: false,
          allowsScout: false,
          blocksChase: false,
          currentPrice
        }
      : analyzeMovementLifecycle({
          klines5m: closed5m,
          klines15m: closed15m,
          klines1h: closed1h,
          currentPrice,
          stage1: stage1_exec,
          stage2: stage2_exec,
          stage6,
          earlyMove,
          derivatives
        });

    const preMoveIntelligence = analyzePreMoveIntelligence({
      symbol,
      market: marketType,
      timeframe: execTF,
      klines5m: closed5m,
      klines15m: closed15m,
      klines1h: closed1h,
      klines4h: closed4h,
      smartMoneyContext: {
        stage1: stage1_exec,
        stage1_4h,
        stage1_1d,
        stage2: stage2_exec,
        stage3,
        stage4,
        stage5,
        zoneMap
      },
      reversalContext: stage6,
      earlyMove,
      movementLifecycle,
      derivatives,
      realCvd,
      options: { androsAiEngineIntegrationEnabled: false, asOfTime: cvdNow }
    });

    // ── Score + Signal ────────────────────────────────────────
    const stages = {
      stage1: stage1_exec, stage1_4h, stage1_1d,
      stage2: stage2_exec, stage3, zoneMap, stage4, stage5, stage6,
      earlyMove,
      movementLifecycle,
      preMoveIntelligence,
      institutionalFlow: stageInst,
      institutionalFlowShort: stageInstShort,
      orderFlow: derivatives?.orderFlow,
      indicators: { rsi: rsiMain, macd: macdData },
      htfBias: { trend4h: stage1_4h.trend, trend1d: stage1_1d.trend },
      adx: adxData,
      atr: atrArray?.[atrArray.length - 1] || 0,
      multiTimeframeComposite,
      maContext,
      multiTimeframeMAContext,
      dataQualityGate,
      klines1d: closed1d
    };

    const smcScoreObj = smartMoney.calculateFinalScore(
      stages, execKlines, htfBias, macdData, useMtfConfluence ? mtfConfluence : null, options
    );
    stages.scoreBreakdown = smcScoreObj?.breakdown || [];
    stages.scoreObj = smcScoreObj;

    const directionalDecision = buildDirectionalDecision({
      stages,
      klines: execKlines,
      scoreObj: smcScoreObj,
      htfBias,
      mtf: useMtfConfluence ? mtfConfluence : null,
      vwapAnalysis,
      adaptiveWeights
    });
    stages.directionalDecision = directionalDecision;
    smcScoreObj.directionalDecision = directionalDecision;

    const aiResult = smartMoney.getAiSignal(
      execKlines,
      stage2_exec,
      stage2_4h,
      stage2_1d,
      smcScoreObj, stages, execTF, macdData, options
    );

    if (data.forceSignal) {
      const allowForceSignal = options.allowForceSignal === true ||
        (process.env.ALLOW_FORCE_SIGNAL === 'true' && process.env.NODE_ENV !== 'production');
      if (allowForceSignal) {
        aiResult.signal = data.forceSignal;
        logger.warn(`[DEBUG] forceSignal aplicado em modo autorizado para ${data.forceSignal}`);
      } else {
        stages.forceSignalIgnored = true;
        stages.forceSignalRequested = data.forceSignal;
        logger.warn(`[ANALYSIS] forceSignal ignorado por seguranca para ${symbol}. Use options.allowForceSignal=true apenas em teste controlado.`);
      }
    }

    // ── ORDER BOOK (PASSIVE LIQUIDITY) ──────────────────────
    let obAnalysis = null;
    let obScoreBonus = 0;

    const historicalOrderBookProvided = backtestMode &&
      Object.prototype.hasOwnProperty.call(options, 'orderBookDepth');
    if (!backtestMode || historicalOrderBookProvided) {
      try {
        const hasProvidedDepth = Object.prototype.hasOwnProperty.call(options, 'orderBookDepth');
        const hasSharedLoader = typeof options.orderBookLoader === 'function';
        const client = hasProvidedDepth || hasSharedLoader || options.skipOrderBookFetch === true
          ? null
          : exchangeService.getClient(exchange, marketType);
        if ((hasProvidedDepth || hasSharedLoader || client) && (aiResult.signal === 'LONG' || aiResult.signal === 'SHORT')) {
          const depth = hasProvidedDepth
            ? options.orderBookDepth
            : hasSharedLoader
              ? await options.orderBookLoader()
              : await client.fetchOrderBook(symbol, 100);
          if (!depth) throw new Error('Order book indisponivel no snapshot compartilhado');
          obAnalysis = analyzeOrderBook(depth, currentPrice);
          obScoreBonus = getOrderBookScoreBonus(obAnalysis, aiResult.signal);
          logger.info(`[ANALYSIS] OrderBook Analysis for ${symbol}: Imbalance: ${obAnalysis?.imbalance.toFixed(2)} | Bonus: ${obScoreBonus}`);
        }
      } catch (obErr) {
        logger.warn(`[ANALYSIS] Erro ao buscar Order Book para ${symbol}: ${obErr.message}`);
      }
    }

    const rawScore = smcScoreObj.rawScore || 0;

    // ── SESSION FILTER: ajustar score por qualidade da sessão ───
    const historicalSession = backtestMode ? options.historicalSessionSnapshot : null;
    const currentSession = historicalSession || (backtestMode
      ? { name: 'Backtest', emoji: 'BT', quality: 'Neutra' }
      : sessionFilter.getCurrentSession());
    let sessionAdj = historicalSession
      ? Number(historicalSession.scoreAdjustment || 0)
      : backtestMode ? 0 : sessionFilter.getSessionScoreAdjustment();
    let vwapBonus = vwapAnalysis.scoreBonus || 0;

    // ── CVD ABSORPTION BONUS (Real-Time) ──
    let cvdBonus = 0;
    let cvdReason = '';
    if (realCvd) {
      if (aiResult.signal === 'LONG' && realCvd.absorption === 'BULLISH') {
        cvdBonus = 2.0;
        cvdReason = 'Absorção Institucional Compradora (CVD Real divergindo do Preço)';
      } else if (aiResult.signal === 'SHORT' && realCvd.absorption === 'BEARISH') {
        cvdBonus = 2.0;
        cvdReason = 'Absorção Institucional Vendedora (CVD Real divergindo do Preço)';
      }
    }

    // ✅ FIX V3.0: Imunidade de Score Base. Só aplica bônus se o Setup Técnico for forte (>= 8.0)
    // --- 📈 RAMP-UP SUAVE DE PONTUAÇÃO (P0 PRIORIDADE) ---
    let rampFactor = 1.0;
    if (rawScore < 7.5) {
      rampFactor = 0.0;
    } else if (rawScore < 8.0) {
      rampFactor = (rawScore - 7.5) / 0.5;
    }
    sessionAdj *= rampFactor;
    obScoreBonus *= rampFactor;
    vwapBonus *= rampFactor;
    cvdBonus *= rampFactor;

    // Multiplicador fracionado para os bônus não estourarem a nota para 100 tão facilmente
    // Bônus institucionais agora empurram a nota suavemente para o limite
    // Passive order-book liquidity is spoofable, so it is only a capped soft adjustment.
    const orderBookSoftAdjustment = Math.max(-0.25, Math.min(0.25, obScoreBonus * 0.1));
    const totalBonus = ((sessionAdj + vwapBonus + cvdBonus) * 0.4) + orderBookSoftAdjustment;
    const adjustedScore = Math.max(0, Math.min(10, rawScore + totalBonus));
    let executionQuality = aiResult.executionQuality || {
      timingScore: 0,
      riskRewardScore: 0,
      label: aiResult.signal === 'NO_TRADE' ? 'no_trade' : 'unknown',
      warnings: []
    };
    const scoreComponents = {
      technicalConfluence: Number((adjustedScore * 10).toFixed(1)),
      directionalEdge: Number(directionalDecision.selectedScore || 0),
      directionalEdgeDelta: Number(directionalDecision.edgeDelta || 0),
      movementLifecycle: Number(Math.max(
        movementLifecycle?.scores?.ignitionScore || 0,
        movementLifecycle?.scores?.continuationEntryScore || 0,
        movementLifecycle?.scores?.reversalFormationScore || 0
      ).toFixed(1)),
      preExplosionScore: Number(preMoveIntelligence?.preExplosionScore || 0),
      exhaustionScore: Number(preMoveIntelligence?.exhaustionScore || 0),
      reversalReadinessScore: Number(preMoveIntelligence?.reversalReadinessScore || 0),
      accumulationPressureScore: Number(preMoveIntelligence?.accumulationPressureScore || 0),
      breakoutPreparationScore: Number(preMoveIntelligence?.breakoutPreparationScore || 0),
      executionTiming: Number(executionQuality.timingScore || 0),
      riskRewardQuality: Number(executionQuality.riskRewardScore || 0),
      flowConfirmation: null,
      regimeSpecificEdge: null,
      riskPlanQuality: Number(aiResult.tradeQuality?.riskPlanQuality?.score || 0),
      orderBookSoftAdjustment: Number((orderBookSoftAdjustment * 10).toFixed(1)),
      dataIntegrity: null,
      dataQuality: Number(dataQualityGate?.qualityScore || 0),
      smcLifecycleQuality: null,
      finalConfidence: null
    };

    if (totalBonus !== 0 && !backtestMode) {
      logger.info(`[ANALYSIS] Adjustments for ${symbol}: Session(${sessionAdj}) | VWAP(${vwapBonus}) | CVD_Abs(${cvdBonus}) | BookLeve(${orderBookSoftAdjustment.toFixed(2)}) | Final: ${adjustedScore.toFixed(2)}`);
    }

    // ── NEWS GUARD: Bloquear operações em janelas de alto risco macro ──
    let newsBlock = backtestMode && options.historicalNewsGuardResult
      ? options.historicalNewsGuardResult
      : { blocked: false, reason: '' };
    if (!backtestMode) {
      try {
        newsBlock = await newsGuard.isMarketSafeToTrade();
      } catch (e) {
        logger.warn(`[NEWS GUARD] Falha ao verificar calendário: ${e.message}`);
      }
    }

    // ── BTC GLOBAL GUARD: Simétrico para LONG e SHORT ──
    let btcBlock = { blocked: false, reason: '' };
    let btcBiasSnapshot = null;
    const baseIsBTC = symbol.startsWith('BTC');
    if (!baseIsBTC) {
      try {
        const btcBias = await getBTCBias(options);
        btcBiasSnapshot = btcBias;

        const altChange24h = Number(ticker?.priceChangePercent || ticker?.change24h || ticker?.percentage || 0);
        const btcChange24h = Number(btcBias.change24h || 0);
        
        // Limiar de desacoplamento de 6% (Alt superando ou caindo muito mais do que o BTC)
        const isBullishDecoupled = altChange24h - btcChange24h > 6.0;
        const isBearishDecoupled = btcChange24h - altChange24h > 6.0;

        // Bloquear LONG em Altcoin quando BTC está totalmente bearish, a menos que haja desacoplamento bullish
        if (aiResult.signal === 'LONG' && btcBias.trend4h === 'bearish' && btcBias.trend1h === 'bearish') {
          if (isBullishDecoupled) {
            if (!backtestMode) logger.info(`[BTC GUARD] 🔓 LONG PERMITIDO por desacoplamento em ${symbol} (Alt 24h=${altChange24h.toFixed(2)}% vs BTC 24h=${btcChange24h.toFixed(2)}%)`);
          } else {
            btcBlock = {
              blocked: true,
              reason: `BTC Risk-Off: Estrutura BTC 4H=${btcBias.trend4h} | 1H=${btcBias.trend1h}. Longs em Altcoins bloqueados.`,
            };
            if (!backtestMode) logger.warn(`[BTC GUARD] 🚨 LONG BLOQUEADO em ${symbol} — ${btcBlock.reason}`);
          }
        }

        // Bloquear SHORT em Altcoin quando BTC está totalmente bullish (não apostar contra a maré), a menos que haja desacoplamento bearish
        if (aiResult.signal === 'SHORT' && btcBias.trend4h === 'bullish' && btcBias.trend1h === 'bullish') {
          if (isBearishDecoupled) {
            if (!backtestMode) logger.info(`[BTC GUARD] 🔓 SHORT PERMITIDO por desacoplamento em ${symbol} (Alt 24h=${altChange24h.toFixed(2)}% vs BTC 24h=${btcChange24h.toFixed(2)}%)`);
          } else {
            btcBlock = {
              blocked: true,
              reason: `BTC Risk-On: Estrutura BTC 4H=${btcBias.trend4h} | 1H=${btcBias.trend1h}. Shorts em Altcoins bloqueados — não vende contra a maré do BTC.`,
            };
            if (!backtestMode) logger.warn(`[BTC GUARD] 🚨 SHORT BLOQUEADO em ${symbol} — ${btcBlock.reason}`);
          }
        }
      } catch (e) {
        if (!backtestMode) logger.warn(`[BTC GUARD] Falha ao verificar bias do BTC: ${e.message}`);
      }
    }

    // ── Result Mapping ────────────────────────────────────────
    let finalSignal = aiResult.signal === 'LONG' ? 'Long' : aiResult.signal === 'SHORT' ? 'Short' : 'Aguardar';
    let isActiveSignal = finalSignal !== 'Aguardar';

    // Precisão dinâmica: moedas abaixo de $1 precisam de mais casas decimais
    const priceStr = (p) => {
      if (!p || isNaN(p)) return '—';
      return formatRawPrice(Number(p));
    };
    const humanizeTechnicalReason = (reason) => {
      const text = String(reason || '').trim();
      if (!text) return 'Aguardando um gatilho operacional com melhor qualidade.';
      const upper = text.toUpperCase();
      const dictionary = {
        EXECUTION_BLOCKED: 'A execucao foi bloqueada pelo funil de seguranca.',
        RISK_GUARD_BLOCKED: 'O Risk Guard bloqueou a entrada neste momento.',
        DATA_QUALITY_BLOCKED: 'Os dados disponiveis ainda nao sao suficientes para liberar entrada.',
        ENTRY_TOO_LATE_WAIT_PULLBACK: 'O preco ja se afastou da zona ideal; aguardar pullback ou reteste.',
        ENTRY_SLIGHTLY_LATE_REDUCED_SIZE: 'A entrada esta um pouco atrasada; se operar, apenas scout pequeno.',
        TRADE_QUALITY_POOR: 'A qualidade do plano esta fraca para entrada agora.',
        DNA_BARRIER_HIGH_RISK_ASSET_FILTER: 'O historico/DNA do ativo exige confirmacao mais forte antes de operar.',
        REVERSAL_FORMING_WAIT_FIRST_REACTION: 'Reversao ainda em formacao; falta a primeira reacao confirmada.',
        REVERSAL_FORMING_WAIT_CONFIRMATION: 'Existe reversao em formacao, mas ainda falta CHOCH/reclaim/sweep confirmado antes de entrada.',
        EARLY_CONTINUATION_SCOUT_ONLY: 'Continuidade cedo demais para entrada cheia; apenas observacao ou scout pequeno.',
        PRE_EXPLOSION_WAIT_TRIGGER: 'Possivel pre-expansao detectada, mas ainda falta rompimento, reteste ou aceitacao.',
        BLOCK_CHASE_EXHAUSTION: 'Movimento cansado; evitar perseguir entrada na direcao atual.',
        DEAD_RANGE_NO_EDGE: 'Range morto: falta pressao, volume ou estrutura para entrada.',
        IGNITION_LATE_RISK_WAIT_PULLBACK: 'Ignicao inicial apareceu, mas o timing ja ficou arriscado; aguardar pullback.',
        LATE_ENTRY_BLOCKED: 'Entrada bloqueada por risco de perseguir movimento ja esticado.',
        BOS_IN_LOW_ADX_RANGE: 'Rompimento ocorreu em range fraco; precisa de aceite/volume para evitar falso rompimento.',
        NO_TRADE: 'Sem vantagem tecnica suficiente para entrar agora.'
      };
      if (dictionary[upper]) return dictionary[upper];
      if (upper.includes('BTC RISK-OFF')) return 'BTC esta em modo risk-off; longs em altcoins exigem confirmacao muito mais forte.';
      if (upper.includes('BTC RISK-ON')) return 'BTC esta forte; shorts em altcoins ficam mais arriscados sem desacoplamento claro.';
      if (upper.includes('SCORE TECNICO')) return text;
      if (text.includes(' ') && !text.includes('_')) return text;
      return text
        .replace(/_/g, ' ')
        .replace(/\s+/g, ' ')
        .toLowerCase()
        .replace(/^./, (char) => char.toUpperCase());
    };
    const formatZoneForUi = (zone) => zone ? ({
      id: zone.id,
      type: zone.type,
      role: zone.role,
      side: zone.side,
      top: zone.top,
      bottom: zone.bottom,
      midpoint: zone.midpoint,
      price: priceStr(zone.midpoint),
      range: `${priceStr(zone.bottom)} - ${priceStr(zone.top)}`,
      timeframe: zone.timeframe,
      timeframes: zone.timeframes || [zone.timeframe],
      source: zone.source,
      sources: zone.sourceLabels || [zone.source],
      score: Math.round(zone.score || 0),
      touches: zone.touches || 0,
      distancePct: Number.isFinite(zone.distancePct) ? Number((zone.distancePct * 100).toFixed(2)) : null,
      status: zone.status || 'valid',
      lifecycle: zone.metadata?.lifecycle || zone.lifecycle || null
    }) : null;
    const supportZones = (zoneMap.supports || []).map(formatZoneForUi);
    const resistanceZones = (zoneMap.resistances || []).map(formatZoneForUi);
    const liquidityAboveZones = (zoneMap.liquidityAbove || []).map(formatZoneForUi);
    const liquidityBelowZones = (zoneMap.liquidityBelow || []).map(formatZoneForUi);
    const supportLevels = (zoneMap.supports || []).map(zone => zone.midpoint);
    const resistanceLevels = (zoneMap.resistances || []).map(zone => zone.midpoint);
    // Pre-calculate guards for UI mapping
    const blockedByGuard = !!(newsBlock?.blocked || btcBlock?.blocked);
    const guardReason = newsBlock?.blocked ? newsBlock.reason : btcBlock?.blocked ? btcBlock.reason : null;
    const riskAdjustment = {
      executionModeOverride: null,
      positionSizeMultiplier: 1,
      reasons: []
    };
    const setScoutReduction = (reason, multiplier = 0.25) => {
      riskAdjustment.executionModeOverride = 'SCOUT';
      riskAdjustment.positionSizeMultiplier = Math.min(
        riskAdjustment.positionSizeMultiplier,
        Math.max(0.1, Math.min(0.5, multiplier))
      );
      if (!riskAdjustment.reasons.includes(reason)) riskAdjustment.reasons.push(reason);
    };
    const htfReducedScout = (aiResult.executionWarnings || []).includes('HTF_AGAINST_REDUCED_SCOUT_ONLY');
    if (htfReducedScout) {
      setScoutReduction('HTF_AGAINST_REDUCED_SCOUT_ONLY', 0.25);
    }
    const momentumExtendedScout = (aiResult.executionWarnings || []).includes('MOMENTUM_EXTENDED_REDUCED_SCOUT_ONLY');
    if (momentumExtendedScout) {
      setScoutReduction('MOMENTUM_EXTENDED_REDUCED_SCOUT_ONLY', 0.25);
    }
    
    const tp1LowRrScout = (aiResult.executionWarnings || []).includes('TP1_RR_LOW_USING_TP2_SCOUT');
    if (tp1LowRrScout) {
      setScoutReduction('TP1_RR_LOW_USING_TP2_SCOUT', 0.25);
    }

    if (options.fastMomentumLane === true) {
      setScoutReduction('FAST_MOMENTUM_LANE_SCOUT_ONLY', 0.25);
      aiResult.executionWarnings = [
        ...(aiResult.executionWarnings || []),
        'FAST_MOMENTUM_LANE_SCOUT_ONLY'
      ];
    }
    if (!blockedByGuard && !baseIsBTC && btcBiasSnapshot && (aiResult.signal === 'LONG' || aiResult.signal === 'SHORT')) {
      const btcMixedAgainstLong = aiResult.signal === 'LONG' &&
        (btcBiasSnapshot.trend4h === 'bearish' || btcBiasSnapshot.trend1h === 'bearish') &&
        !(btcBiasSnapshot.trend4h === 'bearish' && btcBiasSnapshot.trend1h === 'bearish');
      const btcMixedAgainstShort = aiResult.signal === 'SHORT' &&
        (btcBiasSnapshot.trend4h === 'bullish' || btcBiasSnapshot.trend1h === 'bullish') &&
        !(btcBiasSnapshot.trend4h === 'bullish' && btcBiasSnapshot.trend1h === 'bullish');
      if (btcMixedAgainstLong || btcMixedAgainstShort) {
        setScoutReduction('BTC_MIXED_AGAINST_REDUCE_SIZE', 0.25);
      }
    }
    let reducedToScoutOnly = riskAdjustment.executionModeOverride === 'SCOUT';
    const baseScore100 = Math.round((adjustedScore || 0) * 10);
    const preCalibrationScore100 = directionalDecision?.signal === 'LONG' || directionalDecision?.signal === 'SHORT'
      ? Math.max(0, Math.min(100, Math.round((baseScore100 * 0.55) + (directionalDecision.selectedScore * 0.45))))
      : Math.max(0, Math.min(100, baseScore100));
    let hasDirectionalIntent = aiResult.signal === 'LONG' || aiResult.signal === 'SHORT';
    const marketRegime = analyzeMarketRegime({
      asOfTime: cvdNow,
      symbol: baseSymbol,
      executionTimeframe: execTF,
      currentPrice,
      klines: execKlines,
      stage1: stage1_exec,
      stage2: stage2_exec,
      stage3,
      stage4,
      stage5,
      stage6,
      rsi: rsiMain,
      adxData,
      macdData,
      derivatives,
      realCvd,
      earlyMove,
      movementLifecycle,
      multiTimeframeComposite,
      antiRepaintLedger
    });
    stages.marketRegime = marketRegime;
    const canonicalMarketState = resolveCanonicalMarketState({
      marketRegime,
      movementLifecycle,
      preMoveIntelligence,
      reversalContext: stage6,
      earlyMove,
      structure: stage1_exec
    });
    stages.canonicalMarketState = canonicalMarketState;
    const formingReversalDirection = marketRegime?.action === 'WATCH_REVERSAL_FORMING'
      ? marketRegime.direction
      : null;
    const existingSignalOpposesFormingReversal = (
      (formingReversalDirection === 'LONG' && aiResult.signal === 'SHORT') ||
      (formingReversalDirection === 'SHORT' && aiResult.signal === 'LONG')
    );
    if (existingSignalOpposesFormingReversal) {
      aiResult.executionBlocked = true;
      aiResult.executionBlocker = 'REVERSAL_FORMING_WAIT_FIRST_REACTION';
      aiResult.executionWarnings = [
        ...new Set([...(aiResult.executionWarnings || []), 'REVERSAL_FORMING_WATCH'])
      ];
      aiResult.signal = 'NO_TRADE';
      aiResult.reason = 'REVERSAL_FORMING_WATCH';
      aiResult.entry = null;
      aiResult.plannedEntry = null;
      aiResult.stopLoss = null;
      aiResult.takeProfit1 = null;
      aiResult.takeProfit2 = null;
      aiResult.takeProfit3 = null;
      aiResult.entryZone = null;
      aiResult.stopZone = null;
      aiResult.targetZones = [];
      aiResult.hasStructuralTP = false;
      aiResult.hasStructuralTP1 = false;
      aiResult.hasHigherStructuralTarget = false;
      finalSignal = 'Aguardar';
      isActiveSignal = false;
      hasDirectionalIntent = false;
    }
    const tradeContext = classifyTradeContext({
      signal: aiResult.signal,
      reason: aiResult.reason,
      setupType: directionalDecision.setupType,
      marketRegime,
      stages: {
        stage1: stage1_exec,
        stage1_4h,
        stage1_1d,
        stage2: stage2_exec
      },
      smartMoneyData: {
        trend: stage1_exec.trend,
        phase: stage1_exec.phase,
        bosDetected: !!stage1_exec.bos,
        chochDetected: !!stage1_exec.choch,
        liquiditySweeps: stage2_exec.sweeps || []
      }
    });
    aiResult.tradeContext = tradeContext;
    if (
      isActiveSignal &&
      tradeContext.tradeType &&
      tradeContext.tradeType !== 'NO_TRADE' &&
      /REVERSAL|CONTINUATION|PULLBACK|BREAKOUT|BREAKDOWN/i.test(String(aiResult.reason || directionalDecision.primaryReason || ''))
    ) {
      aiResult.reason = tradeContext.tradeType;
    }
    const currentAtr = atrArray?.[atrArray.length - 1] || 0;
    let lateEntryResult = { blocked: false, reason: 'OK', slippagePct: 0 };
    if (hasDirectionalIntent && aiResult.entry && aiResult.stopLoss) {
      lateEntryResult = detectLateEntryBlocker(
        currentPrice,
        aiResult.entry,
        aiResult.stopLoss,
        currentAtr,
        aiResult.signal
      );
    }

    const entryTiming = hasDirectionalIntent
      ? classifyEntryTiming({
          signal: aiResult.signal,
          klines: triggerKlines,
          stages,
          currentPrice,
          plannedEntry: aiResult.plannedEntry || aiResult.entry,
          stopLoss: aiResult.stopLoss,
          atr: currentAtr,
          executionQuality,
          tradeContext,
          marketRegime,
          directionalDecision,
          options
        })
      : {
          version: 'entry-timing-v1',
          available: false,
          phase: 'NO_DIRECTION',
          action: 'WAIT',
          blockers: [],
          warnings: [],
          reasons: []
        };
    executionQuality = applyEntryTimingToExecutionQuality(executionQuality, entryTiming);
    aiResult.executionQuality = executionQuality;
    if (aiResult.tradeQuality) {
      const timingScoreForQuality = Number(executionQuality.timingScore || 0);
      const riskRewardScoreForQuality = Number(executionQuality.riskRewardScore || 0);
      const planScoreForQuality = Number(aiResult.tradeQuality.riskPlanQuality?.score || riskRewardScoreForQuality || 0);
      const qualityBlockers = [
        ...(aiResult.tradeQuality.blockers || []),
        ...(timingScoreForQuality < 45 ? ['POOR_TIMING'] : []),
        ...(riskRewardScoreForQuality < 45 ? ['POOR_RISK_REWARD'] : []),
        ...(planScoreForQuality < 50 ? ['POOR_RISK_PLAN'] : [])
      ];
      const hasQualityBlocker = qualityBlockers.length > 0;
      aiResult.tradeQuality = {
        ...aiResult.tradeQuality,
        timingScore: timingScoreForQuality,
        riskRewardScore: riskRewardScoreForQuality,
        blockers: [...new Set(qualityBlockers)],
        grade: hasQualityBlocker
          ? 'poor'
          : timingScoreForQuality >= 75 && riskRewardScoreForQuality >= 70 && planScoreForQuality >= 70
            ? 'executable_quality'
            : timingScoreForQuality >= 58 && riskRewardScoreForQuality >= 58 && planScoreForQuality >= 60
              ? 'watch_quality'
              : 'fragile',
        action: hasQualityBlocker ? 'WATCH' : timingScoreForQuality >= 75 ? 'EXECUTABLE_CANDIDATE' : 'WATCH_FOR_TRIGGER'
      };
    }
    scoreComponents.executionTiming = Number(executionQuality.timingScore || 0);
    scoreComponents.riskRewardQuality = Number(executionQuality.riskRewardScore || 0);
    scoreComponents.riskPlanQuality = Number(aiResult.tradeQuality?.riskPlanQuality?.score || 0);
    if (entryTiming.action === 'SCOUT_ALLOWED') {
      setScoutReduction('EARLY_CONTINUATION_SCOUT_ONLY', entryTiming.sizeMultiplierCap || 0.25);
      aiResult.executionWarnings = [
        ...(aiResult.executionWarnings || []),
        'EARLY_CONTINUATION_SCOUT_ONLY'
      ];
    } else if (entryTiming.action === 'SCOUT_ONLY') {
      setScoutReduction('ENTRY_SLIGHTLY_LATE_REDUCED_SIZE', entryTiming.sizeMultiplierCap || 0.25);
      aiResult.executionWarnings = [
        ...(aiResult.executionWarnings || []),
        'ENTRY_SLIGHTLY_LATE_REDUCED_SIZE'
      ];
    }
    reducedToScoutOnly = riskAdjustment.executionModeOverride === 'SCOUT';

    const preMoveExecutionBlockers = [];
    const preMovePhase = String(preMoveIntelligence?.phase || '').toUpperCase();
    if (preMovePhase === 'PRE_EXPLOSION') preMoveExecutionBlockers.push('PRE_EXPLOSION_WAIT_TRIGGER');
    if (preMovePhase === 'IGNITION' && entryTiming?.blocked) preMoveExecutionBlockers.push('IGNITION_LATE_RISK_WAIT_PULLBACK');
    if (preMovePhase === 'EXHAUSTION') preMoveExecutionBlockers.push('BLOCK_CHASE_EXHAUSTION');
    if (preMovePhase === 'REVERSAL_FORMING') preMoveExecutionBlockers.push('REVERSAL_FORMING_WAIT_CONFIRMATION');
    if (preMovePhase === 'DEAD_RANGE') preMoveExecutionBlockers.push('DEAD_RANGE_NO_EDGE');

    const regimeExecutionBlockers = hasDirectionalIntent
      ? (marketRegime?.executionPolicy?.hardBlockers || [])
      : [];
    const executionBlockers = [
      ...(aiResult.executionBlocked ? [aiResult.executionBlocker || 'EXECUTION_BLOCKED'] : []),
      ...(blockedByGuard ? [guardReason || 'RISK_GUARD_BLOCKED'] : []),
      ...(dataQualityGate?.executionAllowed === false ? (dataQualityGate.hardBlockers || ['DATA_QUALITY_BLOCKED']) : []),
      ...(lateEntryResult.blocked ? [lateEntryResult.reason] : []),
      ...(entryTiming.blocked ? (entryTiming.blockers || ['ENTRY_TOO_LATE_WAIT_PULLBACK']) : []),
      ...regimeExecutionBlockers,
      ...preMoveExecutionBlockers,
      ...((smcScoreObj?.hardBlockers || []).filter(Boolean)),
      ...(aiResult.tradeQuality?.grade === 'poor' ? ['TRADE_QUALITY_POOR'] : []),
    ];
    const setupReadiness = assessSetupReadiness({ setupType: directionalDecision.setupType, klines: execKlines,
      values: { atr: atrArray?.at(-1), adx: adxData?.value, rsi: rsiMain, macd: macdData?.histogram,
        ema21: maContext?.values?.ema21, ema50: maContext?.values?.ema50, ema200: maContext?.values?.ema200,
        bollinger: bbArrays?.middle?.at?.(-1) ?? indicators.calcBollingerBands(closesExec)?.middle } });
    inputDataQuality.setupReadiness = setupReadiness;
    inputDataQuality.timeframes[execTF].unavailableIndicators = [...new Set([
      ...inputDataQuality.timeframes[execTF].unavailableIndicators,
      ...Object.entries(setupReadiness.indicatorAvailability).filter(([, row]) => !row.available).map(([name]) => name)
    ])];
    if (hasDirectionalIntent && !setupReadiness.canEvaluateSetup) executionBlockers.push('SETUP_INDICATORS_NOT_READY');
    const tradePlan = buildTradePlanContract({ signal: aiResult.signal, plan: aiResult });
    executionBlockers.push(...tradePlan.blockers);
    const hasStructuralTarget = aiResult.hasStructuralTP === true;
    const hasOperationalTarget = tradePlan.targetExecutionApproved === true;
    const scoreCalibration = calibrateFinalScore({
      baseScore: preCalibrationScore100,
      technicalConfluence: scoreComponents.technicalConfluence,
      directionalEdge: scoreComponents.directionalEdge,
      signal: aiResult.signal,
      stages,
      executionQuality,
      antiRepaintLedger,
      aiResult,
      executionBlockers,
      hardBlockers: smcScoreObj?.hardBlockers || [],
      hasStructuralTarget: hasOperationalTarget,
      realCvd,
      derivatives,
      asOfTime: cvdNow
    });
    const score100 = scoreCalibration.finalConfidence;
    scoreComponents.flowConfirmation = scoreCalibration.components.flowConfirmation;
    scoreComponents.regimeSpecificEdge = scoreCalibration.components.regimeSpecificEdge;
    scoreComponents.riskPlanQuality = scoreCalibration.components.riskPlanQuality;
    scoreComponents.dataIntegrity = scoreCalibration.components.dataIntegrity;
    scoreComponents.smcLifecycleQuality = scoreCalibration.components.smcLifecycleQuality;
    scoreComponents.preCalibrationConfidence = preCalibrationScore100;
    scoreComponents.finalConfidence = score100;
    const noTradeReason = aiResult.signal === 'NO_TRADE'
      ? (aiResult.reason || directionalDecision.primaryReason || 'NO_TRADE')
      : null;
    // ✅ Score mínimo configurável pelo usuário no painel da Nexus (RiskGuard)
    const userMinScore = (() => {
      if (options.operationalMode === 'HUNTER_STANDARD') return 75;
      try { return parseInt(riskGuard.getConfig().MIN_SCORE_ENTRY) || 85; }
      catch { return 85; }
    })();

    // 🧬 DNA da Moeda: Calibração Dinâmica do Sarrafo Técnico
    const dnaProfile = options.skipDnaProfile === true
      ? null
      : typeof options.assetDnaProfileLoader === 'function'
        ? await options.assetDnaProfileLoader()
        : await getAssetDnaProfile(baseSymbol);
    const dnaThreshold = resolveAssetDnaThreshold({
      profile: dnaProfile,
      userMinScore
    });
    const requiredMinScore = dnaThreshold.requiredMinScore;
    const dnaAdjustedReason = dnaThreshold.reason;

    // Se o score 100 não atinge o sarrafo inflado pelo DNA, geramos um blocker.
    if (dnaAdjustedReason && score100 < requiredMinScore && score100 >= userMinScore) {
      executionBlockers.push('DNA_BARRIER_HIGH_RISK_ASSET_FILTER');
    }

    const executableCandidate = hasDirectionalIntent
      && score100 >= requiredMinScore
      && !blockedByGuard
      && !reducedToScoutOnly
      && executionBlockers.length === 0
      && tradePlan.planExecutionApproved;
    const manualTimingBlocked = hasTimingBlocker({
      executionBlockers,
      entryTiming,
      lateEntryResult,
      movementLifecycle,
      preMovePhase
    });
    const manualTimingMode = isManualTimingSource(options);
    const finalExecutionDecision = buildFinalExecutionDecision({
      dataQuality: dataQualityGate,
      canonicalMarketState,
      directionalDecision: { ...directionalDecision, signal: aiResult.signal },
      entryTiming,
      tradePlan,
      riskGuard: { blocked: blockedByGuard, reason: guardReason },
      executionBlockers,
      score: score100,
      requiredMinScore,
      reducedToScoutOnly: reducedToScoutOnly || (manualTimingMode && manualTimingBlocked)
    });
    const effectiveIsExecutable = executableCandidate
      && finalExecutionDecision.isExecutable
      && !(manualTimingMode && manualTimingBlocked);
    if (manualTimingMode && manualTimingBlocked) {
      isActiveSignal = false;
    }
    const entryThreshold = Math.max(60, requiredMinScore - 5);
    // AUDIT FIX: signalStage agora mostra GUARD_BLOCKED explicitamente
    // para que o usuário entenda que o score é técnico mas a execução está pausada
    const dataExecutionBlocked = dataQualityGate?.executionAllowed === false && hasDirectionalIntent;
    const signalStage = blockedByGuard && hasDirectionalIntent
      ? 'GUARD_BLOCKED'
      : dataExecutionBlocked
        ? 'BLOCKED'
      : manualTimingMode && hasDirectionalIntent && (manualTimingBlocked || entryTiming?.action === 'SCOUT_ONLY' || entryTiming?.action === 'SCOUT_ALLOWED')
        ? manualStageFromTiming({ hasDirectionalIntent, isExecutable: effectiveIsExecutable, timingBlocked: manualTimingBlocked, entryTiming, executionBlockers, movementLifecycle, preMovePhase })
      : effectiveIsExecutable
        ? manualTimingMode ? 'ENTRY_RELEASED' : 'EXECUTABLE'
        : hasDirectionalIntent && score100 >= entryThreshold
          ? 'ENTRY'
          : score100 >= 70
            ? 'SETUP'
            : score100 >= 60
              ? 'WATCHING'
              : 'NEUTRAL';
    const setupQuality = signalStage === 'GUARD_BLOCKED'
      ? `Score tecnico ${score100}/100 valido, mas execucao pausada: ${guardReason || 'guarda de risco ativo'}`
      : dataExecutionBlocked
        ? `Score tecnico ${score100}/100 em observacao, mas execucao pausada por dados insuficientes: ${(dataQualityGate.hardBlockers || []).join(', ')}`
      : reducedToScoutOnly
        ? `Entrada cheia reduzida para scout pequeno: ${riskAdjustment.reasons.join(', ')}`
      : signalStage === 'ENTRY'
        ? 'Entrada candidata'
        : signalStage === 'EXECUTABLE'
          ? 'Executavel pelo Nexus'
          : signalStage === 'SETUP'
            ? 'Setup em formacao'
            : signalStage === 'WATCHING'
              ? 'Pre-movimento em observacao'
              : 'Sem vantagem clara';
    const opportunityState = resolveOpportunityState({
      signalStage,
      hasDirectionalIntent,
      isExecutable: effectiveIsExecutable,
      blockedByGuard,
      dataQualityGate,
      entryTiming,
      marketRegime,
      riskAdjustment,
      tradeContext,
      executionBlockers
    });
    const decisionAction = getDecisionActionLabel({
      signalStage,
      opportunityState,
      isActiveSignal
    });

    const nearestAbove = [...resistanceLevels]
      .filter(level => Number(level) > currentPrice)
      .sort((a, b) => Number(a) - Number(b))[0];
    const nearestBelow = [...supportLevels]
      .filter(level => Number(level) < currentPrice)
      .sort((a, b) => Number(b) - Number(a))[0];
    const fallbackLongTrigger = Number(stage1_exec?.lastHigh || stage1_4h?.lastHigh || 0) > currentPrice
      ? Number(stage1_exec?.lastHigh || stage1_4h?.lastHigh)
      : currentPrice * 1.006;
    const fallbackShortTrigger = Number(stage1_exec?.lastLow || stage1_4h?.lastLow || 0) < currentPrice
      ? Number(stage1_exec?.lastLow || stage1_4h?.lastLow)
      : currentPrice * 0.994;
    const longTriggerPrice = Number(nearestAbove || fallbackLongTrigger);
    const shortTriggerPrice = Number(nearestBelow || fallbackShortTrigger);
    const longInvalidationPrice = Number(nearestBelow || stage1_exec?.protectedLow || stage1_exec?.lastLow || currentPrice * 0.99);
    const shortInvalidationPrice = Number(nearestAbove || stage1_exec?.protectedHigh || stage1_exec?.lastHigh || currentPrice * 1.01);
    const htfSummary = `4H ${stage1_4h.trend || 'neutral'} / 1D ${stage1_1d.trend || 'neutral'}`;
    const rawWaitReason = !hasDirectionalIntent
      ? (noTradeReason || setupQuality || 'Sem direcao liberada pelo motor.')
      : executionBlockers[0] || entryTiming.blockers?.[0] || setupQuality || 'Aguardando gatilho operacional.';
    const isSpotMarket = String(marketType || '').toLowerCase() === 'spot';
    const validationPlan = {
      version: 'validation-plan-v1',
      status: effectiveIsExecutable
        ? 'ENTRY_RELEASED'
        : hasDirectionalIntent
          ? 'ENTRY_PENDING'
          : 'WAITING_FOR_DIRECTION',
      decisionNow: effectiveIsExecutable
        ? 'Entrada liberada pelo funil tecnico.'
        : hasDirectionalIntent
          ? 'Ha direcao provavel, mas ainda falta confirmacao/qualidade para entrada.'
          : 'Nao entrar agora. O ativo ainda nao entregou vantagem tecnica suficiente.',
      waitReason: humanizeTechnicalReason(rawWaitReason),
      rawWaitReason,
      nextCheckTimeframe: triggerTF || execTF,
      currentContext: {
        price: currentPrice,
        executionTimeframe: execTF,
        triggerTimeframe: triggerTF,
        marketRegime: marketRegime?.dominantRegime || null,
        htfSummary,
        score: score100,
        stage: signalStage,
        opportunityState
      },
      longScenario: {
        label: 'Cenario LONG valido se',
        triggerPrice: longTriggerPrice,
        triggerText: `Fechamento acima de ${priceStr(longTriggerPrice)} com aceite e candle comprador.`,
        conditions: [
          `Romper/aceitar acima de ${priceStr(longTriggerPrice)} sem devolver no candle seguinte.`,
          'Volume comprador ou momentum precisa aumentar contra a media recente.',
          `Manter suporte/invalidation acima de ${priceStr(longInvalidationPrice)}.`,
          `Timeframes maiores nao podem entrar em conflito forte (${htfSummary}).`
        ],
        invalidationPrice: longInvalidationPrice,
        invalidationText: `Perda de ${priceStr(longInvalidationPrice)} cancela a tese LONG atual.`
      },
      shortScenario: {
        label: isSpotMarket ? 'Risco de queda / protecao se' : 'Cenario SHORT valido se',
        executionAllowed: !isSpotMarket,
        displayRole: isSpotMarket ? 'downside_risk' : 'short_setup',
        triggerPrice: shortTriggerPrice,
        triggerText: isSpotMarket
          ? `Para Spot, isso nao e ordem de short: queda ganha risco se fechar abaixo de ${priceStr(shortTriggerPrice)} com aceite vendedor.`
          : `Fechamento abaixo de ${priceStr(shortTriggerPrice)} com aceite e candle vendedor.`,
        conditions: [
          `Perder/aceitar abaixo de ${priceStr(shortTriggerPrice)} sem recuperar no candle seguinte.`,
          'Volume vendedor ou perda de momentum comprador precisa confirmar.',
          `Rejeitar pullback abaixo de ${priceStr(shortInvalidationPrice)}.`,
          `Timeframes maiores precisam permitir venda ou mostrar perda de forca (${htfSummary}).`
        ],
        invalidationPrice: shortInvalidationPrice,
        invalidationText: isSpotMarket
          ? `Recuperacao acima de ${priceStr(shortInvalidationPrice)} reduz o risco de queda no Spot.`
          : `Recuperacao acima de ${priceStr(shortInvalidationPrice)} cancela a tese SHORT atual.`
      },
      rangePlan: {
        label: 'Enquanto nao validar',
        text: `Se o preco ficar entre ${priceStr(shortTriggerPrice)} e ${priceStr(longTriggerPrice)}, a leitura continua em observacao/sem entrada limpa.`
      }
    };

    // Volume Momentum proxy. CVD real exige trades/aggressor side.
    let volumeMomentum = 0;
    if (closed5m && closed5m.length > 0) {
      volumeMomentum = indicators.calcVolumeMomentum(closed5m);
    }

    // 🎨 Gerar Replay Visual Premium do Setup
    let visualReplaySvg = null;
    if (hasDirectionalIntent) {
      visualReplaySvg = generateVisualReplaySvg({
        symbol: baseSymbol,
        timeframe: execTF.toUpperCase(),
        signal: aiResult.signal,
        entry: aiResult.entry,
        stopLoss: aiResult.stopLoss,
        takeProfit1: aiResult.takeProfit1,
        takeProfit2: aiResult.takeProfit2,
        takeProfit3: aiResult.takeProfit3,
        score: score100,
        scenario: aiResult.reason || directionalDecision.primaryReason || 'Confluência de liquidez e estruturas SMC detectada',
        klines: execKlines,
        orderBlocks: stage3.orderBlocks || []
      });
    }

    const executionBlockerDetails = normalizeExecutionBlockers(executionBlockers);
    const decisionTrace = buildDecisionTrace({
      auditTrace: options.auditTrace === true,
      dataState: dataQualityGate,
      canonicalMarketState,
      directionalDecision,
      setupDecision: { setupType: tradeContext.tradeType || directionalDecision.setupType, quality: setupQuality },
      timingDecision: entryTiming,
      tradePlanDecision: tradePlan,
      guardDecision: { blocked: blockedByGuard, reason: guardReason || null },
      finalDecision: finalExecutionDecision,
      scoreBeforeCaps: scoreCalibration.preCapScore,
      scoreAfterCaps: score100,
      appliedCaps: scoreCalibration.caps,
      warnings: [...new Set([...(aiResult.executionWarnings || []), ...(dataQualityGate?.warnings || [])])]
    });
    const publicStatus = finalExecutionDecision.status;
    const publicStatusCopy = {
      NO_OPPORTUNITY: ['Sem oportunidade', 'Nao existe vantagem tecnica suficiente agora.'],
      WATCHING: ['Observacao', 'O movimento esta sendo acompanhado, sem entrada liberada.'],
      SETUP_FORMING: ['Setup em formacao', 'Existe direcao provavel, mas o setup ainda nao esta completo.'],
      WAIT_TRIGGER: ['Aguardar gatilho', 'A tese precisa de confirmacao antes de qualquer entrada.'],
      SCOUT_ONLY: ['Apenas scout', 'O contexto permite somente exposicao reduzida e condicionada.'],
      WAIT_PULLBACK: ['Aguardar pullback', 'O preco esta atrasado ou esticado para entrada agora.'],
      ENTRY_RELEASED: ['Entrada liberada', 'Todos os contratos tecnicos e de risco foram aprovados.'],
      BLOCKED: ['Entrada bloqueada', 'Existe um bloqueio tecnico, de dados, plano ou risco.']
    }[publicStatus] || ['Observacao', 'Aguardar nova validacao do motor.'];

    const derivativeNumber = value => value != null && !(typeof value === 'string' && !value.trim()) && typeof value !== 'boolean' && typeof value !== 'object' && Number.isFinite(Number(value)) ? Number(value) : null;
    const openInterestValue = derivativeNumber(derivatives?.openInterest);
    const openInterestUsdValue = derivativeNumber(derivatives?.openInterestUsd);
    const oiChangePctValue = derivativeNumber(derivatives?.oiChangePct);
    const fundingRateValue = derivativeNumber(derivatives?.fundingRate);
    const orderFlowAvailable = derivatives?.orderFlow?.available === true;
    const cvdAvailable = realCvd != null;
    const derivativesAvailable = marketType === 'futures' && derivatives?.available !== false && (
      (Number.isFinite(openInterestValue) && openInterestValue > 0) ||
      derivatives?.fundingRate != null && Number.isFinite(fundingRateValue) ||
      orderFlowAvailable
    );

    const result = {
      symbol: baseSymbol,
      name: baseSymbol,
      scoreSemantics: getTechnicalScoreSemantics(),
      timestamp: asOfTime || Date.now(),
      analysisIdentity: { symbol: symbol.toUpperCase(), exchange: String(exchange).toLowerCase(), marketType },
      indicatorAvailability: setupReadiness.indicatorAvailability,
      setupReadiness,
      validUntil: asOfTime + 2 * CANDLE_TIMEFRAME_MS[execTF],
      price: displayPrice,
      visualReplaySvg,
      visualReplayDataUri: svgToDataUri(visualReplaySvg),
      analysisPrice: currentPrice,
      change24h: ticker.priceChangePercent ? parseFloat(ticker.priceChangePercent) : (ticker.change24h || 0),
      volume24h: ticker.quoteVolume != null ? parseFloat(ticker.quoteVolume) : null,
      marketType,
      exchangeSource: exchange,
      institutionalFlow: {
        long: stageInst,
        short: stageInstShort,
        adx: adxData,
        cvd: realCvd ? realCvd.delta : null,
        cvdProvenance: cvdSnapshot?.provenance || null,
        cvdUnavailableReason: realCvd ? null : cvdSnapshot?.state || 'UNAVAILABLE',
        cvdStatus: backtestMode
          ? realCvd ? 'historical_aggtrades_available' : 'disabled_in_backtest'
          : realCvd ? 'live_aggtrades_connected' : 'unavailable_without_aggtrades',
        realCvd: realCvd,
        flowLabel: 'Volume Momentum Proxy',
        volumeMomentum,
        orderFlow: derivatives?.orderFlow || { available: false, reason: 'Order flow real indisponivel para este ativo.' },
        orderBook: obAnalysis
      },
      derivativesSnapshot: {
        available: derivativesAvailable,
        openInterest: derivativesAvailable && Number.isFinite(openInterestValue) ? openInterestValue : null,
        openInterestUsd: derivativesAvailable && Number.isFinite(openInterestUsdValue) ? openInterestUsdValue : null,
        oiChangePct: derivativesAvailable && Number.isFinite(oiChangePctValue) ? oiChangePctValue : null,
        fundingRate: derivativesAvailable && Number.isFinite(fundingRateValue) ? fundingRateValue : null,
        source: derivativesAvailable ? (derivatives?.source || 'market_provider') : 'unavailable'
      },
      flowDataAvailability: {
        state: derivativesAvailable || orderFlowAvailable || cvdAvailable ? 'AVAILABLE' : 'UNAVAILABLE',
        derivativesAvailable,
        orderFlowAvailable,
        cvdAvailable
      },

      // Meta
      analysisMode: isMulti ? 'multi' : execTF,
      requestedTimeframe: selectedTimeframe,
      selectedTimeframe,
      executionTF: execTF,
      triggerTF,
      contextTF: execTF,
      timeframeConsensus: multiTimeframeComposite.consensus,
      multiTimeframeComposite,
      manualMultiTimeframe: multiTimeframeComposite,
      maContext,
      multiTimeframeMAContext,
      marketRegime,
      marketState: canonicalMarketState,
      earlyMove,
      movementLifecycle,
      preMoveIntelligence,
      marketSnapshot,
      antiRepaintLedger,
      dataQualityGate,
      signalStage,
      opportunityState,
      inputDataQuality,
      publicStatus,
      publicLabel: publicStatusCopy[0],
      publicExplanation: publicStatusCopy[1],
      nextRequiredTrigger: finalExecutionDecision.nextRequiredTrigger,
      invalidationCondition: validationPlan?.longScenario?.invalidationText || validationPlan?.shortScenario?.invalidationText || null,
      validationPlan,
      manualEntryVerdict: buildManualEntryVerdict({
        direction: aiResult.signal,
        hasDirectionalIntent,
        isExecutable: effectiveIsExecutable,
        status: manualStageFromTiming({ hasDirectionalIntent, isExecutable: effectiveIsExecutable, timingBlocked: manualTimingBlocked, entryTiming, executionBlockers, movementLifecycle, preMovePhase }),
        currentPrice,
        aiResult,
        entryTiming,
        lateEntryResult,
        executionBlockers,
        movementLifecycle,
        preMoveIntelligence,
        maContext,
        validationPlan
      }),
      setupQuality,
      scoreBucket: getScoreBucket(score100),
      isExecutable: effectiveIsExecutable,
      executionBlockers,
      executionBlockerDetails,
      primaryBlocker: finalExecutionDecision.primaryBlocker,
      secondaryBlockers: finalExecutionDecision.secondaryBlockers,
      executionWarnings: [...new Set([
        ...(aiResult.executionWarnings || []),
        ...(riskAdjustment.reasons || []),
        ...(dataQualityGate?.warnings || []),
        ...(lateEntryResult.isWarning ? [lateEntryResult.reason] : []),
        ...((executionQuality.warnings || []).filter(Boolean)),
        ...((entryTiming.warnings || []).filter(Boolean))
      ])],
      riskAdjustment,
      entryTiming,
      unifiedAnalysisVersion: 'alpha-unified-v4',
      decisionEngineVersion: directionalDecision.version,
      setupType: tradeContext.tradeType || directionalDecision.setupType,
      rawSetupType: directionalDecision.setupType,
      tradeContext,
      tradeContextLabel: tradeContext.label,
      directionalDecision,
      directionalScores: {
        long: directionalDecision.longScore,
        short: directionalDecision.shortScore,
        selected: directionalDecision.selectedScore,
        edgeDelta: directionalDecision.edgeDelta
      },
      noTradeReason,
      scoreBreakdown: smcScoreObj?.breakdown || [],
      scoreFamilies: smcScoreObj?.familyScores || {},
      scoreComponents,
      scoreCalibration,
      finalExecutionDecision,
      decisionTrace,
      executionQuality,
      tradePlan,
      hasOperationalTarget,
      targetPlanType: aiResult.targetPlanType || (hasStructuralTarget ? 'structural' : hasOperationalTarget ? 'qualified_non_structural' : 'unqualified'),
      directionBias: aiResult.directionBias,
      tradeQuality: aiResult.tradeQuality,

      // Core Signals
      signal: finalSignal,
      rawSignal: aiResult.signal,

      entryPrice: aiResult.entry || 0,
      signalReason: tradeContext.label || aiResult.reason || 'Confluência de indicadores e estrutura de mercado.',
      setup: {
        name: isActiveSignal ? tradeContext.label : 'Aguardando Setup',
        description: isActiveSignal ? `Setup detectado com R:R de ${aiResult.riskRewardRatio.toFixed(2)}.` : 'O mercado não apresenta uma estrutura de alta convicção no momento.'
      },
      decisionFilter: {
        action: decisionAction,
        reasons: isActiveSignal ? [
          ...(blockedByGuard ? [`Execucao bloqueada: ${guardReason || 'guarda de risco ativo'}`] : []),
          `Score de Confiança: ${score100}/100`,
          `Risco Recompensa: ${aiResult.riskRewardRatio.toFixed(1)}:1`,
          `Estrutura ${stage1_exec.trend.toUpperCase()} confirmada`,
          ...(cvdReason ? [cvdReason] : [])
        ] : [
          guardReason || aiResult.reason || 'Aguardando confirmacao tecnica',
          setupQuality
        ]
      },
      confidenceScore: score100,
      blockedByGuard: blockedByGuard,
      guardReason: guardReason,
      sessionInfo: {
        name: currentSession?.name || 'Sessão Desconhecida',
        emoji: currentSession?.emoji || '🌐',
        quality: currentSession?.quality || 'Média',
        scoreAdj: sessionAdj || 0,
      },
      riskLevel: smcScoreObj?.confidence === 'high' ? 'Baixo' : smcScoreObj?.confidence === 'medium' ? 'Médio' : 'Alto',
      potentialMove: isActiveSignal ? parseFloat((Math.abs((aiResult?.takeProfit1 || currentPrice) - currentPrice) / currentPrice * 100).toFixed(2)) : 0,
      change24h: parseFloat(ticker?.priceChangePercent || ticker?.change24h || 0),
      volume24h: parseFloat(ticker?.quoteVolume || ticker?.volume || 0),
      management: isActiveSignal ? aiResult?.management : null,

      multiTFConfluence: {
        score: mtfConfluence.score,
        reasons: mtfConfluence.reasons,
        composite: multiTimeframeComposite,
        htfBias: {
          trend4h: stage1_4h.trend,
          trend1d: stage1_1d.trend,
          aligned: stage1_4h.trend === stage1_exec.trend && stage1_1d.trend === stage1_exec.trend,
        }
      },

      detectedPatterns: stages.stage5?.patterns?.map(p => {
        const patternImageMap = {
          'Ascending Triangle': '/patterns/triangle.png',
          'Descending Triangle': '/patterns/triangle.png',
          'Symmetrical Triangle': '/patterns/triangle.png',
          'Bull Flag': '/patterns/flags.png',
          'Bear Flag': '/patterns/flags.png',
          'Double Top': '/patterns/double.png',
          'Double Bottom': '/patterns/double.png',
          'Breakout Up': '/patterns/breakout.png',
          'Breakout Down': '/patterns/breakout.png',
          'Head & Shoulders (OCO)': '/patterns/oco.png',
          'Inverse Head & Shoulders (OCOI)': '/patterns/ocoi.png',
          'Rising Wedge (Cunha Ascendente)': '/patterns/rising_wedge.png',
          'Falling Wedge (Cunha Descendente)': '/patterns/falling_wedge.png',
          'Rectangle Breakout Up': '/patterns/breakout.png',
          'Rectangle Breakout Down': '/patterns/breakout.png',
          'Bullish Rectangle': '/patterns/triangle.png',
          'Bearish Rectangle': '/patterns/triangle.png',
          'Rectangle Range': '/patterns/triangle.png',
          'Diamond Top': '/patterns/breakout.png',
          'Diamond Bottom': '/patterns/breakout.png',
          'Cup and Handle (Xicara e Alca)': '/patterns/double.png',
          'Rounded Bottom': '/patterns/double.png',
          'Rounded Top (Topo Arredondado)': '/patterns/double.png',
        };

        let svgChart = null;
        if (!backtestMode) {
          svgChart = renderPatternChart(execKlines, p, baseSymbol, execTF.toUpperCase());
        }

        return {
          name: p.name,
          type: p.type,
          direction: p.direction,
          confidence: p.confidence,
          confirmed: p.confirmed,
          tradable: p.tradable === true,
          visualOnly: p.visualOnly === true,
          lifecycle: p.lifecycle || null,
          description: p.description || '',
          details: p.details || {},
          imageUrl: patternImageMap[p.name] || null,
          chartSvg: svgToDataUri(svgChart),
          timeframe: execTF.toUpperCase(),
        };
      }) || [],

      detectedCandlesticks: (stages.stage5?.candlestickPatterns || []).map(p => {
        let svgChart = null;
        if (!backtestMode) {
          const patternWithFamily = { ...p, family: p.family || 'candlestick' };
          svgChart = renderPatternChart(execKlines, patternWithFamily, baseSymbol, execTF.toUpperCase());
        }
        return {
          name: p.name,
          family: p.family || 'candlestick',
          type: p.type,
          direction: p.direction,
          confidence: p.confidence,
          confirmed: p.confirmed,
          requiresConfirmation: p.requiresConfirmation === true,
          description: p.description || '',
          trigger: p.trigger || null,
          invalidation: p.invalidation || null,
          reasons: p.reasons || [],
          details: p.details || {},
          chartSvg: svgToDataUri(svgChart),
          timeframe: execTF.toUpperCase(),
        };
      }),

      marketScenario: {
        trend: stage1_exec.trend === 'bullish' ? 'Alta' : stage1_exec.trend === 'bearish' ? 'Baixa' : 'Lateral',
        situation: stage1_exec.choch ? 'Reversao estrutural (CHoCH)' : stage1_exec.bos ? 'Rompimento estrutural (BOS)' : stage1_exec.phase === 'pullback' ? 'Pullback estrutural protegido' : 'Consolidacao / sem rompimento',
        description: `Estrutura SMC (${execTF.toUpperCase()}): ${stage1_exec.trend}. 4H: ${stage1_4h.trend}. 1D: ${stage1_1d.trend}. TP2 do plano: ${priceStr(aiResult.takeProfit2 || 0)}; origem individual no contrato.`,
      },

      tradeStrategy: {
        targetMetadata: aiResult.targetMetadata || [],
        entry: aiResult.entry > 0 ? priceStr(aiResult.entry) : 'Aguardar confirmação',
        takeProfit: aiResult.takeProfit1 > 0 ? aiResult.takeProfit1 : 0,
        takeProfit2: aiResult.takeProfit2 > 0 ? aiResult.takeProfit2 : 0,
        takeProfit3: aiResult.takeProfit3 > 0 ? aiResult.takeProfit3 : 0,
        stopLoss: aiResult.stopLoss > 0 ? aiResult.stopLoss : 0,
        riskReward: aiResult.riskRewardRatio > 0 ? aiResult.riskRewardRatio.toFixed(2) : '—',
        riskLevel: smcScoreObj.confidence === 'high' ? 'Conservador' : 'Agressivo',
        takeProfitReason: aiResult.tpReason || 'TP1/TP2/TP3 ancorados em zonas operacionais e liquidez estrutural',
        tpSource: aiResult.tpSource,
        stopLossReason: aiResult.slReason || `Estrutura ${execTF} com buffer ATR adaptativo`,
        entryZone: aiResult.entryZone ? formatZoneForUi(aiResult.entryZone) : null,
        stopZone: aiResult.stopZone ? formatZoneForUi(aiResult.stopZone) : null,
        targetZones: (aiResult.targetZones || []).map(formatZoneForUi),
        plannedEntry: aiResult.plannedEntry || aiResult.entry || 0,
        hasStructuralTarget,
        hasStructuralTP1: aiResult.hasStructuralTP1 === true,
        hasOperationalTarget,
        targetPlanType: aiResult.targetPlanType || (hasStructuralTarget ? 'structural' : hasOperationalTarget ? 'qualified_non_structural' : 'unqualified'),
        hasHigherStructuralTarget: aiResult.hasHigherStructuralTarget === true,
        qualifiedMathematicalTP: aiResult.qualifiedMathematicalTP === true,
        qualifiedSetupAwareTP: aiResult.qualifiedSetupAwareTP === true,
        tradeQuality: aiResult.tradeQuality || null,
        directionBias: aiResult.directionBias || null,
        trailMarkers: aiResult.trailMarkers,
        lifecycle: aiResult.lifecycle || null,
      },

      indicators: [
        { name: `RSI (${execTF})`, value: Number.isFinite(rsiMain) ? rsiMain.toFixed(2) : 'N/D', signal: !Number.isFinite(rsiMain) ? 'Neutral' : rsiMain > 60 ? 'Long' : rsiMain < 40 ? 'Short' : 'Neutral', interpretation: Number.isFinite(rsiMain) ? (rsiMain > 70 ? 'Sobrecompra' : rsiMain < 30 ? 'Sobrevenda' : 'Normal') : 'Dados insuficientes' },
        { name: 'ADX Trend', value: Number.isFinite(adxData?.value) ? adxData.value.toFixed(2) : 'N/D', signal: 'Neutral', interpretation: adxData?.interpretation || 'Dados insuficientes' },
        { name: 'MACD Histograma', value: Number.isFinite(macdData?.histogram) ? macdData.histogram.toFixed(4) : 'N/D', signal: macdData?.histogram > 0 ? 'Long' : macdData?.histogram < 0 ? 'Short' : 'Neutral', interpretation: Number.isFinite(macdData?.histogram) ? (macdData.histogram > 0 ? 'Momentum positivo' : 'Momentum negativo') : 'Dados insuficientes' },
        { name: 'Vol. Strength', value: stage4.volumeStrength, signal: stage4.volumeStrength === 'STRONG' ? 'Long' : 'Neutral' },
        { name: 'OI Conf.', value: derivatives?.available !== false
          && [derivatives?.openInterest, derivatives?.openInterestUsd].some(value =>
            (typeof value === 'number' || typeof value === 'string' && value.trim() !== '')
            && Number.isFinite(Number(value)) && Number(value) >= 0)
          ? stage4.oiConfirmation : 'UNKNOWN', signal: 'Neutral',
          interpretation: 'OI isolado nao identifica direcao compradora ou vendedora.' },
        { name: 'Momentum Loss', value: `${Math.round(Math.max(stage6?.exhaustionLevel || 0, stage6?.absorptionLevel || 0) * 100)}%`, signal: 'Neutral', interpretation: stage6?.isWeakening ? 'Sinais de exaustão/absorção' : 'Momentum normal' },
      ],

      patterns: (stages.stage5?.patterns || []).map(p => ({
        name: p.name, type: p.type, direction: p.direction,
        confidence: p.confidence, confirmed: p.confirmed,
        tradable: p.tradable === true,
        visualOnly: p.visualOnly === true,
        lifecycle: p.lifecycle || null,
        description: p.description || (p.confirmed ? `${p.name} confirmado via fechamento.` : `${p.name} detectado. Aguardando confirmacao.`),
      })),

      candlestickPatterns: (stages.stage5?.candlestickPatterns || []).map(p => {
        let svgChart = null;
        if (!backtestMode) {
          const patternWithFamily = { ...p, family: p.family || 'candlestick' };
          svgChart = renderPatternChart(execKlines, patternWithFamily, baseSymbol, execTF.toUpperCase());
        }
        return {
          name: p.name,
          type: p.type,
          direction: p.direction,
          confidence: p.confidence,
          confirmed: p.confirmed,
          requiresConfirmation: p.requiresConfirmation === true,
          description: p.description || '',
          chartSvg: svgToDataUri(svgChart),
        };
      }),

      smartMoneyData: {
        trend: stage1_exec.trend,
        phase: stage1_exec.phase,
        regime: stage1_exec.regime,
        structure: stage1_exec.choch ? 'CHoCH' : stage1_exec.bos ? 'BOS' : stage1_exec.phase === 'pullback' ? 'PULLBACK' : 'RANGE',
        setupType: tradeContext.tradeType || directionalDecision.setupType,
        rawSetupType: directionalDecision.setupType,
        tradeContext,
        longScore: directionalDecision.longScore,
        shortScore: directionalDecision.shortScore,
        directionalEdge: directionalDecision.edgeDelta,
        noTradeReason,
        bosDetected: !!stage1_exec.bos,
        chochDetected: !!stage1_exec.choch,
        lastHigh: stage1_exec.lastHigh,
        lastLow: stage1_exec.lastLow,
        protectedHigh: stage1_exec.protectedHigh,
        protectedLow: stage1_exec.protectedLow,
        structureEvents: stage1_exec.events || [],
        orderBlocks: stage3.orderBlocks.map(ob => ({
          type: ob.type,
          top: ob.top,
          bottom: ob.bottom,
          midpoint: ob.midpoint,
          price: priceStr(ob.midpoint),
          range: `${priceStr(ob.bottom)} — ${priceStr(ob.top)}`,
          strength: ob.volume_score > 1.5 ? 'Forte' : 'Moderada',
          status: ob.status || ob.lifecycle?.status || 'active',
          lifecycle: ob.lifecycle || null,
        })),
        fvgs: stage3.fairValueGaps.map(fvg => ({
          type: fvg.type,
          gap: `${priceStr(fvg.bottom)} — ${priceStr(fvg.top)}`,
          status: fvg.status || fvg.lifecycle?.status || 'active',
          lifecycle: fvg.lifecycle || null,
        })),
        liquidityZones: stage2_exec.liquidityZones.map(liq => ({
          price: priceStr(liq.price), type: liq.type,
        })),
        liquiditySweeps: (stage2_exec.sweeps || []).map(sweep => ({
          type: sweep.type,
          price: sweep.price,
          sweptLevel: sweep.sweptLevel,
          age: sweep.age,
          lifecycle: sweep.lifecycle || null,
        })),
        zoneMap: {
          version: zoneMap.version,
          diagnostics: zoneMap.diagnostics,
          primarySupport: formatZoneForUi(zoneMap.primarySupport),
          primaryResistance: formatZoneForUi(zoneMap.primaryResistance),
          supports: supportZones,
          resistances: resistanceZones,
          liquidityAbove: liquidityAboveZones,
          liquidityBelow: liquidityBelowZones,
        },
        supportZones,
        resistanceZones,
        liquidityAbove: liquidityAboveZones,
        liquidityBelow: liquidityBelowZones,
        lifecycleSummary: stage3.lifecycleSummary || null,
        inactiveOrderBlocks: (stage3.allOrderBlocks || []).filter(ob => ob.tradable === false).map(ob => ({
          type: ob.type,
          top: ob.top,
          bottom: ob.bottom,
          midpoint: ob.midpoint,
          status: ob.status || ob.lifecycle?.status || 'unknown',
          lifecycle: ob.lifecycle || null,
        })),
        inactiveFvgs: (stage3.allFairValueGaps || []).filter(fvg => fvg.tradable === false).map(fvg => ({
          type: fvg.type,
          top: fvg.top,
          bottom: fvg.bottom,
          status: fvg.status || fvg.lifecycle?.status || 'unknown',
          lifecycle: fvg.lifecycle || null,
        })),
      },

      supports: supportLevels,
      resistances: resistanceLevels,
      traps: stage2_exec.stopHuntDetected ? [{ type: 'Stop Hunt', description: 'Liquidez capturada em zona de topos/fundos iguais.' }] : [],

      stepByStep: isActiveSignal ? [
        `1. Estrutura SMC no ${execTF}: ${stage1_exec.trend} (4H: ${stage1_4h.trend}, 1D: ${stage1_1d.trend})`,
        `2. Entrada validada por zona operacional em ${priceStr(aiResult.entry)}${aiResult.entryZone ? ` (${aiResult.entryZone.source}/${aiResult.entryZone.timeframe})` : ''}`,
        `3. Stop Loss adaptativo em ${priceStr(aiResult.stopLoss)} (buffer ATR ${execTF}) — ${aiResult.slAnchor || 'estrutural'}`,
        `4. TP1 (1H): ${priceStr(aiResult.takeProfit1)} → Mover SL para breakeven`,
        `5. TP2 (4H Liquidez Institucional): ${priceStr(aiResult.takeProfit2)}`,
        `6. TP3 (1D Extremo): ${priceStr(aiResult.takeProfit3)}`,
      ] : [
        `Aguardando sinal: ${aiResult.reason || 'Motor em análise'}`,
      ],

      fundamentals: null,
      detailedAnalysis: generateDetailedReasoning({
        symbol: baseSymbol, price: currentPrice,
        trend1d: stage1_1d.trend.toUpperCase(),
        trend4h: stage1_4h.trend.toUpperCase(),
        indicators: { rsi: rsiMain, macdHistogram: macdData?.histogram },
        trade: { entry: aiResult.entry, tp1: aiResult.takeProfit1, tp2: aiResult.takeProfit2, stopLoss: aiResult.stopLoss },
        structure: {
          supports: supportLevels,
          resistances: resistanceLevels,
          supportZones,
          resistanceZones,
        },
        scoreData: { score: rawScore },
        tradeContext: aiResult.tradeContext,
        smc: stage1_exec,
        instFlow: aiResult.signal === 'SHORT' ? stageInstShort : stageInst
      }),
      volumeProfile: indicators.calculateVolumeProfile(execKlines),
      vwap: vwapData ? { value: vwapData.vwap, upper1: vwapData.upperBand1, lower1: vwapData.lowerBand1, upper2: vwapData.upperBand2, lower2: vwapData.lowerBand2, anchorType: vwapData.anchorType, anchorStart: vwapData.anchorStart, windowStart: vwapData.windowStart, sessionComplete: vwapData.sessionComplete, completenessScope: vwapData.completenessScope, sampleCount: vwapData.sampleCount } : null,
      vwapAnalysis: {
        bias: vwapAnalysis.bias,
        scoreBonus: vwapAnalysis.scoreBonus,
        description: vwapAnalysis.description,
      },
      guards: {
        news: { blocked: newsBlock.blocked, reason: newsBlock.reason },
        btcRiskOff: { blocked: btcBlock.blocked, reason: btcBlock.reason },
      },
      lateEntryBlocker: {
        blocked: lateEntryResult.blocked,
        reason: lateEntryResult.reason,
        slippagePct: lateEntryResult.slippagePct
      },
      assetDna: dnaProfile ? {
        winrate: dnaProfile.winrate,
        totalTrades: dnaProfile.totalTrades,
        fakeoutRatio: dnaProfile.fakeoutRatio,
        averageWin: dnaProfile.averageWin,
        averageLoss: dnaProfile.averageLoss,
        reversalTrades: dnaProfile.reversalTrades || 0,
        reversalWins: dnaProfile.reversalWins || 0,
        reversalWinrate: dnaProfile.reversalWinrate || 0,
        continuationTrades: dnaProfile.continuationTrades || 0,
        continuationWins: dnaProfile.continuationWins || 0,
        continuationWinrate: dnaProfile.continuationWinrate || 0,
        requiredMinScoreAdjusted: requiredMinScore,
        dnaAdjustedReason
      } : null,
      aiAnalysis: null,
      reason: newsBlock?.blocked ? `⛔ News Guard: ${newsBlock.reason}` : btcBlock?.blocked ? `⛔ BTC Risk-Off: ${btcBlock.reason}` : (aiResult?.reason || 'Confluencia tecnica heuristica detectada.'),
      cockpit: generateCockpitData({
        symbol: baseSymbol,
        price: currentPrice,
        klines: execKlines,
        smc: stage1_exec,
        indicators: {
          rsi: rsiMain,
          macdHistogram: macdData?.histogram,
          macdHistogramPrev: macdArrays?.histogram?.[macdArrays.histogram.length - 2] || 0
        },
        instFlow: aiResult.signal === 'SHORT' ? stageInstShort : stageInst,
        scoreObj: smcScoreObj,
        htfBias: htfBias,
        aiResult: aiResult,
        stage3: stage3,
        stage2_exec: stage2_exec
      })
    };

    // Chamada assíncrona da IA protegida por try/catch
    if (!options.skipAI) {
      try {
        result.aiAnalysis = await aiProvider.generateAnalysis(baseSymbol, {
          ticker: data.ticker,
          trend: stage1_4h.trend,
          rsi: rsiMain,
          orderBlocks: stage3.orderBlocks,
          score: rawScore,
          signal: aiResult.signal
        });
      } catch (err) {
        logger.warn(`[ANALYSIS] Falha ao gerar análise IA para ${baseSymbol}: ${err.message}`);
        result.aiAnalysis = null;
      }
    }
    // ─── VALIDATION MAP INTEGRATION ────────────────────────────
    if (result.isExecutable === true && result.tradePlan?.planExecutionApproved === true && (result.rawSignal === 'LONG' || result.rawSignal === 'SHORT')) {
      const isLong = result.rawSignal === 'LONG';
      const entryPriceVal = Number(result.tradePlan.entry.price);
      const stopLossVal = Number(result.tradePlan.stop.price);
      const tp1Val = Number(result.tradePlan.targets[0]?.price || 0);
      const tp2Val = Number(result.tradePlan.targets[1]?.price || 0);
      const tp3Val = Number(result.tradePlan.targets[2]?.price || 0);
      
      const targetDiff = Math.abs(tp1Val - entryPriceVal);
      const stopDiff = Math.abs(entryPriceVal - stopLossVal);
      const rrVal = stopDiff > 0 ? targetDiff / stopDiff : 0;
      const rr2Val = stopDiff > 0 && tp2Val > 0 ? Math.abs(tp2Val - entryPriceVal) / stopDiff : 0;
      const rr3Val = stopDiff > 0 && tp3Val > 0 ? Math.abs(tp3Val - entryPriceVal) / stopDiff : 0;
      const approvedEntryZone = result.tradePlan.entry.zone || { min: entryPriceVal, max: entryPriceVal };

      result.validationMap = {
        status: 'EXECUTABLE',
        symbol: baseSymbol,
        timeframe: execTF,
        currentPrice: currentPrice,
        currentDecision: {
          action: result.rawSignal,
          title: `Entrada de ${result.signal} Executável`,
          message: `Sinal ativo com entrada recomendada em ${entryPriceVal}`,
          mainReason: result.reason || 'Confluencia tecnica; nao identifica participantes.',
          missingConfirmations: []
        },
        marketContext: {
          trend1D: stage1_1d?.trend || 'neutral',
          trend4H: stage1_4h?.trend || 'neutral',
          trend1H: stage1_exec?.trend || 'neutral',
          volatility: 'NORMAL',
          volumeState: 'NORMAL',
          structureQuality: 1.0,
          notes: [`Sinal executável disparado pelo motor em tempo real.`]
        },
        longScenario: isLong ? {
          direction: 'LONG',
          enabled: true,
          scenarioQuality: 'STRONG',
          title: 'LONG Ativo',
          retestZone: approvedEntryZone,
          suggestedEntryZone: approvedEntryZone,
          stopLoss: stopLossVal,
          targets: { tp1: tp1Val, tp2: tp2Val, tp3: tp3Val },
          riskReward: { tp1: rrVal, tp2: rr2Val, tp3: rr3Val }
        } : null,
        shortScenario: !isLong ? {
          direction: 'SHORT',
          enabled: true,
          scenarioQuality: 'STRONG',
          title: 'SHORT Ativo',
          retestZone: approvedEntryZone,
          suggestedEntryZone: approvedEntryZone,
          stopLoss: stopLossVal,
          targets: { tp1: tp1Val, tp2: tp2Val, tp3: tp3Val },
          riskReward: { tp1: rrVal, tp2: rr2Val, tp3: rr3Val }
        } : null
      };
    } else {
      try {
        const valMapParams = {
          symbol: baseSymbol,
          timeframe: execTF,
          candles: execKlines,
          currentPrice: currentPrice,
          signalStage: 'WAIT',
          marketData: {
            atr: atrArray?.[atrArray.length - 1] || 0,
            rsi: rsiMain,
            macd: macdData,
            emas: {
              ema50: maContext?.values?.ema50 ?? null,
              ema200: maContext?.values?.ema200 ?? null,
            },
            volumeData: buildValidationMapVolumeData(execKlines),
            trend: {
              d1: stage1_1d?.trend || 'neutral',
              h4: stage1_4h?.trend || 'neutral',
              h1: stage1_exec?.trend || 'neutral'
            },
            multiTimeframeComposite,
            swingStructure: stage1_exec || {},
            structure: stage1_exec || {},
            zoneMap,
            support: zoneMap.primarySupport || null,
            resistance: zoneMap.primaryResistance || null,
            volumeProfile: result.volumeProfile || null,
            antiRepaintLedger: result.antiRepaintLedger,
          }
        };
        const valMapResult = generateValidationMap(valMapParams);
        result.validationMap = valMapResult.validationMap;
        result.validationMapStatus = valMapResult.analysisStatus;
        result.validationMapMessage = valMapResult.message || valMapResult.validationMap?.currentDecision?.message;
      } catch (err) {
        logger.warn(`[ANALYSIS] Falha ao gerar validationMap para ${baseSymbol}: ${err.message}`);
        result.validationMap = null;
        result.validationMapStatus = 'NO_TRADE';
        result.validationMapMessage = 'Mapa de validacao indisponivel; entrada nao validada.';
      }
    }

    if (shouldRunNexusAgentsShadow(options)) {
      try {
        const nexusAgentsInput = buildNexusAgentsShadowInput({
          baseSymbol,
          marketType,
          execTF,
          execKlines,
          closed5m,
          closed15m,
          closed1h,
          closed4h,
          closed1d,
          supportLevels,
          resistanceLevels,
          supportZones,
          resistanceZones,
          stage1_exec,
          stage1_4h,
          stage1_1d,
          marketRegime,
          currentPrice,
          atr: atrArray?.[atrArray.length - 1] || 0,
          rsiMain,
          macdData,
          adxData,
          derivatives,
          aiResult,
          result,
          maContext,
          multiTimeframeMAContext
        });
        const nexusAgentsRun = runNexusAgents(nexusAgentsInput);
        result.nexusAgentsShadow = {
          mode: 'shadow',
          version: 'nexus-agents-shadow-v1',
          operational: false,
          final: nexusAgentsRun.final,
          outputs: nexusAgentsRun.outputs,
          explanation: nexusAgentsRun.explanation,
          snapshot: nexusAgentsRun.snapshot,
          legacyComparison: {
            legacyStatus: result.signalStage,
            legacyDirection: result.rawSignal === 'LONG' || result.rawSignal === 'SHORT' ? result.rawSignal : 'NEUTRAL',
            legacyConfidence: result.confidenceScore,
            legacyExecutable: result.isExecutable === true,
            agentsStatus: nexusAgentsRun.final.finalStatus,
            agentsDirection: nexusAgentsRun.final.finalDirection,
            agentsConfidence: nexusAgentsRun.final.finalConfidence,
            agentsExecutable: nexusAgentsRun.final.executionCandidate === true,
            agreement: (
              (result.rawSignal === nexusAgentsRun.final.finalDirection) ||
              (!['LONG', 'SHORT'].includes(result.rawSignal) && nexusAgentsRun.final.finalDirection === 'NEUTRAL')
            )
          }
        };
      } catch (err) {
        logger.warn(`[NEXUS_AGENTS_SHADOW] Falha ao rodar agentes para ${baseSymbol}: ${err.message}`);
        result.nexusAgentsShadow = {
          mode: 'shadow',
          version: 'nexus-agents-shadow-v1',
          operational: false,
          error: err.message
        };
      }
    }

    const completedAt = backtestMode ? decisionTime : Date.now();
    inputDataQuality.analysisStartedAt = decisionTime;
    inputDataQuality.decisionAt = completedAt;
    for (const [tf, row] of Object.entries(inputDataQuality.timeframes)) {
      row.absoluteAgeMs = row.lastClosedAt == null ? null : completedAt - row.lastClosedAt;
      row.sourceAgeMs = row.receivedAt == null ? null : completedAt - row.receivedAt;
      row.absoluteFresh = row.absoluteAgeMs !== null && row.absoluteAgeMs >= 0 && row.absoluteAgeMs <= CANDLE_TIMEFRAME_MS[tf] + 60000;
    }
    const lateDataBlockers = recheckInputFreshness(result, completedAt);
    if (lateDataBlockers.length) {
      inputDataQuality.hardBlockers = [...new Set([...inputDataQuality.hardBlockers, ...lateDataBlockers])];
      inputDataQuality.executionAllowed = false;
      inputDataQuality.status = 'BLOCKED';
      result.executionBlockers = [...new Set([...(result.executionBlockers || []), ...lateDataBlockers])];
      result.dataQualityGate.executionAllowed = false;
      result.dataQualityGate.hardBlockers = [...new Set([...(result.dataQualityGate.hardBlockers || []), ...lateDataBlockers])];
      result.finalExecutionDecision = buildFinalExecutionDecision({ dataQuality: result.dataQualityGate,
        directionalDecision: { signal: result.rawSignal }, tradePlan: result.tradePlan, executionBlockers: result.executionBlockers });
      result.isExecutable = false;
      result.scoutReady = false;
      if (result.scoutPlan) result.scoutPlan = { ...result.scoutPlan, ready: false };
      result.publicStatus = 'BLOCKED';
      result.publicLabel = 'Entrada bloqueada';
      result.publicExplanation = 'Os dados de mercado precisam ser atualizados antes de uma nova entrada.';
    }
    if (options.movementStageObserver === true || process.env.ANDROS_MOVEMENT_STAGE_OBSERVER_ENABLED === 'true') {
      result.movementStageObservation = buildMovementStageObservation({ enabled: true,
        lifecycle: result.movementLifecycle, timing: result.entryTiming, dataQuality: inputDataQuality, dataQualityGate: result.dataQualityGate,
        collection: data.scannerDataQuality?.timings });
      if (result.movementStageObservation?.stage !== 'INSUFFICIENT_DATA') {
        const frames = Object.fromEntries(inputDataQuality.requiredTimeframes.map(tf => [tf, inputClosed[tf]]));
        result.movementStageObservation.identity = { ...result.analysisIdentity };
        result.movementStageObservation.pivotReference = buildConfirmedPivotReference({ candles: execKlines, timeframe: execTF,
          direction: result.movementStageObservation.trendDirection, asOf: inputDataQuality.decisionAt, atr: indicators.calcATR(execKlines) });
        result.movementStageObservation.snapshotHash = createHash('sha256').update(JSON.stringify({
          identity: result.analysisIdentity, frames
        })).digest('hex');
      }
    }
    if (!backtestMode) signalInputDiagnostics.record(inputDataQuality, { blockers: result.executionBlockers || [],
      sink: row => logger.info(`[SIGNAL_INPUT] ${JSON.stringify(row)}`) });
    if (process.env.ANDROS_RADAR_PROGRESSIVE_CAPTURE_ENABLED === 'true') {
      result.radarAtrOriginal = captureOfficialAtr({ quality: inputDataQuality, atr: atrArray?.at(-1), timeframe: execTF,
        candles: execKlines, calculation: indicators.calcATR });
    }
    registerRadarObservationCandles(result, execKlines);
    return result;
  } catch (error) {
    logger.error(`❌ [ANALYSIS ERROR] Falha crítica ao analisar ${symbol}: ${error.message}`);

    // Se for análise manual, queremos que o erro chegue ao controlador para informar o usuário corretamente
    if (options.source === 'manual') {
      throw error;
    }

    return {
      symbol: symbol || 'UNKNOWN',
      signal: 'Aguardar',
      rawSignal: 'NO_TRADE',
      noTradeReason: 'ANALYSIS_ERROR',
      confidenceScore: 0,
      price: 0,
      change24h: 0,
      tradeStrategy: { entry: 'Erro na análise', takeProfit: '0', stopLoss: '0', riskReward: '0' },
      indicators: [],
      decisionFilter: { action: 'Erro', reasons: [error.message] },
      signalReason: `Falha técnica: ${error.message}. Nossa equipe foi notificada.`
    };
  }
}

/**
 * Stage 1 Quick Scan — lightweight filter for scanner (simétrico LONG e SHORT)
 */
export function stageOneQuickScan(asset, klines, options = {}) {
  if (!klines || klines.length < 20) return { pass: false, reason: 'Dados insuficientes' };
  const mode = options.mode || 'safe';
  const closedKlines = klines.length > 1 ? klines.slice(0, -1) : klines;
  const structure = smartMoney.detectStructure(closedKlines, '1h');
  const lastCandle = closedKlines[closedKlines.length - 1];
  const avgRange = closedKlines.slice(-10).reduce((sum, k) => sum + (k.high - k.low), 0) / 10;
  const adxData = indicators.calcADX(closedKlines);
  const adxValue = Number(adxData?.value ?? adxData?.adx ?? 0);
  const last20Volumes = closedKlines.slice(-20).map(k => Number(k.volume || 0)).filter(Number.isFinite);
  const last6Volumes = closedKlines.slice(-6).map(k => Number(k.volume || 0)).filter(Number.isFinite);
  const avgVol20 = last20Volumes.length ? last20Volumes.reduce((sum, value) => sum + value, 0) / last20Volumes.length : 0;
  const avgVol6 = last6Volumes.length ? last6Volumes.reduce((sum, value) => sum + value, 0) / last6Volumes.length : 0;
  const trendStillExpanding = adxValue >= 25 && avgVol20 > 0 && avgVol6 >= avgVol20 * 1.05;

  if (mode === 'safe' && structure.trend === 'ranging' && avgRange < lastCandle.close * 0.005) {
    return { pass: false, reason: 'Mercado lateral com volatilidade perigosa (Chop severo)' };
  }

  if (avgRange < lastCandle.close * 0.0025) return { pass: false, reason: 'Baixa amplitude relativa dos candles' };

  const low20 = Math.min(...closedKlines.slice(-20).map(k => k.low));
  const high20 = Math.max(...closedKlines.slice(-20).map(k => k.high));
  const maxExpansion = (high20 - low20) / low20 * 100;
  if (structure.trend === 'bullish' && maxExpansion > 10.0 && !trendStillExpanding) {
    return { pass: false, reason: 'Movimento de alta exaurido (Anti-FOMO Long)' };
  }

  if (structure.trend === 'bearish' && maxExpansion > 10.0 && !trendStillExpanding) {
    return { pass: false, reason: 'Queda excessiva já precificada (Anti-FOMO Short — risco de Short Squeeze)' };
  }

  return { pass: true, reason: 'Estrutura de mercado válida' };
}
