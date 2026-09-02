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
  if (analysis.isExecutable !== true || !directional) return false;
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
    signal?.isExecutable === true &&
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
  const officialPlanBlocked = tradePlan.planExecutionApproved === false;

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

export function prepareAutoscanTimeframeAnalysis(analysis = {}, {
  timeframe,
  structuralAnalysis = null,
  mode = AUTOSCAN_5M_MODES.OPERATIONAL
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
  const originalBlockers = Array.isArray(analysis.executionBlockers)
    ? analysis.executionBlockers.filter(Boolean)
    : [];
  const dataQualityGate = analysis.dataQualityGate || analysis.dataState || {};
  const degradedHtfScoutExplicitlyAllowed = dataQualityGate.allowDegradedHtfForScout === true &&
    dataQualityGate.degradedHtf === true;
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
  const structuralSupportsFastRoute = isFastRoute &&
    direction !== 'NEUTRAL' &&
    structuralDirection === direction &&
    structuralScore >= 55;
  const cleanPlan = planQuality.executionApproved && operationalBlockers.length === 0;
  const canPromoteFeedEntry = direction !== 'NEUTRAL' &&
    cleanPlan &&
    score >= minFastScore &&
    ['SETUP', 'ENTRY', 'EXECUTABLE'].includes(upper(analysis.signalStage));
  const canPromoteFastExecution = canPromoteFeedEntry &&
    score >= minFastScore &&
    structuralSupportsFastRoute &&
    !directionalConflict &&
    !timingBlocked &&
    getAutoscan5mMode(mode, {}) === AUTOSCAN_5M_MODES.OPERATIONAL;
  const feedOnly = isFastRoute && getAutoscan5mMode(mode, {}) === AUTOSCAN_5M_MODES.FEED;
  const blockers = [...new Set([
    ...operationalBlockers,
    ...planQuality.blockers,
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
  const promotedStage = shouldDemoteConflict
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

  return {
    ...analysis,
    analysisTimeframe: resolvedTimeframe,
    decisionTimeframe: resolvedTimeframe,
    autoscanTimeframe: resolvedTimeframe,
    autoscanRoute: isFastRoute ? 'FAST_5M' : 'STRUCTURAL_15M',
    autoscanPlanQuality: planQuality,
    signalStage: promotedStage,
    isExecutable: canPromoteFastExecution || (
      analysis.isExecutable === true &&
      planQuality.executionApproved &&
      operationalBlockers.length === 0 &&
      !timingBlocked &&
      !directionalConflict &&
      !feedOnly
    ),
    executionMode: canPromoteFastExecution ? 'SCOUT' : analysis.executionMode,
    positionSizeMultiplier: canPromoteFastExecution
      ? fastPositionSizeMultiplier
      : analysis.positionSizeMultiplier,
    scoutReady: canPromoteFastExecution || analysis.scoutReady === true,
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
