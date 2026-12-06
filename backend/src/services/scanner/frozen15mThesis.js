import { validateParentThesis } from './autoSignalTimeframePolicy.js';

const FROZEN_15M_THESIS_VERSION = 'radar-frozen-15m-thesis-v2';

function numberOrNull(...values) {
  for (const value of values) {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function normalizeDirection(value) {
  const direction = String(value || '').toUpperCase();
  return direction === 'LONG' || direction === 'SHORT' ? direction : 'NO_TRADE';
}

function planGeometryIsValid(direction, entry, stopLoss, takeProfit1) {
  if (!(entry > 0) || !(stopLoss > 0) || !(takeProfit1 > 0)) return false;
  return direction === 'LONG'
    ? stopLoss < entry && takeProfit1 > entry
    : direction === 'SHORT'
      ? stopLoss > entry && takeProfit1 < entry
      : false;
}

function cloneTargets(analysis = {}, levels = {}) {
  const strategy = analysis.tradeStrategy || {};
  return {
    takeProfit1: numberOrNull(analysis.takeProfit, strategy.takeProfit, levels.takeProfit1),
    takeProfit2: numberOrNull(analysis.takeProfit2, strategy.takeProfit2, levels.takeProfit2),
    takeProfit3: numberOrNull(analysis.takeProfit3, strategy.takeProfit3, levels.takeProfit3)
  };
}

/**
 * Persists the 15m decision boundary. The trigger may evaluate fresh 5m data,
 * but it must never recalculate the operational direction or geometry.
 */
export function buildFrozen15mThesis({ analysis = {}, executionPlan = {}, detectedAt = new Date() } = {}) {
  const levels = executionPlan.levels || {};
  const direction = normalizeDirection(executionPlan.direction || analysis.rawSignal || analysis.signal);
  const entry = numberOrNull(analysis.entryPrice, analysis.tradeStrategy?.plannedEntry, analysis.tradeStrategy?.entry, levels.entry);
  const stopLoss = numberOrNull(analysis.stopLoss, analysis.tradeStrategy?.stopLoss, levels.stopLoss);
  const targets = cloneTargets(analysis, levels);
  const invalidation = numberOrNull(levels.invalidation, analysis.invalidation, stopLoss);
  const createdAt = new Date(detectedAt).toISOString();
  const score100 = Number(analysis.score100 ?? analysis.confidenceScore ?? 0) || 0;
  const validPlan = planGeometryIsValid(direction, entry, stopLoss, targets.takeProfit1);

  return {
    version: FROZEN_15M_THESIS_VERSION,
    decisionAuthority: 'OFFICIAL_ANALYSIS',
    analysisTimeframe: '15m',
    createdAt,
    direction,
    setupType: analysis.setupType || analysis.smartMoneyData?.setupType || null,
    signalStage: analysis.signalStage || 'WATCHING',
    technicalScore: score100,
    analysisIdentity: analysis.analysisIdentity || null,
    timestamp: analysis.timestamp ?? null,
    validUntil: analysis.validUntil ?? null,
    dataQualityGate: analysis.dataQualityGate || analysis.dataState || null,
    tradePlan: analysis.tradePlan || null,
    executionBlockers: analysis.executionBlockers || [],
    entryTiming: analysis.entryTiming || null,
    finalExecutionDecision: analysis.finalExecutionDecision || null,
    targetMetadata: analysis.tradeStrategy?.targetMetadata || analysis.tradePlan?.targets || [],
    hasStructuralTP1: analysis.tradeStrategy?.hasStructuralTP1 === true,
    qualifiedSetupAwareTP: analysis.tradeStrategy?.qualifiedSetupAwareTP === true,
    entry,
    stopLoss,
    ...targets,
    invalidation,
    riskReward: Number(analysis.tradeStrategy?.riskReward ?? analysis.riskReward ?? 0) || null,
    executionIntent: analysis.isExecutable === true && validPlan,
    validPlan,
    route: executionPlan.route?.key || analysis.marketRegime?.dominantRegime || null,
    planStateAtCreation: executionPlan.state || null
  };
}

export function getFrozen15mThesis(entry = {}) {
  return entry?.frozen15mThesis || entry?.data?.frozen15mThesis || null;
}

export function hasFrozen15mThesis(thesis) {
  return Boolean(
    thesis &&
    thesis.version === FROZEN_15M_THESIS_VERSION &&
    thesis.decisionAuthority === 'OFFICIAL_ANALYSIS' &&
    thesis.analysisTimeframe === '15m' &&
    normalizeDirection(thesis.direction) !== 'NO_TRADE'
  );
}

export function isFrozen15mThesisInvalidated(thesis, currentPrice) {
  if (!hasFrozen15mThesis(thesis)) return false;
  const price = Number(currentPrice);
  const invalidation = numberOrNull(thesis.invalidation, thesis.stopLoss);
  if (!(price > 0) || !(invalidation > 0)) return false;
  return thesis.direction === 'LONG' ? price <= invalidation : price >= invalidation;
}

export function getLatestClosedCandleCloseTime(candles = []) {
  const closed = (Array.isArray(candles) ? candles : [])
    .filter(candle => candle?.isClosed === true)
    .map(candle => Number(candle.closeTime))
    .filter(Number.isFinite);
  return closed.length > 0 ? closed[closed.length - 1] : null;
}

export function applyFrozen15mThesisToAnalysis(analysis = {}, thesis = {}, { asOfTime = Date.now() } = {}) {
  if (!hasFrozen15mThesis(thesis)) return analysis;
  const parentBlockers = validateParentThesis(analysis, { ...thesis, rawSignal: thesis.direction, executionTF: '15m' }, asOfTime);
  const tradeStrategy = {
    ...(analysis.tradeStrategy || {}),
    entry: thesis.entry,
    plannedEntry: thesis.entry,
    stopLoss: thesis.stopLoss,
    takeProfit: thesis.takeProfit1,
    takeProfit2: thesis.takeProfit2,
    takeProfit3: thesis.takeProfit3,
    riskReward: thesis.riskReward ?? analysis.tradeStrategy?.riskReward,
    frozen15mThesis: true,
    targetPlanType: 'frozen_15m_thesis',
    targetMetadata: thesis.targetMetadata || [], hasStructuralTP1: thesis.hasStructuralTP1 === true,
    qualifiedSetupAwareTP: thesis.qualifiedSetupAwareTP === true
  };

  return {
    ...analysis,
    rawSignal: thesis.direction,
    signal: thesis.direction,
    direction: thesis.direction,
    entryPrice: thesis.entry,
    stopLoss: thesis.stopLoss,
    takeProfit1: thesis.takeProfit1,
    takeProfit: thesis.takeProfit1,
    takeProfit2: thesis.takeProfit2,
    takeProfit3: thesis.takeProfit3,
    score100: thesis.technicalScore,
    confidenceScore: thesis.technicalScore,
    isExecutable: false,
    executionBlockers: [...new Set([...(analysis.executionBlockers || []), ...parentBlockers])],
    dataQualityGate: parentBlockers.length ? { ...(analysis.dataQualityGate || {}), executionAllowed: false,
      hardBlockers: [...new Set([...(analysis.dataQualityGate?.hardBlockers || []), ...parentBlockers])] } : analysis.dataQualityGate,
    executionIntent: thesis.executionIntent,
    tradeStrategy,
    frozen15mThesis: thesis,
    executionWarnings: [
      ...new Set([...(analysis.executionWarnings || []), 'FROZEN_15M_THESIS_TRIGGER_5M_ONLY'])
    ]
  };
}

export function applyFrozen15mThesisToExecutionPlan(plan = {}, thesis = {}, currentPrice = null) {
  if (!hasFrozen15mThesis(thesis)) return plan;
  const invalidated = isFrozen15mThesisInvalidated(thesis, currentPrice);
  const microInvalidationIgnored = plan.state === 'INVALIDATED' && !invalidated;
  const nextState = invalidated ? 'INVALIDATED' : microInvalidationIgnored ? 'WATCHING' : plan.state;
  const reasons = [...new Set([...(plan.reasons || []), invalidated
    ? 'FROZEN_15M_STRUCTURAL_INVALIDATION'
    : microInvalidationIgnored
      ? 'MICRO_REANALYSIS_INVALIDATION_IGNORED'
      : 'FROZEN_15M_PLAN_PRESERVED'])];

  return {
    ...plan,
    state: nextState,
    readyToExecute: invalidated || microInvalidationIgnored ? false : plan.readyToExecute,
    scoutReady: invalidated || microInvalidationIgnored ? false : plan.scoutReady,
    executionMode: invalidated || microInvalidationIgnored ? 'WATCH' : plan.executionMode,
    direction: thesis.direction,
    timeframe: '15m',
    levels: {
      ...(plan.levels || {}),
      entry: thesis.entry,
      stopLoss: thesis.stopLoss,
      takeProfit1: thesis.takeProfit1,
      takeProfit2: thesis.takeProfit2,
      takeProfit3: thesis.takeProfit3,
      invalidation: thesis.invalidation,
      keyLevel: plan.levels?.keyLevel ?? thesis.entry
    },
    thesis: {
      ...(plan.thesis || {}),
      setupType: thesis.setupType,
      frozen15m: true,
      createdAt: thesis.createdAt
    },
    frozen15mThesis: thesis,
    reasons,
    summary: invalidated
      ? 'Tese 15m invalidada pela perda da invalidacao estrutural.'
      : plan.summary,
    nextAction: invalidated
      ? 'Cancelar tese: a invalidacao estrutural de 15m foi atingida.'
      : plan.nextAction
  };
}

export function buildFrozen15mExecutionSignal({ analysis = {}, thesis = {}, executionPlan = {}, hybridTrigger = {} } = {}) {
  if (!hasFrozen15mThesis(thesis) || thesis.validPlan !== true) {
    return { applied: false, valid: false, reason: 'FROZEN_15M_PLAN_UNAVAILABLE', signal: analysis, plan: null };
  }
  const signal = applyFrozen15mThesisToAnalysis(analysis, thesis);
  const plan = {
    valid: true,
    signal: thesis.direction,
    route: thesis.route || executionPlan.route?.key || 'UNKNOWN',
    entry: thesis.entry,
    stopLoss: thesis.stopLoss,
    takeProfit1: thesis.takeProfit1,
    takeProfit2: thesis.takeProfit2,
    takeProfit3: thesis.takeProfit3,
    riskReward: thesis.riskReward,
    tpSource: 'Frozen 15m Thesis',
    stopSource: 'Frozen 15m Thesis',
    frozen15mThesis: true
  };
  return {
    applied: true,
    valid: true,
    plan,
    signal: {
      ...signal,
      executionPlan,
      hybridTrigger,
      reason: analysis.reason || 'Gatilho 5m confirmou tese congelada de 15m.',
      signalReason: analysis.signalReason || 'Gatilho 5m confirmou tese congelada de 15m.'
    }
  };
}

export { FROZEN_15M_THESIS_VERSION };
