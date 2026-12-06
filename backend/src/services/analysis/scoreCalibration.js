import { usableCvdEvidence } from './cvdEvidence.js';

const clamp = (value, min = 0, max = 100) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
};

const round1 = (value) => Number(clamp(value).toFixed(1));

export const SCORE_CALIBRATION_WEIGHTS = Object.freeze({
  technicalConfluence: 0.1455,
  directionalEdge: 0.1455,
  regimeSpecificEdge: 0.1455,
  executionTiming: 0.1455,
  riskRewardQuality: 0.109,
  riskPlanQuality: 0.10,
  flowConfirmation: 0.091,
  dataIntegrity: 0.036,
  smcLifecycleQuality: 0.082
});

export function validateWeightSum(weights) {
  const total = Object.values(weights || {}).reduce((sum, value) => sum + Number(value || 0), 0);
  if (Math.abs(total - 1) > 0.0001) {
    throw new Error(`INVALID_SCORE_WEIGHT_SUM: ${total}`);
  }
  return Number(total.toFixed(10));
}

function moduleFilterPassed(module, name) {
  return Array.isArray(module?.filters) && module.filters.some(filter => filter.name === name && filter.passed === true);
}

function scoreFlowConfirmation({ signal, stages = {}, realCvd = null, derivatives = {}, asOfTime = Date.now() } = {}) {
  realCvd = usableCvdEvidence(realCvd, { now: asOfTime });
  if (signal !== 'LONG' && signal !== 'SHORT') return 0;

  const directionalFlowScore = signal === 'LONG'
    ? Number(stages?.institutionalFlow?.score || 0)
    : Number(stages?.institutionalFlowShort?.score || 0);
  const stage4 = stages?.stage4 || {};
  const orderFlow = derivatives?.orderFlow || stages?.orderFlow || {};

  let score = clamp(directionalFlowScore * 10, 0, 72);
  if (stage4.volumeSpike === true) score += 8;
  if (stage4.oiConfirmation === 'OI_EXPANDING') score += 12;
  else if (stage4.oiConfirmation === 'OI_PRESENT') score += 4;
  if (Number(stage4.oiChangePct || 0) > 3) score += 4;
  if (orderFlow.available === true) score += 8;

  if (realCvd) {
    const cvdAligned =
      (signal === 'LONG' && realCvd.absorption === 'BULLISH') ||
      (signal === 'SHORT' && realCvd.absorption === 'BEARISH');
    const cvdOpposed =
      (signal === 'LONG' && realCvd.absorption === 'BEARISH') ||
      (signal === 'SHORT' && realCvd.absorption === 'BULLISH');
    if (cvdAligned) score += 8;
    if (cvdOpposed) score -= 14;
  }

  return round1(score);
}

function scoreDataIntegrity(antiRepaintLedger = {}) {
  let score = 100;
  const warnings = antiRepaintLedger?.warnings || [];
  for (const warning of warnings) {
    if (String(warning).startsWith('TIME_ALIGNMENT')) score -= 35;
    else if (String(warning).startsWith('NO_CLOSED_CANDLES')) score -= 25;
    else if (warning === 'LIVE_TICKER_DISPLAY_ONLY_NOT_SIGNAL_PRICE') score -= 4;
    else score -= 8;
  }
  if (antiRepaintLedger?.verdict?.lookaheadProtected === false) score -= 40;
  return round1(score);
}

function scoreSmcLifecycleQuality({ stages = {}, entryZone = null, targetZones = [] } = {}) {
  const stage3 = stages?.stage3 || {};
  const allZones = [
    ...(stage3.allOrderBlocks || stage3.orderBlocks || []),
    ...(stage3.allFairValueGaps || stage3.fairValueGaps || [])
  ];
  const tradableZones = allZones.filter(zone => zone.tradable !== false && !['invalidated', 'mitigated', 'stale'].includes(zone.status));

  if (!allZones.length) return 62;

  const tradableRatio = tradableZones.length / allZones.length;
  let score = 42 + (tradableRatio * 42);
  const entryLifecycle = entryZone?.metadata?.lifecycle || entryZone?.lifecycle || null;
  if (entryLifecycle?.status === 'active') score += 8;
  if (entryLifecycle?.status === 'touched') score += 4;
  if (entryLifecycle && entryLifecycle.tradable === false) score -= 25;
  if ((targetZones || []).some(zone => zone?.metadata?.lifecycle?.tradable === false)) score -= 10;

  const summary = stage3.lifecycleSummary || {};
  const invalidated = Number(summary.orderBlocks?.invalidated || 0) + Number(summary.fairValueGaps?.invalidated || 0);
  const mitigated = Number(summary.orderBlocks?.mitigated || 0) + Number(summary.fairValueGaps?.mitigated || 0);
  const stale = Number(summary.orderBlocks?.stale || 0) + Number(summary.fairValueGaps?.stale || 0);
  score -= Math.min(18, invalidated * 2 + mitigated * 1.5 + stale);

  return round1(score);
}

function scoreRegimeSpecificEdge({ signal, stages = {} } = {}) {
  if (signal !== 'LONG' && signal !== 'SHORT') return 0;

  const marketRegime = stages?.marketRegime || {};
  const vector = marketRegime.scoreVector || {};
  if (!Object.keys(vector).length) return 62;

  const side = signal === 'LONG' ? 'Long' : 'Short';
  const dominantRegime = String(marketRegime.dominantRegime || '').toUpperCase();
  const valuesFor = (...keys) => keys
    .map(key => Number(vector[key] || 0))
    .filter(Number.isFinite);
  const maxScore = values => values.length ? Math.max(...values) : 0;

  const directionalCandidates = {
    TREND: valuesFor(
      `continuation${side}Score`,
      `trend${side}Score`,
      `earlyMove${side}Score`,
      `movementContinuation${side}Score`,
      `movementIgnition${side}Score`
    ),
    REVERSAL: valuesFor(
      `reversal${side}Score`,
      `turningPoint${side}Score`,
      `movementReversal${side}Score`
    ),
    BREAKOUT: signal === 'LONG'
      ? valuesFor('breakoutLongScore', 'movementIgnitionLongScore', 'earlyMoveLongScore')
      : valuesFor('breakdownShortScore', 'movementIgnitionShortScore', 'earlyMoveShortScore'),
    SQUEEZE: valuesFor(
      `squeeze${side}Score`,
      `movementIgnition${side}Score`,
      `earlyMove${side}Score`
    ),
    RANGE: valuesFor(`reversal${side}Score`, `turningPoint${side}Score`)
  };

  const fallback = valuesFor(
    `continuation${side}Score`,
    `trend${side}Score`,
    `reversal${side}Score`,
    `turningPoint${side}Score`,
    `squeeze${side}Score`,
    `earlyMove${side}Score`,
    `movementContinuation${side}Score`,
    `movementReversal${side}Score`,
    signal === 'LONG' ? 'breakoutLongScore' : 'breakdownShortScore'
  );

  const selectedCandidates = directionalCandidates[dominantRegime] || fallback;
  const rawRegimeScore = maxScore(selectedCandidates.length ? selectedCandidates : fallback);
  const fakeoutRisk = Number(vector.fakeoutRisk || 0);
  const manipulationScore = Number(vector.manipulationScore || 0);
  const isReversalContext = dominantRegime === 'REVERSAL';
  const fakeoutPenalty = fakeoutRisk >= 7 ? 14 : fakeoutRisk >= 5 ? 8 : 0;
  const manipulationPenalty = !isReversalContext && manipulationScore >= 7 ? 8 : 0;

  return round1((rawRegimeScore * 10) - fakeoutPenalty - manipulationPenalty);
}

function scoreRiskPlanQuality(aiResult = {}, executionQuality = {}) {
  const explicit = Number(aiResult?.tradeQuality?.riskPlanQuality?.score ?? aiResult?.setupAwarePlan?.riskPlanQuality?.score);
  if (Number.isFinite(explicit)) return round1(explicit);

  const timing = Number(executionQuality?.timingScore || 0);
  const rr = Number(executionQuality?.riskRewardScore || 0);
  if (timing > 0 || rr > 0) return round1((timing * 0.45) + (rr * 0.55));
  return 0;
}

function applyCaps(score, {
  signal,
  stages = {},
  executionQuality = {},
  executionBlockers = [],
  hardBlockers = [],
  hasStructuralTarget = false,
  dataIntegrity = 100,
  smcLifecycleQuality = 100,
  flowConfirmation = 0,
  riskPlanQuality = 0,
  aiResult = {}
} = {}) {
  const caps = [];
  let capped = score;
  const addCap = (cap, reason) => {
    if (capped > cap) {
      capped = cap;
      caps.push({ cap, reason });
    }
  };

  if (signal !== 'LONG' && signal !== 'SHORT') addCap(55, 'NO_DIRECTIONAL_SIGNAL');
  if (hardBlockers.length > 0) addCap(45, 'HARD_BLOCKER');
  if (executionBlockers.length > 0 || aiResult.executionBlocked === true) addCap(58, 'EXECUTION_BLOCKED');
  if (signal !== 'NO_TRADE' && !hasStructuralTarget) addCap(74, 'NO_QUALIFIED_TARGET');

  if (executionQuality.label === 'poor_timing') addCap(58, 'POOR_EXECUTION_TIMING');
  else if (executionQuality.label === 'late_or_fragile') addCap(76, 'LATE_OR_FRAGILE_TIMING');
  else if (Number(executionQuality.timingScore || 0) < 55 && signal !== 'NO_TRADE') addCap(68, 'LOW_TIMING_SCORE');

  if (Number(executionQuality.riskRewardScore || 0) < 50 && signal !== 'NO_TRADE') addCap(70, 'LOW_RISK_REWARD_QUALITY');
  if (riskPlanQuality > 0 && riskPlanQuality < 45 && signal !== 'NO_TRADE') addCap(58, 'POOR_RISK_PLAN_QUALITY');
  else if (riskPlanQuality > 0 && riskPlanQuality < 60 && signal !== 'NO_TRADE') addCap(68, 'FRAGILE_RISK_PLAN_QUALITY');
  if (aiResult?.tradeQuality?.grade === 'poor' && signal !== 'NO_TRADE') addCap(62, 'TRADE_QUALITY_POOR');
  if (aiResult?.tradeQuality?.grade === 'fragile' && signal !== 'NO_TRADE') addCap(74, 'TRADE_QUALITY_FRAGILE');
  if (dataIntegrity < 70) addCap(72, 'LOW_DATA_INTEGRITY');
  if (smcLifecycleQuality < 55) addCap(76, 'WEAK_SMC_LIFECYCLE');

  const marketRegime = stages?.marketRegime || {};
  const dominantRegime = String(marketRegime.dominantRegime || '').toUpperCase();
  const regimePolicy = marketRegime.executionPolicy || {};
  const regimeExecutionScore = Number(marketRegime.executionScore);
  const hasRegimeHardBlock = Array.isArray(regimePolicy.hardBlockers) && regimePolicy.hardBlockers.length > 0;
  if (signal !== 'NO_TRADE' && hasRegimeHardBlock) {
    addCap(Number.isFinite(regimeExecutionScore) ? Math.min(58, regimeExecutionScore) : 58, 'REGIME_POLICY_HARD_BLOCKER');
  } else if (signal !== 'NO_TRADE' && Number.isFinite(regimeExecutionScore)) {
    if (regimeExecutionScore < 70) addCap(70, 'REGIME_EXECUTION_SCORE_LOW');
    else if (regimeExecutionScore < 80) addCap(82, 'REGIME_EXECUTION_SCORE_NOT_FULLY_CONFIRMED');
  }

  const breakoutModule = marketRegime.modules?.breakout;
  const breakoutHasEarlyFlow =
    moduleFilterPassed(breakoutModule, 'relative_volume') ||
    moduleFilterPassed(breakoutModule, 'oi_growing') ||
    moduleFilterPassed(breakoutModule, 'impulsive_candle');
  if (flowConfirmation < 25 && signal !== 'NO_TRADE') {
    if (dominantRegime === 'BREAKOUT' && breakoutHasEarlyFlow) addCap(82, 'FLOW_WEAK_EARLY_BREAKOUT_CAP');
    else if (dominantRegime === 'REVERSAL') addCap(82, 'FLOW_WEAK_REVERSAL_CONTEXT_CAP');
    else addCap(74, 'FLOW_ABSENT_OR_WEAK');
  } else if (flowConfirmation < 35 && signal !== 'NO_TRADE') {
    if (dominantRegime === 'BREAKOUT' || dominantRegime === 'REVERSAL') addCap(86, 'FLOW_PARTIAL_REGIME_CONTEXT_CAP');
    else addCap(82, 'FLOW_NOT_CONFIRMED');
  }

  return {
    score: Math.round(clamp(capped)),
    caps
  };
}

const SCORE_V2_WEIGHTS = Object.freeze({
  technicalQuality: 0.35,
  timingQuality: 0.22,
  riskQuality: 0.23,
  flowQuality: 0.12,
  dataIntegrity: 0.08
});

validateWeightSum(SCORE_V2_WEIGHTS);
if (process.env.NODE_ENV !== 'production') validateWeightSum(SCORE_CALIBRATION_WEIGHTS);

export function buildScoreCalibrationCandidate({
  technicalConfluence = 0,
  directionalEdge = 0,
  regimeSpecificEdge = 0,
  smcLifecycleQuality = 0,
  executionQuality = {},
  riskPlanQuality = 0,
  flowConfirmation = 0,
  dataIntegrity = 0,
  capContext = {}
} = {}) {
  const technicalQuality = round1(
    (clamp(technicalConfluence) * 0.35) +
    (clamp(directionalEdge) * 0.30) +
    (clamp(regimeSpecificEdge) * 0.25) +
    (clamp(smcLifecycleQuality) * 0.10)
  );
  const timingQuality = round1(executionQuality?.timingScore || 0);
  const rrQuality = clamp(executionQuality?.riskRewardScore || 0);
  const riskQuality = round1((rrQuality * 0.50) + (clamp(riskPlanQuality) * 0.50));
  const flowQuality = round1(flowConfirmation);
  const integrityQuality = round1(dataIntegrity);
  const blocks = {
    technicalQuality,
    timingQuality,
    riskQuality,
    flowQuality,
    dataIntegrity: integrityQuality
  };
  const preCapScore = Object.entries(SCORE_V2_WEIGHTS).reduce(
    (sum, [key, weight]) => sum + (blocks[key] * weight),
    0
  );
  const capped = applyCaps(preCapScore, capContext);
  const weakestRequiredBlock = Math.min(timingQuality, riskQuality, integrityQuality);
  let weakestBlockCap = 100;
  let weakestBlockReason = null;
  if (weakestRequiredBlock < 45) {
    weakestBlockCap = 55;
    weakestBlockReason = 'CRITICAL_WEAK_BLOCK';
  } else if (weakestRequiredBlock < 60) {
    weakestBlockCap = 68;
    weakestBlockReason = 'WEAK_EXECUTION_BLOCK';
  } else if (flowQuality < 25) {
    weakestBlockCap = 74;
    weakestBlockReason = 'FLOW_NOT_CONFIRMED';
  }

  return {
    version: 'score-calibration-v2-shadow',
    operational: false,
    preCapScore: Math.round(clamp(preCapScore)),
    finalConfidence: Math.min(capped.score, weakestBlockCap),
    blocks,
    caps: [
      ...capped.caps,
      ...(weakestBlockReason ? [{ cap: weakestBlockCap, reason: weakestBlockReason }] : [])
    ],
    weights: SCORE_V2_WEIGHTS,
    weightsSum: Number(Object.values(SCORE_V2_WEIGHTS).reduce((sum, value) => sum + value, 0).toFixed(4))
  };
}

export function calibrateFinalScore({
  baseScore = 0,
  technicalConfluence = 0,
  directionalEdge = 0,
  signal = 'NO_TRADE',
  stages = {},
  executionQuality = {},
  antiRepaintLedger = {},
  aiResult = {},
  executionBlockers = [],
  hardBlockers = [],
  hasStructuralTarget = false,
  realCvd = null,
  derivatives = {},
  asOfTime = Date.now()
} = {}) {
  const flowConfirmation = scoreFlowConfirmation({ signal, stages, realCvd, derivatives, asOfTime });
  const dataIntegrity = scoreDataIntegrity(antiRepaintLedger);
  const smcLifecycleQuality = scoreSmcLifecycleQuality({
    stages,
    entryZone: aiResult.entryZone,
    targetZones: aiResult.targetZones || []
  });
  const regimeSpecificEdge = scoreRegimeSpecificEdge({ signal, stages });
  const riskPlanQuality = scoreRiskPlanQuality(aiResult, executionQuality);

  const directional = signal === 'LONG' || signal === 'SHORT';
  const componentsByWeight = {
    technicalConfluence: clamp(technicalConfluence),
    directionalEdge: clamp(directionalEdge),
    regimeSpecificEdge,
    executionTiming: clamp(executionQuality.timingScore),
    riskRewardQuality: clamp(executionQuality.riskRewardScore),
    riskPlanQuality,
    flowConfirmation,
    dataIntegrity,
    smcLifecycleQuality
  };
  const preCapScore = directional
    ? Object.entries(SCORE_CALIBRATION_WEIGHTS).reduce(
      (sum, [key, weight]) => sum + (componentsByWeight[key] * weight),
      0
    )
    : clamp(baseScore);

  const capped = applyCaps(preCapScore, {
    signal,
    stages,
    executionQuality,
    executionBlockers,
    hasStructuralTarget,
    hardBlockers,
    dataIntegrity,
    smcLifecycleQuality,
    flowConfirmation,
    riskPlanQuality,
    aiResult
  });
  const capContext = {
    signal,
    stages,
    executionQuality,
    executionBlockers,
    hasStructuralTarget,
    hardBlockers,
    dataIntegrity,
    smcLifecycleQuality,
    flowConfirmation,
    riskPlanQuality,
    aiResult
  };
  const shadowCandidate = buildScoreCalibrationCandidate({
    technicalConfluence,
    directionalEdge,
    regimeSpecificEdge,
    smcLifecycleQuality,
    executionQuality,
    riskPlanQuality,
    flowConfirmation,
    dataIntegrity,
    capContext
  });
  const v2RequestedByEnvironment = process.env.SCORE_CALIBRATION_V2_ENABLED === 'true';
  const shadowComparison = {
    scoreDelta: shadowCandidate.finalConfidence - capped.score,
    absoluteScoreDelta: Math.abs(shadowCandidate.finalConfidence - capped.score),
    v2RequestedByEnvironment,
    v2PromotionAllowed: false
  };

  return {
    version: 'score-calibration-v1-normalized',
    operationalVersion: 'v1',
    baseScore: Math.round(clamp(baseScore)),
    preCapScore: Math.round(clamp(preCapScore)),
    finalConfidence: capped.score,
    caps: capped.caps,
    shadowCandidate,
    shadowComparison,
    components: {
      flowConfirmation,
      dataIntegrity,
      smcLifecycleQuality,
      regimeSpecificEdge,
      riskPlanQuality
    },
    weights: directional ? SCORE_CALIBRATION_WEIGHTS : null,
    weightsSum: directional ? validateWeightSum(SCORE_CALIBRATION_WEIGHTS) : null
  };
}
