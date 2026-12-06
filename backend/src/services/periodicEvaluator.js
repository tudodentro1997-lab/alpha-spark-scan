import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import logger from '../utils/logger.js';
import { exchange } from './exchange.js';
import {
  getJournalRecords,
  mergeJournalRecords,
  normalizeJournalAssetClass,
  normalizeJournalSymbol
} from './signalJournal.js';
import { classifyFrozenPlanResult, classifyTradeType, evaluateFrozenPlan, mapRouteToGroup, num } from './sharedEvaluator.js';
import { persistStopLossAudit } from './stopLossAuditService.js';
import { calcClosedMetrics } from './outcomeMetrics.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const REPORTS_DIR = path.join(DATA_DIR, 'reports');
const TRADE_TYPE_LABELS = {
  pullback: 'Pullback',
  continuation: 'Continuacao de tendencia',
  reversal: 'Reversao',
  breakout: 'Rompimento',
  squeeze: 'Compressao',
  range: 'Lateralizacao',
  unclassified: 'Sem classificacao'
};
const ROUTE_LABELS = {
  trend: 'Continuacao de tendencia',
  breakout: 'Rompimento',
  reversal: 'Reversao',
  squeeze: 'Compressao',
  others: 'Sem classificacao'
};
const STAGE_LABELS = {
  WATCHING: 'Em observacao',
  SETUP: 'Tese formada',
  ENTRY: 'Ponto de entrada',
  EXECUTABLE: 'Pronto para entrada',
  BLOCKED: 'Bloqueado',
  NEUTRAL: 'Sem direcao',
  others: 'Sem etapa definida'
};
const SCORE_LABELS = {
  '0-65': 'Score ate 65',
  '65-75': 'Score 65 a 75',
  '75-85': 'Score 75 a 85',
  '85-95': 'Score 85 a 95',
  '95+': 'Score acima de 95',
  others: 'Sem faixa definida'
};
const SOURCE_GROUP_LABELS = {
  radar: 'Radar Nexus',
  manual: 'Analise manual',
  scan: 'Varredura automatica',
  fast_discovery: 'Descoberta rapida',
  public_spot: 'Spot publico',
  scheduler: 'Scheduler operacional',
  realtime: 'Tempo real/WebSocket',
  execution: 'Execucao Nexus',
  other: 'Outros'
};
const EVALUATION_TIMEFRAME_MS = 15 * 60 * 1000;
const MIN_VALIDATION_SAMPLE = 100;
const MIN_VALIDATED_SAMPLE = 300;

export function resolveValidationStatus({
  resolved = 0,
  outOfSampleValidated = false,
  stableAcrossPeriods = false,
  integrityInvalidated = false
} = {}) {
  if (integrityInvalidated) return 'INVALIDATED';
  const closed = Number(resolved) || 0;
  if (closed < MIN_VALIDATION_SAMPLE) return 'INSUFFICIENT_SAMPLE';
  if (closed < MIN_VALIDATED_SAMPLE) return 'EXPERIMENTAL';
  return outOfSampleValidated && stableAcrossPeriods ? 'VALIDATED' : 'EXPERIMENTAL';
}

function formatWinRate(stats = {}) {
  return typeof stats.winRate === 'number' && Number.isFinite(stats.winRate) ? `${stats.winRate.toFixed(2)}%` : 'N/A';
}

function formatPnlR(value) {
  return typeof value === 'number' && Number.isFinite(value) ? `${value}R` : 'N/A';
}

export function getCandleCloseTime(candle = {}, timeframeMs = EVALUATION_TIMEFRAME_MS) {
  const explicitCloseTime = Number(candle.closeTime);
  if (Number.isFinite(explicitCloseTime) && explicitCloseTime > 0) return explicitCloseTime;
  const openTime = Number(candle.openTime ?? candle.time);
  return Number.isFinite(openTime) && openTime >= 0 ? openTime + timeframeMs : null;
}

export function filterClosedFutureCandles(candles = [], {
  signalTimestamp,
  evaluationTimestamp = Date.now(),
  timeframeMs = EVALUATION_TIMEFRAME_MS
} = {}) {
  const signalTime = Number(signalTimestamp);
  const evaluatedAt = Number(evaluationTimestamp);
  if (!Number.isFinite(signalTime) || !Number.isFinite(evaluatedAt)) return [];

  return (Array.isArray(candles) ? candles : []).filter(candle => {
    const openTime = Number(candle?.openTime ?? candle?.time);
    const closeTime = getCandleCloseTime(candle, timeframeMs);
    return Number.isFinite(openTime) &&
      Number.isFinite(closeTime) &&
      openTime >= signalTime &&
      closeTime > signalTime &&
      closeTime <= evaluatedAt;
  });
}

export function getDirectionEvaluation(signal = {}) {
  const valid = value => ['LONG', 'SHORT'].includes(value) ? value : null;
  const evidence = signal.directionEvidence;
  const directions = [signal.direction, signal.frozenPlan?.direction, evidence?.analytical, evidence?.operationalPlan]
    .map(valid).filter(Boolean);
  if (evidence?.consistency === 'CONFLICT' || new Set(directions).size > 1) {
    return { status: 'INDETERMINATE', reason: 'DIRECTION_CONFLICT' };
  }
  if (evidence && (evidence.consistency !== 'CONSISTENT' || !valid(evidence.analytical) || !valid(evidence.operationalPlan) ||
      !valid(signal.direction) || !valid(signal.frozenPlan?.direction))) {
    return { status: 'INDETERMINATE', reason: 'DIRECTION_NOT_VERIFIED' };
  }
  return { status: evidence ? 'CONSISTENT' : 'LEGACY_UNVERIFIED', reason: null };
}

export function isOperationalSignalOutcomeEligible(signal = {}) {
  if (getDirectionEvaluation(signal).status === 'INDETERMINATE') return false;
  const upper = (value) => String(value || '').toUpperCase();
  const decisionStatus = upper(signal.decisionStatus);
  const executionOutcome = upper(signal.executionOutcome);
  const stage = upper(signal.opportunityStage || signal.stage || signal.signalStage);
  const watcherState = upper(signal.watcherState || signal.executionPlan?.state);

  if (executionOutcome === 'EXECUTED' || decisionStatus === 'EXECUTED') return true;
  if (decisionStatus === 'EXECUTABLE') return true;
  if (executionOutcome === 'SPOT_READY_NOT_EXECUTED') return true;

  const executableStages = new Set([
    'READY_TO_EXECUTE',
    'FULL_EXECUTABLE',
    'FULL_READY',
    'ENTRY_READY',
    'EXECUTABLE',
    'ENTRY',
    'SCOUT_READY'
  ]);

  if (decisionStatus === 'PUBLISHED' && (executableStages.has(stage) || executableStages.has(watcherState))) {
    return true;
  }

  return false;
}

export function getCandlesClosedInsideWindow(candles = [], {
  signalTimestamp,
  windowMs,
  timeframeMs = EVALUATION_TIMEFRAME_MS
} = {}) {
  const windowEnd = Number(signalTimestamp) + Number(windowMs);
  if (!Number.isFinite(windowEnd)) return [];
  return candles.filter(candle => getCandleCloseTime(candle, timeframeMs) <= windowEnd);
}

function ensureReportsDir() {
  if (!fs.existsSync(REPORTS_DIR)) {
    fs.mkdirSync(REPORTS_DIR, { recursive: true });
  }
}

/**
 * Helper to classify score into bucket
 */
function getScoreBucket(score = 0) {
  const s = Number(score) || 0;
  if (s >= 95) return '95+';
  if (s >= 85) return '85-95';
  if (s >= 75) return '75-85';
  if (s >= 65) return '65-75';
  return '0-65';
}

function signalTimestamp(signal = {}) {
  const raw = Number(signal.timestamp ?? signal.createdAtMs ?? signal.timestampMs ?? 0);
  if (Number.isFinite(raw) && raw > 0) return raw;
  const parsed = Date.parse(signal.createdAt || signal.generatedAt || signal.time || '');
  return Number.isFinite(parsed) ? parsed : 0;
}

function verdictFromPnL(totalPnLR = 0) {
  if (totalPnLR === null) return 'INDETERMINADO';
  const pnl = Number(totalPnLR) || 0;
  if (pnl > 0.0001) return 'LUCRO';
  if (pnl < -0.0001) return 'PREJUIZO';
  return 'NEUTRO';
}

function classifySourceGroup(signal = {}) {
  const source = String(signal.source || '').toLowerCase();
  const status = String(signal.decisionStatus || '').toLowerCase();
  if (source.startsWith('radar_')) return 'radar';
  if (source.startsWith('manual_')) return 'manual';
  if (source.includes('public_spot')) return 'public_spot';
  if (source.includes('fast_discovery')) return 'fast_discovery';
  if (source.includes('scheduler')) return 'scheduler';
  if (source.includes('websocket') || source.includes('realtime')) return 'realtime';
  if (source.includes('executed') || status === 'executed') return 'execution';
  if (source.includes('scan') || source.includes('scanner')) return 'scan';
  return 'other';
}

/**
 * Process a single pending signal and update its evaluation windows and outcome
 */
export async function evaluateSignal(signal) {
  const directionEvaluation = getDirectionEvaluation(signal);
  if (directionEvaluation.status === 'INDETERMINATE') return { ...signal, directionEvaluation };
  const symbol = signal.symbol;
  const marketType = signal.marketType || 'futures';
  const exchangeName = signal.exchangeSource || 'binance';
  const T = Number(signal.timestamp);
  const evaluationTimestamp = Date.now();

  const normalizedSymbol = exchange.normalizeSymbol(symbol, marketType);

  // Fetch 15m candles starting from the signal's timestamp
  // We request up to 350 candles to cover 72 hours (72 * 4 = 288 candles) plus some buffer
  const limit = 350;
  const candles = await exchange.fetchOHLCV(normalizedSymbol, '15m', limit, exchangeName, marketType, T);

  if (!Array.isArray(candles) || candles.length === 0) {
    logger.warn(`[PERIODIC EVALUATOR] Nao foi possivel buscar candles para ${symbol} (${marketType}) de T=${new Date(T).toISOString()}`);
    return signal;
  }

  // A candle only becomes evidence after its close. CCXT does not provide closeTime,
  // so the evaluator derives it from the fixed 15m interval.
  const futureCandles = filterClosedFutureCandles(candles, {
    signalTimestamp: T,
    evaluationTimestamp
  });

  if (futureCandles.length === 0) {
    return signal; // No new candles yet
  }
  const firstExpectedOpen = Math.ceil(T / EVALUATION_TIMEFRAME_MS) * EVALUATION_TIMEFRAME_MS;
  const contiguous = futureCandles.every((candle, index) =>
    Number(candle.openTime ?? candle.time) === firstExpectedOpen + index * EVALUATION_TIMEFRAME_MS);
  if (!contiguous) return { ...signal, opportunityAudit: { ...signal.opportunityAudit,
    measurementKind: 'PRICE_PATH_OBSERVATION', dataQuality: 'INCOMPLETE_OR_UNORDERED_CANDLES', lastAuditAt: evaluationTimestamp } };

  const direction = signal.direction;
  const entry = Number(signal.entry || 0);
  const stopLoss = Number(signal.stopLoss || 0);
  const takeProfits = [signal.takeProfit1, signal.takeProfit2, signal.takeProfit3];
  while (takeProfits.length && takeProfits[takeProfits.length - 1] == null) takeProfits.pop();

  // Measure windows: 1h, 4h, 24h, 72h
  const windows = [1, 4, 24, 72];
  const windowEvaluations = {};

  for (const H of windows) {
    const windowMs = H * 60 * 60 * 1000;
    const windowCandles = getCandlesClosedInsideWindow(futureCandles, {
      signalTimestamp: T,
      windowMs
    });

    const outcome = evaluateFrozenPlan({
      side: direction,
      entry,
      stopLoss,
      takeProfits,
      futureCandles: windowCandles,
      maxCandles: windowCandles.length
    });
    const outcomeClass = classifyFrozenPlanResult(outcome.result);

    windowEvaluations[`${H}h`] = {
      result: outcome.result,
      resultClass: outcomeClass.result,
      isWin: outcomeClass.isWin,
      isLoss: outcomeClass.isLoss,
      partialWin: outcomeClass.partialWin,
      tp1ThenSl: outcomeClass.tp1ThenSl,
      hasTp1: outcomeClass.hasTp1,
      sameCandleLoss: outcomeClass.sameCandleLoss,
      targetHit: outcome.targetHit,
      targetLevel: outcome.targetLevel,
      stopHit: outcome.stopHit,
      candlesToResult: outcome.candlesToResult,
      measurementVersion: outcome.measurementVersion,
      measurementKind: outcome.measurementKind,
      entryFillPolicy: outcome.entryFillPolicy,
      entryFilled: outcome.entryFilled,
      entryFillTimestamp: outcome.entryFillTimestamp,
      mature: evaluationTimestamp >= T + windowMs,
      pathReturnR: outcome.pathReturnR,
      pnlR: null,
      realizedPnlR: null,
      potentialPnlR: Number(num(outcome.potentialPnlR ?? outcome.maxFavorableR).toFixed(4)),
      maxFavorableR: Number(num(outcome.maxFavorableR).toFixed(4)),
      maxAdverseR: Number(num(outcome.maxAdverseR).toFixed(4)),
      invalidReason: outcome.invalidReason
    };
  }

  const eval72h = windowEvaluations['72h'];
  const eval72hClass = classifyFrozenPlanResult(eval72h.result);
  const updatedAudit = { ...(signal.opportunityAudit || {}) };
  updatedAudit.mfeR = eval72h.maxFavorableR;
  updatedAudit.maeR = -Math.abs(eval72h.maxAdverseR); // Keep negative as convention
  updatedAudit.lastAuditAt = Date.now();
  updatedAudit.lastAuditPrice = futureCandles[futureCandles.length - 1].close;
  updatedAudit.tp1Hit = eval72hClass.hasTp1;
  updatedAudit.tp1ThenSl = eval72hClass.tp1ThenSl;
  updatedAudit.partialWin = eval72hClass.partialWin;
  updatedAudit.finalOutcome = eval72h.result;
  updatedAudit.realizedPnlR = eval72h.realizedPnlR;
  updatedAudit.potentialPnlR = eval72h.potentialPnlR;

  // Opportunity checks
  const isWatchingOrBlocked = ['WATCHING', 'GUARD_BLOCKED', 'BLOCKED'].includes(signal.stage || signal.signalStage) ||
    ['REJECTED', 'EXECUTION_BLOCKED'].includes(signal.decisionStatus);

  if (isWatchingOrBlocked) {
    if (eval72h.maxFavorableR >= 1.0) {
      updatedAudit.missedOpportunity = true;
      signal.missedOpportunity = true;
    }
    if (eval72h.maxAdverseR >= 1.0) {
      updatedAudit.correctlyAvoided = true;
    }
  }

  const isTerminal = eval72h.stopHit || /^WIN_TP\d$/.test(eval72h.result) ||
    ['INVALID_PROTECTION', 'INVALIDATED_BEFORE_FILL', 'ENTRY_AMBIGUOUS_SAME_CANDLE'].includes(eval72h.result) ||
    (eval72h.mature && futureCandles.some(candle => getCandleCloseTime(candle) >= T + 72 * 60 * 60 * 1000 - EVALUATION_TIMEFRAME_MS));
  const canResolveAsTradeOutcome = isOperationalSignalOutcomeEligible(signal);

  const updatedSignal = {
    ...signal,
    windowEvaluations,
    opportunityAudit: updatedAudit,
    mfe: eval72h.maxFavorableR,
    mae: eval72h.maxAdverseR
  };

  if (isTerminal) {
    // A public OHLCV observation must never consume the pending execution outcome.
    updatedSignal.observationOutcome = eval72h.result;
    updatedSignal.observationResolvedAt = evaluationTimestamp;
    updatedSignal.opportunityAudit.outcomeEligible = canResolveAsTradeOutcome;
    updatedSignal.opportunityAudit.measurementKind = 'PRICE_PATH_OBSERVATION';
    logger.info(`[PERIODIC EVALUATOR] Observacao encerrada para ${symbol}: ${eval72h.result}; PnL de execucao nao calculado.`);
    if (eval72h.stopHit && eval72hClass.isLoss) {
      const fineCandles = await exchange.fetchOHLCV(normalizedSymbol, '1m', 260, exchangeName, marketType, T);
      await persistStopLossAudit({
        signal: updatedSignal,
        candles: futureCandles,
        fineCandles: filterClosedFutureCandles(fineCandles, {
          signalTimestamp: T,
          evaluationTimestamp,
          timeframeMs: 60 * 1000
        }),
        contextCandles: { '15m': futureCandles },
        source: 'periodic_evaluator',
        timeframe: '15m',
        evaluationTimestamp
      });
    }
  }

  return updatedSignal;
}

/**
 * Group and calculate stats for a list of signals
 */
export function analyzeGroups(signals) {
  const statsTemplate = () => ({
    total: 0,
    pending: 0,
    resolved: 0,
    wins: 0,
    losses: 0,
    partialWins: 0,
    tp1ThenSl: 0,
    tp1Hits: 0,
    tp2Hits: 0,
    tp3Hits: 0,
    takeProfitHits: 0,
    stopHits: 0,
    pureStopHits: 0,
    expiredWithoutTarget: 0,
    expiredWithTarget: 0,
    sameCandleLosses: 0,
    winRate: 0,
    totalPnLR: 0,
    totalPotentialR: 0,
    verdict: 'NEUTRO',
    validationStatus: 'INSUFFICIENT_SAMPLE',
    avgMfeR: 0,
    avgMaeR: 0,
    missedOpportunities: 0,
    correctlyAvoided: 0,
    sumMfe: 0,
    sumMae: 0
  });

  const compileStats = (list) => {
    const s = statsTemplate();
    s.total = list.length;
    const eligible = list.filter(item => getDirectionEvaluation(item).status !== 'INDETERMINATE');
    s.directionIndeterminate = list.length - eligible.length;
    s.legacyDirectionUnverified = eligible.filter(item => getDirectionEvaluation(item).status === 'LEGACY_UNVERIFIED').length;
    s.eligibleTotal = eligible.length;
    s.observedResolved = eligible.filter(item => item.observationResolvedAt).length;
    for (const item of eligible) {
      const observedOutcome = item.observationOutcome || item.outcome;
      const isPending = observedOutcome === 'PENDING' || !observedOutcome;
      if (isPending) {
        s.pending++;
      } else {
        s.resolved++;
        const outcomeMeta = classifyFrozenPlanResult(observedOutcome);
        if (outcomeMeta.isWin) {
          s.wins++;
        } else if (outcomeMeta.isLoss) {
          s.losses++;
        }
        if (outcomeMeta.partialWin) {
          s.partialWins++;
        }
        if (outcomeMeta.tp1ThenSl) {
          s.tp1ThenSl++;
        }
        if (outcomeMeta.hasTp1) {
          s.tp1Hits++;
          s.takeProfitHits++;
        }
        if (outcomeMeta.result.includes('TP2') || outcomeMeta.result.includes('TP3')) {
          s.tp2Hits++;
        }
        if (outcomeMeta.result.includes('TP3')) {
          s.tp3Hits++;
        }
        if (outcomeMeta.result.includes('SL')) {
          s.stopHits++;
        }
        if (outcomeMeta.isLoss) {
          s.pureStopHits++;
        }
        if (outcomeMeta.expired && !outcomeMeta.hasTp1) {
          s.expiredWithoutTarget++;
        }
        if (outcomeMeta.expired && outcomeMeta.hasTp1) {
          s.expiredWithTarget++;
        }
        if (outcomeMeta.sameCandleLoss) {
          s.sameCandleLosses++;
        }
      }
      
      const mfe = Number(item.mfe ?? item.opportunityAudit?.mfeR ?? 0);
      const mae = Number(item.mae ?? item.opportunityAudit?.maeR ?? 0);
      s.sumMfe += mfe;
      s.sumMae += mae;
      s.totalPotentialR += Math.max(0, mfe);

      if (item.missedOpportunity === true || item.opportunityAudit?.missedOpportunity === true) {
        s.missedOpportunities++;
      }
      if (item.opportunityAudit?.correctlyAvoided === true) {
        s.correctlyAvoided++;
      }
    }

    const financial = calcClosedMetrics(eligible);
    s.legacyOrUnverifiedResolved = financial.unverifiedClosedSignals;
    s.financialMeasurements = financial.byMeasurement;
    s.resolved = financial.closedSignals;
    s.wins = financial.wins;
    s.losses = financial.losses;
    s.winRate = financial.winRate;
    s.totalPnLR = financial.measurementCohort?.endsWith(':R') ? financial.totalPnl : null;
    s.totalPotentialR = Number(s.totalPotentialR.toFixed(4));
    s.verdict = verdictFromPnL(s.totalPnLR);
    s.validationStatus = resolveValidationStatus({ resolved: financial.mixedMeasurements ? 0 : s.resolved });
    if (s.eligibleTotal > 0) {
      s.avgMfeR = Number((s.sumMfe / s.eligibleTotal).toFixed(4));
      s.avgMaeR = Number((s.sumMae / s.eligibleTotal).toFixed(4));
    }

    delete s.sumMfe;
    delete s.sumMae;
    return s;
  };

  // Group by Score
  const byScore = {
    '65-75': [],
    '75-85': [],
    '85-95': [],
    '95+': [],
    'others': []
  };

  // Group by Stage
  const byStage = {
    'WATCHING': [],
    'SETUP': [],
    'ENTRY': [],
    'EXECUTABLE': [],
    'BLOCKED': [],
    'others': []
  };

  // Group by Route
  const byRoute = {
    'trend': [],
    'breakout': [],
    'reversal': [],
    'squeeze': [],
    'others': []
  };

  // Group by user-facing trade type
  const byTradeType = {
    pullback: [],
    continuation: [],
    reversal: [],
    breakout: [],
    squeeze: [],
    range: [],
    unclassified: []
  };

  // Group by Blocker
  const byBlocker = {};

  // Group by Asset
  const byAsset = {};
  const byMarketType = {};
  const byAssetClass = {};

  // Group by Timeframe
  const byTimeframe = {};
  const bySourceGroup = {
    radar: [],
    manual: [],
    scan: [],
    fast_discovery: [],
    public_spot: [],
    scheduler: [],
    realtime: [],
    execution: [],
    other: []
  };

  for (const signal of signals) {
    // Score
    const scoreBucket = getScoreBucket(signal.score);
    if (byScore[scoreBucket]) byScore[scoreBucket].push(signal);
    else byScore['others'].push(signal);

    // Stage
    const stage = String(signal.stage || signal.signalStage || 'WATCHING').toUpperCase();
    let stageKey = 'others';
    if (['WATCHING', 'SETUP', 'ENTRY', 'EXECUTABLE'].includes(stage)) {
      stageKey = stage;
    } else if (stage.includes('BLOCK') || signal.decisionStatus === 'REJECTED') {
      stageKey = 'BLOCKED';
    }
    byStage[stageKey].push(signal);

    // Route
    const routeGroup = mapRouteToGroup(signal.routeKey || signal.route, signal.setupQuality || signal.features?.decision?.setupType);
    if (byRoute[routeGroup]) byRoute[routeGroup].push(signal);
    else byRoute['others'].push(signal);

    // Trade type
    const tradeType = classifyTradeType(signal);
    if (byTradeType[tradeType]) byTradeType[tradeType].push(signal);
    else byTradeType.unclassified.push(signal);

    // Blockers
    const blockers = signal.blockers || signal.executionBlockers || [];
    for (const blocker of blockers) {
      if (!byBlocker[blocker]) byBlocker[blocker] = [];
      byBlocker[blocker].push(signal);
    }

    // Asset
    const marketType = String(signal.marketType || 'unknown').toLowerCase();
    const assetClass = normalizeJournalAssetClass(signal);
    const asset = normalizeJournalSymbol(signal.symbol, { marketType, assetClass });
    if (!byAsset[asset]) byAsset[asset] = [];
    byAsset[asset].push(signal);

    if (!byMarketType[marketType]) byMarketType[marketType] = [];
    byMarketType[marketType].push(signal);
    if (!byAssetClass[assetClass]) byAssetClass[assetClass] = [];
    byAssetClass[assetClass].push(signal);

    // Timeframe
    const tf = signal.executionTF || '15m';
    if (!byTimeframe[tf]) byTimeframe[tf] = [];
    byTimeframe[tf].push(signal);

    // Source group
    const sourceGroup = classifySourceGroup(signal);
    if (!bySourceGroup[sourceGroup]) bySourceGroup[sourceGroup] = [];
    bySourceGroup[sourceGroup].push(signal);
  }

  const result = {
    reportVersion: 'radar-audit-v3-separated-measurements',
    timeWindowsAvailable: true,
    overall: compileStats(signals),
    timeWindows: {},
    byScore: {},
    byStage: {},
    byRoute: {},
    byTradeType: {},
    byBlocker: {},
    byAsset: {},
    byMarketType: {},
    byAssetClass: {},
    byTimeframe: {},
    bySourceGroup: {}
  };

  for (const [k, v] of Object.entries(byScore)) {
    if (v.length > 0) result.byScore[k] = compileStats(v);
  }
  for (const [k, v] of Object.entries(byStage)) {
    if (v.length > 0) result.byStage[k] = compileStats(v);
  }
  for (const [k, v] of Object.entries(byRoute)) {
    if (v.length > 0) result.byRoute[k] = compileStats(v);
  }
  for (const [k, v] of Object.entries(byTradeType)) {
    if (v.length > 0) result.byTradeType[k] = compileStats(v);
  }
  for (const [k, v] of Object.entries(byBlocker)) {
    result.byBlocker[k] = compileStats(v);
  }
  for (const [k, v] of Object.entries(byAsset)) {
    result.byAsset[k] = compileStats(v);
  }
  for (const [k, v] of Object.entries(byMarketType)) {
    result.byMarketType[k] = compileStats(v);
  }
  for (const [k, v] of Object.entries(byAssetClass)) {
    result.byAssetClass[k] = compileStats(v);
  }
  for (const [k, v] of Object.entries(byTimeframe)) {
    result.byTimeframe[k] = compileStats(v);
  }
  for (const [k, v] of Object.entries(bySourceGroup)) {
    if (v.length > 0) result.bySourceGroup[k] = compileStats(v);
  }

  const now = Date.now();
  const windowDefs = [
    ['last1h', 'Ultima 1h', 1],
    ['last4h', 'Ultimas 4h', 4],
    ['last24h', 'Ultimas 24h', 24]
  ];
  for (const [key, label, hours] of windowDefs) {
    const since = now - hours * 60 * 60 * 1000;
    const list = signals.filter(signal => signalTimestamp(signal) >= since && signalTimestamp(signal) <= now);
    result.timeWindows[key] = {
      label,
      since,
      until: now,
      ...compileStats(list)
    };
  }
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date(todayStart);
  todayEnd.setDate(todayEnd.getDate() + 1);
  const todayList = signals.filter(signal => {
    const timestamp = signalTimestamp(signal);
    return timestamp >= todayStart.getTime() && timestamp < todayEnd.getTime();
  });
  result.timeWindows.today = {
    label: 'Hoje',
    since: todayStart.getTime(),
    until: now,
    ...compileStats(todayList)
  };

  return result;
}

/**
 * Generate a Markdown representation of the reports
 */
export function buildMarkdownReportText(dateStr, data) {
  let md = `# Relatório de Desempenho do Radar — ${dateStr}\n\n`;
  md += `*Gerado em: ${new Date().toLocaleString()}*\n\n`;
  md += `*Win Rate exige fechamento liquido com unidade, origem e custos verificados. Toques em TP/SL sao observacoes, nao lucro. Legado sem unidade e custos desconhecidos ficam fora das metricas financeiras; MFE e apenas excursao.*\n\n`;
  md += `Observacoes encerradas: ${data.overall.observedResolved || 0}. Fechamentos legados/nao verificados: ${data.overall.legacyOrUnverifiedResolved || 0}. Coortes financeiras separadas no JSON.\n\n`;
  md += `**Status de validacao: ${data.overall.validationStatus}.** `;
  md += data.overall.validationStatus === 'INSUFFICIENT_SAMPLE'
    ? `Ha ${data.overall.resolved} resultados fechados; o minimo diagnostico e ${MIN_VALIDATION_SAMPLE}. Nenhuma conclusao de eficacia deve ser feita.\n\n`
    : `Este status descreve suficiência de amostra, nao prova vantagem estatistica isoladamente.\n\n`;

  md += `## Resumo Operacional por Janela\n\n`;
  md += `| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |\n`;
  md += `| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |\n`;
  for (const stats of Object.values(data.timeWindows || {})) {
    md += `| **${stats.label || 'Janela'}** | ${stats.total} | ${stats.pending} | ${stats.resolved} | ${stats.takeProfitHits} | ${stats.pureStopHits} | ${stats.expiredWithoutTarget || 0} | ${stats.stopHits} | ${formatWinRate(stats)} | ${formatPnlR(stats.totalPnLR)} | ${stats.totalPotentialR || 0}R | ${stats.verdict} |\n`;
  }
  md += `\n`;

  // Overall Summary
  md += `## Resumo Geral\n\n`;
  md += `| Métrica | Valor |\n`;
  md += `| --- | --- |\n`;
  md += `| **Total de Sinais** | ${data.overall.total} |\n`;
  md += `| **Direcao indeterminada (fora das metricas)** | ${data.overall.directionIndeterminate || 0} |\n`;
  md += `| **Legados sem evidencia direcional verificavel** | ${data.overall.legacyDirectionUnverified || 0} |\n`;
  md += `| **Sinais elegiveis para avaliacao** | ${data.overall.eligibleTotal ?? data.overall.total} |\n`;
  md += `| **Sinais Pendentes** | ${data.overall.pending} |\n`;
  md += `| **Sinais Fechados** | ${data.overall.resolved} |\n`;
  md += `| **Vitórias (Wins)** | ${data.overall.wins} |\n`;
  md += `| **Derrotas (Losses)** | ${data.overall.losses} |\n`;
  md += `| **Vitórias Parciais (TPx + SL)** | ${data.overall.partialWins} |\n`;
  md += `| **TP1 + SL** | ${data.overall.tp1ThenSl} |\n`;
  md += `| **Acertos com TP1** | ${data.overall.tp1Hits} |\n`;
  md += `| **Acertos com TP2** | ${data.overall.tp2Hits} |\n`;
  md += `| **Acertos com TP3** | ${data.overall.tp3Hits} |\n`;
  md += `| **Loss final** | ${data.overall.pureStopHits} |\n`;
  md += `| **Tocaram Stop (inclui parcial TP + SL)** | ${data.overall.stopHits} |\n`;
  md += `| **Win Rate** | ${formatWinRate(data.overall)} |\n`;
  md += `| **Status de validacao** | ${data.overall.validationStatus} |\n`;
  md += `| **Total PnL Realizado (R)** | ${formatPnlR(data.overall.totalPnLR)} |\n`;
  md += `| **MFE Potencial Total (R)** | ${data.overall.totalPotentialR || 0}R |\n`;
  md += `| **Veredito** | ${data.overall.verdict} |\n`;
  md += `| **Média MFE (R)** | ${data.overall.avgMfeR}R |\n`;
  md += `| **Média MAE (R)** | ${data.overall.avgMaeR}R |\n`;
  md += `| **Expirou sem alvo** | ${data.overall.expiredWithoutTarget || 0} |\n`;
  md += `| **Oportunidades Perdidas (+1R)** | ${data.overall.missedOpportunities} |\n`;
  md += `| **Bloqueios Corretos (-1R)** | ${data.overall.correctlyAvoided} |\n\n`;

  md += `## Por Mercado\n\n`;
  md += `| Mercado | Total | Fechados | Win Rate | PnL realizado (R) | Status |\n`;
  md += `| --- | ---: | ---: | ---: | ---: | --- |\n`;
  for (const [marketType, stats] of Object.entries(data.byMarketType || {})) {
    md += `| **${marketType}** | ${stats.total} | ${stats.resolved} | ${formatWinRate(stats)} | ${formatPnlR(stats.totalPnLR)} | ${stats.validationStatus} |\n`;
  }
  md += `\n## Por Classe de Ativo\n\n`;
  md += `| Classe | Total | Fechados | Win Rate | PnL realizado (R) | Status |\n`;
  md += `| --- | ---: | ---: | ---: | ---: | --- |\n`;
  for (const [assetClass, stats] of Object.entries(data.byAssetClass || {})) {
    md += `| **${assetClass}** | ${stats.total} | ${stats.resolved} | ${formatWinRate(stats)} | ${formatPnlR(stats.totalPnLR)} | ${stats.validationStatus} |\n`;
  }
  md += `\n`;

  // By Score
  md += `## Por Origem do Sinal\n\n`;
  md += `| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |\n`;
  md += `| --- | --- | --- | --- | --- | --- |\n`;
  for (const [sourceGroup, stats] of Object.entries(data.bySourceGroup || {})) {
    md += `| **${SOURCE_GROUP_LABELS[sourceGroup] || sourceGroup}** | ${stats.total} | ${stats.resolved} | ${formatWinRate(stats)} | ${formatPnlR(stats.totalPnLR)} | ${stats.totalPotentialR || 0}R |\n`;
  }
  md += `\n`;

  // By Score
  md += `## Por Score\n\n`;
  md += `| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |\n`;
  md += `| --- | --- | --- | --- | --- | --- | --- | --- |\n`;
  for (const [bucket, stats] of Object.entries(data.byScore)) {
    md += `| **${SCORE_LABELS[bucket] || bucket}** | ${stats.total} | ${stats.resolved} | ${formatWinRate(stats)} | ${formatPnlR(stats.totalPnLR)} | ${stats.totalPotentialR || 0}R | ${stats.missedOpportunities} | ${stats.correctlyAvoided} |\n`;
  }
  md += `\n`;

  // By Trade Type
  md += `## Por Tipo de Trade\n\n`;
  md += `| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |\n`;
  md += `| --- | --- | --- | --- | --- | --- | --- | --- |\n`;
  for (const [tradeType, stats] of Object.entries(data.byTradeType || {})) {
    md += `| **${TRADE_TYPE_LABELS[tradeType] || tradeType}** | ${stats.total} | ${stats.resolved} | ${formatWinRate(stats)} | ${formatPnlR(stats.totalPnLR)} | ${stats.totalPotentialR || 0}R | ${stats.missedOpportunities} | ${stats.correctlyAvoided} |\n`;
  }
  md += `\n`;

  // By Stage
  md += `## Por Estágio\n\n`;
  md += `| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |\n`;
  md += `| --- | --- | --- | --- | --- | --- | --- | --- |\n`;
  for (const [stage, stats] of Object.entries(data.byStage)) {
    md += `| **${STAGE_LABELS[stage] || stage}** | ${stats.total} | ${stats.resolved} | ${formatWinRate(stats)} | ${formatPnlR(stats.totalPnLR)} | ${stats.totalPotentialR || 0}R | ${stats.missedOpportunities} | ${stats.correctlyAvoided} |\n`;
  }
  md += `\n`;

  // By Route
  md += `## Por Rota\n\n`;
  md += `| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |\n`;
  md += `| --- | --- | --- | --- | --- | --- | --- | --- |\n`;
  for (const [route, stats] of Object.entries(data.byRoute)) {
    md += `| **${ROUTE_LABELS[route] || route}** | ${stats.total} | ${stats.resolved} | ${formatWinRate(stats)} | ${formatPnlR(stats.totalPnLR)} | ${stats.totalPotentialR || 0}R | ${stats.missedOpportunities} | ${stats.correctlyAvoided} |\n`;
  }
  md += `\n`;

  // By Blocker Analysis
  md += `## Análise de Bloqueios (Blockers)\n\n`;
  md += `*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*\n\n`;
  md += `| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |\n`;
  md += `| --- | --- | --- | --- | --- |\n`;
  for (const [blocker, stats] of Object.entries(data.byBlocker)) {
    const blockerAccuracy = stats.total > 0
      ? ((stats.correctlyAvoided / (stats.correctlyAvoided + stats.missedOpportunities || 1)) * 100).toFixed(1) + '%'
      : 'N/A';
    md += `| \`${blocker}\` | ${stats.total} | ${stats.correctlyAvoided} | ${stats.missedOpportunities} | ${blockerAccuracy} |\n`;
  }
  md += `\n`;

  // By Asset (Top 15)
  md += `## Por Ativo (Top 15 por Volume de Sinais)\n\n`;
  md += `| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |\n`;
  md += `| --- | --- | --- | --- | --- | --- | --- |\n`;
  const sortedAssets = Object.entries(data.byAsset)
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 15);
  for (const [asset, stats] of sortedAssets) {
    md += `| **${asset}** | ${stats.total} | ${stats.resolved} | ${formatWinRate(stats)} | ${formatPnlR(stats.totalPnLR)} | ${stats.totalPotentialR || 0}R | ${stats.avgMfeR}R | ${stats.avgMaeR}R |\n`;
  }
  md += `\n`;

  // By Timeframe
  md += `## Por Timeframe\n\n`;
  md += `| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |\n`;
  md += `| --- | --- | --- | --- | --- | --- |\n`;
  for (const [tf, stats] of Object.entries(data.byTimeframe)) {
    md += `| **${tf}** | ${stats.total} | ${stats.resolved} | ${formatWinRate(stats)} | ${formatPnlR(stats.totalPnLR)} | ${stats.totalPotentialR || 0}R |\n`;
  }
  md += `\n`;

  return md;
}

/**
 * Main function to run periodic evaluation
 */
export async function runPeriodicEvaluation() {
  logger.info('[PERIODIC EVALUATOR] Iniciando avaliacao periodica de sinais...');

  try {
    let records = getJournalRecords();
    const baseRecordIds = records.map(record => record.id).filter(Boolean);
    const pending = records.filter(r => {
      if (getDirectionEvaluation(r).status === 'INDETERMINATE') return false;
      if (r.observationResolvedAt) return false;
      const isPending = r.outcome === 'PENDING' || !r.outcome;
      if (!isPending) return false;
      const isRejected = r.decisionStatus === 'REJECTED' || (r.source && String(r.source).endsWith('_rejected'));
      const isCooldown = r.source && String(r.source).endsWith('_cooldown');
      return !isRejected && !isCooldown;
    });

    if (pending.length === 0) {
      logger.info('[PERIODIC EVALUATOR] Nenhum sinal pendente para avaliar.');
    } else {
      const batchLimit = 100;
      const batch = pending.slice(0, batchLimit);
      logger.info(`[PERIODIC EVALUATOR] Encontrados ${pending.length} sinais pendentes. Processando lote de ${batch.length} sinais...`);

      // Evaluate pending signals sequentially to respect rate limits
      let count = 0;
      for (const signal of batch) {
        try {
          const updated = await evaluateSignal(signal);
          const index = records.findIndex(r => r.id === signal.id);
          if (index !== -1) {
            records[index] = updated;
          }
        } catch (err) {
          logger.error(`[PERIODIC EVALUATOR] Erro ao avaliar sinal ${signal.id} (${signal.symbol}): ${err.message}`);
        }

        count++;
        if (count % 50 === 0) {
          records = mergeJournalRecords(records, { baseRecordIds });
          logger.info(`[PERIODIC EVALUATOR] Salvo progresso intermediario: ${count}/${batch.length} sinais avaliados.`);
        }

        // Small delay to avoid hammering the API
        await new Promise(resolve => setTimeout(resolve, 200));
      }

      records = mergeJournalRecords(records, { baseRecordIds });
      logger.info('[PERIODIC EVALUATOR] Journal de sinais atualizado e gravado.');
    }

    // Generate daily report (for today)
    const todayStr = new Date().toISOString().split('T')[0];
    ensureReportsDir();

    // Filter records to analyze only signals that actually entered the Radar/Nexus
    const radarRecords = records.filter(r => {
      const isRejected = r.decisionStatus === 'REJECTED' || (r.source && String(r.source).endsWith('_rejected'));
      const isCooldown = r.source && String(r.source).endsWith('_cooldown');
      return !isRejected && !isCooldown;
    });

    // Group signals that belong to today (by date detected)
    const todaySignals = radarRecords.filter(r => {
      const recordDate = new Date(r.timestamp).toISOString().split('T')[0];
      return recordDate === todayStr;
    });

    if (radarRecords.length > 0) {
      // Generate daily report based on today's signals
      // Fallback: If no signals occurred today, generate based on all records to keep it informative
      const signalsToReport = todaySignals.length > 0 ? todaySignals : radarRecords;
      const dateLabel = todaySignals.length > 0 ? todayStr : 'Historico Geral';

      logger.info(`[PERIODIC EVALUATOR] Gerando relatorio para: ${dateLabel} (${signalsToReport.length} sinais)`);
      const groupedData = analyzeGroups(signalsToReport);
      
      const jsonPath = path.join(REPORTS_DIR, `radar_report_${todayStr}.json`);
      fs.writeFileSync(jsonPath, JSON.stringify(groupedData, null, 2), 'utf8');

      const mdText = buildMarkdownReportText(dateLabel, groupedData);
      const mdPath = path.join(REPORTS_DIR, `radar_report_${todayStr}.md`);
      fs.writeFileSync(mdPath, mdText, 'utf8');

      logger.info(`[PERIODIC EVALUATOR] Relatorios salvos com sucesso: \n - JSON: ${jsonPath} \n - MD: ${mdPath}`);
    }

  } catch (error) {
    logger.error(`[PERIODIC EVALUATOR] Falha critica na avaliacao periodica: ${error.message}`);
  }
}
