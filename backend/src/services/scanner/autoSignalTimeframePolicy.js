import { buildFinalExecutionDecision, pendingReversalBlocker, validateExecutionAuthority } from '../analysis/executionDecision.js';

const MATHEMATICAL_TARGET_TYPES = new Set([
  'QUALIFIED_MATHEMATICAL',
  'MATHEMATICAL_FALLBACK',
  'MATHEMATICAL_PROJECTION',
  'MATHEMATICAL_RR'
]);

const FAST_5M_SOFT_BLOCKERS = new Set([
  'HTF_DATA_INSUFFICIENT',
  'HTF_DATA_DEGRADED_SCOUT_ONLY'
]);

export const AUTOSCAN_5M_MODES = Object.freeze({
  OFF: 'off',
  SHADOW: 'shadow',
  FEED: 'feed',
  OPERATIONAL: 'operational'
});

export const DEFAULT_AUTOSCAN_5M_INTERVAL_MINUTES = 5;
export const DEFAULT_AUTOSCAN_5M_MIN_SCORE = 70;
export const DEFAULT_AUTOSCAN_5M_POSITION_SIZE_MULTIPLIER = 0.25;

function boundedNumber(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

export function getAutoscan5mIntervalMinutes(value, environment = process.env) {
  return Math.round(boundedNumber(
    value ?? environment?.AUTOSCAN_5M_INTERVAL_MINUTES,
    DEFAULT_AUTOSCAN_5M_INTERVAL_MINUTES,
    5,
    15
  ));
}

export function getAutoscan5mMinScore(value, environment = process.env) {
  return Math.round(boundedNumber(
    value ?? environment?.AUTOSCAN_5M_MIN_SCORE,
    DEFAULT_AUTOSCAN_5M_MIN_SCORE,
    68,
    85
  ));
}

export function getAutoscan5mMode(value, environment = process.env) {
  const requested = String(value || environment?.AUTOSCAN_5M_MODE || AUTOSCAN_5M_MODES.OFF)
    .trim()
    .toLowerCase();
  return Object.values(AUTOSCAN_5M_MODES).includes(requested)
    ? requested
    : AUTOSCAN_5M_MODES.OFF;
}

export function getAutoscan5mCapabilities(mode) {
  const normalized = getAutoscan5mMode(mode, {});
  return {
    mode: normalized,
    analyze: normalized !== AUTOSCAN_5M_MODES.OFF,
    record: normalized !== AUTOSCAN_5M_MODES.OFF,
    publish: [AUTOSCAN_5M_MODES.FEED, AUTOSCAN_5M_MODES.OPERATIONAL].includes(normalized),
    queueForExecution: normalized === AUTOSCAN_5M_MODES.OPERATIONAL
  };
}

export function shouldQueueAutoscanAnalysis(analysis = {}, mode) {
  const directional = directionOfAnalysis(analysis) !== 'NEUTRAL';
  if (analysis.isExecutable !== true || !directional || !validateExecutionAuthority(analysis, analysis.executionMode || 'FULL').allowed) return false;
  if (analysis.autoscanRoute !== 'FAST_5M') return true;
  return getAutoscan5mCapabilities(mode).queueForExecution;
}

export function partitionAutoscanExecutionCandidates(signals = [], marketType = 'spot') {
  const futures = String(marketType || '').toLowerCase() === 'futures';
  if (!futures) return { executeNow: [...signals], deferToRadar: [] };
  return {
    executeNow: signals.filter(signal => signal?.autoscanRoute === 'FAST_5M'),
    deferToRadar: signals.filter(signal => signal?.autoscanRoute !== 'FAST_5M')
  };
}

export function shouldShortCircuitForFast5mExecution({
  marketType = 'spot',
  shouldExecuteNexus = false,
  isBotActive = false,
  mode,
  executableSignals = []
} = {}) {
  if (String(marketType || '').toLowerCase() !== 'futures') return false;
  if (shouldExecuteNexus !== true || isBotActive !== true) return false;
  if (!getAutoscan5mCapabilities(mode).queueForExecution) return false;

  return executableSignals.some(signal => (
    signal?.autoscanRoute === 'FAST_5M' &&
    signal?.isExecutable === true && validateExecutionAuthority(signal, signal.executionMode || 'FULL').allowed &&
    directionOfAnalysis(signal) !== 'NEUTRAL'
  ));
}

function upper(value) {
  return String(value || '').trim().toUpperCase();
}

export function directionOfAnalysis(analysis = {}) {
  const value = upper(
    analysis.rawSignal ||
    analysis.direction ||
    analysis.executionPlan?.direction ||
    analysis.signal
  );
  if (value.includes('LONG')) return 'LONG';
  if (value.includes('SHORT')) return 'SHORT';
  return 'NEUTRAL';
}

export function timeframeOfAnalysis(analysis = {}, fallback = '15m') {
  return String(
    analysis.decisionTimeframe ||
    analysis.executionTF ||
    analysis.selectedTimeframe ||
    analysis.timeframe ||
    analysis.executionPlan?.timeframe ||
    fallback
  ).toLowerCase();
}

export function assessAutoscanPlanQuality(analysis = {}) {
  const tradeStrategy = analysis.tradeStrategy || {};
  const tradePlan = analysis.tradePlan || {};
  const targetPlanType = upper(
    analysis.targetPlanType ||
    tradeStrategy.targetPlanType ||
    tradePlan.targetPlanType
  );
  const hasStructuralTarget = tradeStrategy.hasStructuralTP1 === true ||
    tradeStrategy.hasStructuralTarget === true ||
    tradePlan.targets?.some?.(target => target?.structural === true);
  const hasSetupAwareTarget = tradeStrategy.qualifiedSetupAwareTP === true ||
    targetPlanType === 'SETUP_AWARE' ||
    targetPlanType === 'REGIME_EXECUTION_PLAN';
  const mathematicalOnly = MATHEMATICAL_TARGET_TYPES.has(targetPlanType) || (
    tradeStrategy.qualifiedMathematicalTP === true &&
    !hasStructuralTarget &&
    !hasSetupAwareTarget
  );
  const officialPlanBlocked = tradePlan.planExecutionApproved !== true;

  return {
    targetPlanType: targetPlanType || 'UNKNOWN',
    hasStructuralTarget,
    hasSetupAwareTarget,
    mathematicalOnly,
    officialPlanBlocked,
    executionApproved: !mathematicalOnly && !officialPlanBlocked,
    warnings: mathematicalOnly ? ['MATHEMATICAL_TARGET_ONLY'] : [],
    blockers: [
      ...(mathematicalOnly ? ['TP1_MATHEMATICAL_NOT_EXECUTABLE'] : []),
      ...(officialPlanBlocked ? ['PLAN_EXECUTION_NOT_APPROVED'] : [])
    ]
  };
}

export function validateParentThesis(child, parent, now) {
  if (!parent) return ['AUTOSCAN_5M_PARENT_MISSING'];
  const problems = [];
  const identity = value => value.analysisIdentity || {};
  const childId = identity(child), parentId = identity(parent);
  const symbol = value => String(value || '').toUpperCase().replace(/:USDT$/, '');
  if (!childId.symbol || !parentId.symbol || symbol(childId.symbol) !== symbol(parentId.symbol) ||
      !childId.exchange || childId.exchange !== parentId.exchange || !childId.marketType || childId.marketType !== parentId.marketType) {
    problems.push('AUTOSCAN_5M_PARENT_IDENTITY_MISMATCH');
  }
  const time = value => typeof value === 'number' ? value : Date.parse(value);
  const parentAt = time(parent.timestamp), childAt = time(child.timestamp);
  // Same two-period staleness tolerance as the candle-integrity contract.
  const validUntil = parent.validUntil == null ? parentAt + 2 * 15 * 60_000 : time(parent.validUntil);
  if (!Number.isFinite(parentAt) || !Number.isFinite(childAt) || !Number.isFinite(validUntil) ||
      parentAt > childAt || childAt > now || now > validUntil || timeframeOfAnalysis(parent) !== '15m') problems.push('AUTOSCAN_5M_PARENT_STALE_OR_UNALIGNED');
  const gate = parent.dataQualityGate || parent.dataState || {};
  if (gate.executionAllowed !== true) problems.push('AUTOSCAN_5M_PARENT_DATA_NOT_APPROVED');
  if (parent.tradePlan?.planExecutionApproved !== true) problems.push('AUTOSCAN_5M_PARENT_PLAN_NOT_APPROVED');
  if ((parent.executionBlockers || []).length || parent.blockedByGuard || parent.entryTiming?.blocked || pendingReversalBlocker(parent.entryTiming) ||
      ['BLOCKED', 'WAIT_PULLBACK', 'WAIT_TRIGGER'].includes(parent.finalExecutionDecision?.status)) problems.push('AUTOSCAN_5M_PARENT_VETO');
  return problems;
}

export function prepareAutoscanTimeframeAnalysis(analysis = {}, {
  timeframe,
  structuralAnalysis = null,
  mode = AUTOSCAN_5M_MODES.OPERATIONAL,
  evaluationTime = Date.now()
} = {}) {
  const resolvedTimeframe = String(timeframe || timeframeOfAnalysis(analysis)).toLowerCase();
  const direction = directionOfAnalysis(analysis);
  const structuralDirection = directionOfAnalysis(structuralAnalysis || {});
  const isFastRoute = resolvedTimeframe === '5m';
  const directionalConflict = isFastRoute &&
    direction !== 'NEUTRAL' &&
    structuralDirection !== 'NEUTRAL' &&
    direction !== structuralDirection;
  const planQuality = assessAutoscanPlanQuality(analysis);
  const score = Number(analysis.confidenceScore || analysis.score100 || analysis.score || 0);
  const minFastScore = getAutoscan5mMinScore();
  const reversalBlocker = pendingReversalBlocker(analysis.entryTiming);
  const originalBlockers = [...new Set([
    ...(Array.isArray(analysis.executionBlockers) ? analysis.executionBlockers : []), reversalBlocker
  ].filter(Boolean))];
  const dataQualityGate = analysis.dataQualityGate || analysis.dataState || {};
  const degradedHtfScoutExplicitlyAllowed = dataQualityGate.allowDegradedHtfForScout === true &&
    (dataQualityGate.degradedHtf === true || dataQualityGate.degradedHtf?.length > 0) &&
    [...(dataQualityGate.hardBlockers || []), ...(dataQualityGate.softBlockers || [])].every(code => FAST_5M_SOFT_BLOCKERS.has(code)) &&
    !Object.values(dataQualityGate.timeframes || {}).some(row => row.available === true && row.integritySafe === false);
  const fastSoftBlockers = isFastRoute &&
    structuralDirection === direction &&
    degradedHtfScoutExplicitlyAllowed
    ? originalBlockers.filter(blocker => FAST_5M_SOFT_BLOCKERS.has(upper(blocker)))
    : [];
  const operationalBlockers = originalBlockers.filter(blocker => !fastSoftBlockers.includes(blocker));
  const timingBlocked = analysis.entryTiming?.blocked === true ||
    analysis.movementLifecycle?.blocksChase === true ||
    originalBlockers.some(blocker => /LATE|CHASE|EXHAUSTION|WAIT_PULLBACK/i.test(String(blocker)));
  const structuralScore = Number(
    structuralAnalysis?.confidenceScore ||
    structuralAnalysis?.score100 ||
    structuralAnalysis?.score ||
    0
  );
  const parentProblems = isFastRoute ? validateParentThesis(analysis, structuralAnalysis, evaluationTime) : [];
  const structuralSupportsFastRoute = parentProblems.length === 0 && isFastRoute &&
    direction !== 'NEUTRAL' &&
    structuralDirection === direction &&
    structuralScore >= 55;
  const cleanPlan = planQuality.executionApproved && operationalBlockers.length === 0;
  const canPromoteFeedEntry = direction !== 'NEUTRAL' &&
    cleanPlan &&
    score >= minFastScore &&
    ['SETUP', 'ENTRY', 'EXECUTABLE'].includes(upper(analysis.signalStage));
  const fastCandidate = canPromoteFeedEntry &&
    score >= minFastScore &&
    structuralSupportsFastRoute &&
    !directionalConflict &&
    !timingBlocked &&
    getAutoscan5mMode(mode, {}) === AUTOSCAN_5M_MODES.OPERATIONAL;
  const feedOnly = isFastRoute && getAutoscan5mMode(mode, {}) === AUTOSCAN_5M_MODES.FEED;
  const blockers = [...new Set([
    ...operationalBlockers,
    ...planQuality.blockers,
    ...parentProblems,
    ...(directionalConflict ? ['AUTOSCAN_5M_15M_DIRECTION_CONFLICT'] : []),
    ...(feedOnly ? ['AUTOSCAN_5M_FEED_ONLY'] : [])
  ])];
  const warnings = [...new Set([
    ...(analysis.executionWarnings || []),
    ...fastSoftBlockers.map(blocker => `${blocker}: contexto macro degradado; scout 5m exige tese 15m alinhada.`),
    ...planQuality.warnings,
    ...(directionalConflict ? ['5m contrario a tese estrutural de 15m; manter em observacao.'] : [])
  ])];
  const shouldDemoteConflict = directionalConflict && ['ENTRY', 'EXECUTABLE'].includes(upper(analysis.signalStage));
  const waitingReversal = reversalBlocker && ['SETUP', 'ENTRY', 'EXECUTABLE'].includes(upper(analysis.signalStage));
  const promotedStage = waitingReversal ? 'WAIT_CONFIRMATION' : shouldDemoteConflict
    ? 'SETUP'
    : canPromoteFeedEntry
      ? 'ENTRY'
      : analysis.signalStage;
  const fastPositionSizeMultiplier = boundedNumber(
    process.env.AUTOSCAN_5M_POSITION_SIZE_MULTIPLIER,
    DEFAULT_AUTOSCAN_5M_POSITION_SIZE_MULTIPLIER,
    0.1,
    0.35
  );

  const prior = analysis.finalExecutionDecision;
  const priorBlockers = (prior?.secondaryBlockers || []).map(b => b.code).concat(prior?.primaryBlocker?.code || []).filter(Boolean);
  const priorSoftOnly = degradedHtfScoutExplicitlyAllowed && priorBlockers.length > 0 &&
    priorBlockers.every(code => FAST_5M_SOFT_BLOCKERS.has(code) || code === 'DATA_QUALITY_BLOCKED');
  const authority = isFastRoute ? buildFinalExecutionDecision({
    dataQuality: { executionAllowed: dataQualityGate.executionAllowed === true || degradedHtfScoutExplicitlyAllowed && operationalBlockers.length === 0 },
    directionalDecision: { signal: direction }, tradePlan: analysis.tradePlan,
    entryTiming: analysis.entryTiming,
    riskGuard: { blocked: analysis.blockedByGuard === true },
    executionBlockers: [...blockers, ...priorBlockers.filter(code => !fastSoftBlockers.includes(code) && !(priorSoftOnly && code === 'DATA_QUALITY_BLOCKED')),
      ...(!prior || prior.authority !== 'final_execution_decision' || !['ENTRY_RELEASED', 'SCOUT_RELEASED', 'SCOUT_ONLY', 'SETUP_FORMING'].includes(prior.status) && !(prior.status === 'BLOCKED' && priorSoftOnly) ? ['PRIOR_AUTHORITY_MISSING_OR_WAITING'] : []),
      ...(prior?.status === 'BLOCKED' && !priorBlockers.length ? ['PRIOR_AUTHORITY_BLOCKED'] : [])],
    score, requiredMinScore: minFastScore, requestedMode: 'SCOUT', scoutConfirmed: fastCandidate,
    reducedToScoutOnly: true
  }) : prior;
  const canPromoteFastExecution = fastCandidate && authority?.scoutAuthorized === true;

  return {
    ...analysis,
    analysisTimeframe: resolvedTimeframe,
    decisionTimeframe: resolvedTimeframe,
    autoscanTimeframe: resolvedTimeframe,
    autoscanRoute: isFastRoute ? 'FAST_5M' : 'STRUCTURAL_15M',
    autoscanPlanQuality: planQuality,
    finalExecutionDecision: authority,
    signalStage: promotedStage,
    isExecutable: canPromoteFastExecution || (
      !isFastRoute && analysis.isExecutable === true &&
      planQuality.executionApproved &&
      operationalBlockers.length === 0 &&
      !timingBlocked &&
      !directionalConflict &&
      !feedOnly && validateExecutionAuthority(analysis, analysis.executionMode || 'FULL').allowed
    ),
    executionMode: canPromoteFastExecution ? 'SCOUT' : analysis.executionMode,
    positionSizeMultiplier: canPromoteFastExecution
      ? fastPositionSizeMultiplier
      : analysis.positionSizeMultiplier,
    scoutReady: !reversalBlocker && (canPromoteFastExecution || !isFastRoute && analysis.scoutReady === true),
    scoutPlan: canPromoteFastExecution
      ? {
          ...(analysis.scoutPlan || {}),
          ready: true,
          tier: 'FAST_5M',
          minScore: minFastScore,
          sizeMultiplier: fastPositionSizeMultiplier,
          allowMathematicalTarget: false,
          reason: 'FAST_5M_ALIGNED_WITH_15M'
        }
      : analysis.scoutPlan,
    tradeContext: canPromoteFastExecution
      ? {
          ...(analysis.tradeContext || {}),
          managementProfile: 'fast_5m_scalp',
          executionTimeframe: '5m',
          confirmationTimeframe: '15m'
        }
      : analysis.tradeContext,
    management: canPromoteFastExecution
      ? {
          ...(analysis.management || {}),
          profile: 'fast_5m_scalp',
          breakevenAtR: 0.35,
          partialAtR: 0.55,
          tp1_weight: 0.80,
          tp2_weight: 0.15,
          tp3_weight: 0.05
        }
      : analysis.management,
    fastExecution: {
      eligible: canPromoteFastExecution,
      minScore: minFastScore,
      structuralScore,
      structuralAligned: structuralSupportsFastRoute,
      timingBlocked,
      managementProfile: canPromoteFastExecution ? 'fast_5m_scalp' : null
    },
    executionBlockers: blockers,
    executionWarnings: warnings
  };
}
