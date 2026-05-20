import { translateDecisionReason, translateReasonList } from './reasonTranslator.js';

const STATES = {
  WATCHING: 'WATCHING',
  WAIT_BREAK: 'WAIT_BREAK',
  WAIT_PATTERN_CONFIRMATION: 'WAIT_PATTERN_CONFIRMATION',
  WAIT_RETEST: 'WAIT_RETEST',
  WAIT_ACCEPTANCE: 'WAIT_ACCEPTANCE',
  WAIT_VOLUME: 'WAIT_VOLUME',
  WAIT_RR: 'WAIT_RR',
  WAIT_SCORE_RECOVERY: 'WAIT_SCORE_RECOVERY',
  SCOUT_CANDIDATE: 'SCOUT_CANDIDATE',
  SCOUT_READY: 'SCOUT_READY',
  READY_TO_EXECUTE: 'READY_TO_EXECUTE',
  CONTEXT_BLOCKED: 'CONTEXT_BLOCKED',
  INVALIDATED: 'INVALIDATED',
};

const DEFAULT_SCOUT_MIN_SCORE = 65;
const DEFAULT_SCOUT_CANDIDATE_MIN_SCORE = 50;
const DEFAULT_SCOUT_MAX_SCORE = 84;
const DEFAULT_SCOUT_SIZE_MULTIPLIER = 0.3;
const HARD_SCOUT_BLOCKERS = [
  'HARD_CHOP_REGIME',
  'RISK_GUARD_BLOCKED',
  'NEWS_GUARD_BLOCKED',
  'BAD_SESSION',
  'MAX_CONCURRENT_TRADES_REACHED',
  'CORRELATION_GUARD_ACTIVE',
  'STRUCTURAL_STOP_TOO_WIDE',
  'TARGET_ZONE_RR_TOO_LOW',
  'SQUEEZE_IS_WATCHLIST_ONLY',
  'HARD_RANGE_NO_EDGE',
];

function normalizeSignal(signal) {
  const upper = String(signal || '').toUpperCase();
  if (upper === 'LONG' || upper === 'SHORT') return upper;
  return 'NO_TRADE';
}

function num(value, fallback = null) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function parseRiskReward(value) {
  if (typeof value === 'number') return value;
  const match = String(value || '').replace(',', '.').match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

function currentPriceOf(analysis = {}) {
  return num(analysis.analysisPrice, num(analysis.price, num(analysis.entryPrice, 0))) || 0;
}

function isDirectionallyBroken(direction, price, level) {
  if (!price || !level || direction === 'NO_TRADE') return false;
  const buffer = Math.max(price * 0.0005, Math.abs(level) * 0.0003);
  return direction === 'LONG'
    ? price > level + buffer
    : price < level - buffer;
}

function isDirectionallyInvalidated(direction, price, invalidation) {
  if (!price || !invalidation || direction === 'NO_TRADE') return false;
  return direction === 'LONG'
    ? price < invalidation
    : price > invalidation;
}

function getPatternCandidates(analysis = {}) {
  const detected = Array.isArray(analysis.detectedPatterns) ? analysis.detectedPatterns : [];
  const legacy = Array.isArray(analysis.patterns) ? analysis.patterns : [];
  const byName = new Map();
  for (const pattern of [...detected, ...legacy]) {
    if (!pattern?.name) continue;
    const current = byName.get(pattern.name);
    if (!current || Number(pattern.confidence || 0) > Number(current.confidence || 0)) {
      byName.set(pattern.name, pattern);
    }
  }
  return [...byName.values()];
}

function getBestDirectionalPattern(analysis, direction) {
  return getPatternCandidates(analysis)
    .filter(pattern => pattern.direction === direction)
    .sort((a, b) => {
      if (b.tradable !== a.tradable) return Number(b.tradable) - Number(a.tradable);
      if (b.confirmed !== a.confirmed) return Number(b.confirmed) - Number(a.confirmed);
      return Number(b.confidence || 0) - Number(a.confidence || 0);
    })[0] || null;
}

function zoneMidpoint(zone) {
  return num(zone?.midpoint, num(zone?.price, num(zone?.top, num(zone?.bottom, null))));
}

function pickNearestLevel(analysis, direction, price) {
  const zoneMap = analysis?.smartMoneyData?.zoneMap || {};
  const supports = [
    ...(Array.isArray(zoneMap.supports) ? zoneMap.supports : []),
    ...(Array.isArray(analysis?.smartMoneyData?.supportZones) ? analysis.smartMoneyData.supportZones : []),
  ];
  const resistances = [
    ...(Array.isArray(zoneMap.resistances) ? zoneMap.resistances : []),
    ...(Array.isArray(analysis?.smartMoneyData?.resistanceZones) ? analysis.smartMoneyData.resistanceZones : []),
  ];
  const zones = direction === 'LONG'
    ? resistances.filter(zone => zoneMidpoint(zone) > price)
    : supports.filter(zone => zoneMidpoint(zone) < price);
  if (!zones.length) return null;

  return zones
    .map(zone => ({ zone, level: zoneMidpoint(zone) }))
    .filter(item => Number.isFinite(item.level))
    .sort((a, b) => Math.abs(a.level - price) - Math.abs(b.level - price))[0] || null;
}

function getBreakLevel({ analysis, direction, pattern, price }) {
  const patternLevel = num(pattern?.lifecycle?.breakLevel, num(pattern?.details?.breakLevel, null));
  if (patternLevel) return { level: patternLevel, source: pattern?.name || 'pattern' };

  const plannedEntry = num(analysis?.tradeStrategy?.plannedEntry, num(analysis?.entryPrice, null));
  const setupType = String(analysis?.setupType || analysis?.smartMoneyData?.setupType || '').toUpperCase();
  const signalStage = String(analysis?.signalStage || '').toUpperCase();
  if (plannedEntry && (setupType === 'PULLBACK' || signalStage === 'ENTRY' || signalStage === 'EXECUTABLE')) {
    return { level: plannedEntry, source: 'planned_entry' };
  }

  const nearest = pickNearestLevel(analysis, direction, price);
  if (nearest?.level) {
    return {
      level: nearest.level,
      source: `${nearest.zone?.source || nearest.zone?.role || 'support_resistance'}_${nearest.zone?.timeframe || analysis.executionTF || ''}`.replace(/_$/, '')
    };
  }

  if (plannedEntry) return { level: plannedEntry, source: 'planned_entry' };
  return { level: null, source: null };
}

function getInvalidation({ analysis, direction, pattern }) {
  const patternInvalidation = num(pattern?.details?.invalidation, null);
  if (patternInvalidation) return { level: patternInvalidation, source: `${pattern.name}_invalidation` };
  const stop = num(analysis?.tradeStrategy?.stopLoss, null);
  if (stop) return { level: stop, source: 'stop_loss' };
  const zone = analysis?.tradeStrategy?.stopZone;
  const zoneLevel = zoneMidpoint(zone);
  if (zoneLevel) return { level: zoneLevel, source: 'stop_zone' };
  return { level: null, source: null };
}

function hasVolumeConfirmation(analysis = {}, direction = 'NO_TRADE') {
  const flowScore = num(analysis?.scoreComponents?.flowConfirmation, 0) || 0;
  const dirFlow = direction === 'SHORT'
    ? analysis?.institutionalFlow?.short
    : analysis?.institutionalFlow?.long;
  const dirFlowScore = num(dirFlow?.score, 0) || 0;
  const orderFlow = analysis?.institutionalFlow?.orderFlow || analysis?.institutionalFlow?.realCvd || {};
  const reasons = [
    ...(Array.isArray(analysis.scoreBreakdown) ? analysis.scoreBreakdown : []),
    ...(Array.isArray(analysis.scoreCalibration?.caps) ? analysis.scoreCalibration.caps : []),
  ].map(item => String(item?.reason || item?.name || item));
  const reasonHasVolume = reasons.some(reason => /volume|flow|oi|cvd|aggress/i.test(reason));

  return {
    confirmed: flowScore >= 50 || dirFlowScore >= 5 || orderFlow.available === true || reasonHasVolume,
    flowScore,
    dirFlowScore,
    orderFlowAvailable: orderFlow.available === true,
    reasonHasVolume,
  };
}

function hasHardScoutBlocker(blockers = []) {
  return blockers.some(blocker => {
    const upper = String(blocker || '').toUpperCase();
    return HARD_SCOUT_BLOCKERS.some(hard => upper.includes(hard));
  });
}

function getRegimeName(analysis = {}) {
  return String(
    analysis?.marketRegime?.dominantRegime ||
    analysis?.smartMoneyData?.regime ||
    ''
  ).toUpperCase();
}

function hasRangeScoutLocation(analysis = {}, pattern = null) {
  const sweeps = analysis?.smartMoneyData?.liquiditySweeps || [];
  const zoneMap = analysis?.smartMoneyData?.zoneMap || {};
  const nearPrimaryZone = Boolean(zoneMap.primarySupport || zoneMap.primaryResistance);
  return sweeps.length > 0 ||
    pattern?.tradable === true ||
    pattern?.lifecycle?.retestConfirmed === true ||
    pattern?.lifecycle?.directAcceptance === true ||
    nearPrimaryZone;
}

function buildScoutDecision({
  analysis,
  direction,
  score,
  alphaEntryScore,
  pattern,
  blockers,
  volume,
  rr,
  structuralTarget,
  timingScore,
  brokeLevel,
  acceptedWithoutPattern,
  retestConfirmed,
  directAcceptance,
  options
}) {
  const scoutMinScore = num(options.scoutMinScore, DEFAULT_SCOUT_MIN_SCORE) || DEFAULT_SCOUT_MIN_SCORE;
  const configuredScoutMax = num(options.scoutMaxScore, Math.max(DEFAULT_SCOUT_MAX_SCORE, alphaEntryScore - 1));
  const scoutMaxScore = Math.max(scoutMinScore, configuredScoutMax || DEFAULT_SCOUT_MAX_SCORE);
  const riskAdjustedSize = num(analysis?.riskAdjustment?.positionSizeMultiplier, null);
  const sizeMultiplier = Math.min(
    0.5,
    Math.max(
      0.1,
      riskAdjustedSize ?? num(options.scoutSizeMultiplier, DEFAULT_SCOUT_SIZE_MULTIPLIER) ?? DEFAULT_SCOUT_SIZE_MULTIPLIER
    )
  );
  const regime = getRegimeName(analysis);
  const reasons = [];
  const denied = [];

  if (direction !== 'LONG' && direction !== 'SHORT') denied.push('NO_DIRECTIONAL_THESIS');
  if (score < scoutMinScore) denied.push(`SCORE_BELOW_SCOUT_${scoutMinScore}`);
  if (score > scoutMaxScore && analysis?.isExecutable === true) denied.push('FULL_ENTRY_SCORE_RANGE');
  if (pattern && pattern.confirmed !== true) denied.push('PATTERN_NOT_CONFIRMED_FOR_SCOUT');
  if (pattern && pattern.confirmed === true && pattern.tradable !== true) denied.push('PATTERN_NOT_TRADABLE_FOR_SCOUT');
  if (hasHardScoutBlocker(blockers)) denied.push('HARD_SCOUT_BLOCKER');
  if (/CHOP/.test(regime)) denied.push('CHOP_BLOCKED_FOR_SCOUT');
  if (/SQUEEZE/.test(regime) && !brokeLevel) denied.push('SQUEEZE_WAIT_EXPANSION');
  if (/RANGE/.test(regime) && !hasRangeScoutLocation(analysis, pattern)) denied.push('RANGE_NEEDS_EXTREME_OR_SWEEP');

  const triggerContext = brokeLevel || acceptedWithoutPattern || retestConfirmed || directAcceptance || timingScore >= 55;
  if (!triggerContext) denied.push('SCOUT_NEEDS_TRIGGER_CONTEXT');

  const rrGoodEnoughForScout = rr >= 1.0 || structuralTarget === true;
  if (!rrGoodEnoughForScout) denied.push('SCOUT_RR_TOO_LOW');

  if (volume.confirmed) reasons.push('volume_or_flow_supports_scout');
  if (timingScore >= 55) reasons.push('timing_clean_enough_for_scout');
  for (const reason of analysis?.riskAdjustment?.reasons || []) reasons.push(reason);
  if (brokeLevel) reasons.push('key_level_engaged');
  if (retestConfirmed || directAcceptance) reasons.push('acceptance_or_retest_present');
  if (/TREND|BREAKOUT|REVERSAL/.test(regime)) reasons.push(`regime_${regime.toLowerCase()}_allows_scout`);
  if (/RANGE/.test(regime) && hasRangeScoutLocation(analysis, pattern)) reasons.push('range_extreme_or_sweep_context');

  const ready = denied.length === 0;
  return {
    enabled: true,
    ready,
    minScore: scoutMinScore,
    maxScore: scoutMaxScore,
    sizeMultiplier,
    label: 'SCOUT',
    reasons,
    blockers: denied,
  };
}

function buildScoutCandidateDecision({
  analysis,
  direction,
  score,
  pattern,
  blockers,
  volume,
  structuralTarget,
  timingScore,
  breakInfo,
  invalidated,
  scout,
  options
}) {
  const candidateMinScore = num(options.scoutCandidateMinScore, num(options.radarMinScore, DEFAULT_SCOUT_CANDIDATE_MIN_SCORE)) || DEFAULT_SCOUT_CANDIDATE_MIN_SCORE;
  const scoutMinScore = num(options.scoutMinScore, DEFAULT_SCOUT_MIN_SCORE) || DEFAULT_SCOUT_MIN_SCORE;
  const regime = getRegimeName(analysis);
  const reasons = [];
  const denied = [];

  if (direction !== 'LONG' && direction !== 'SHORT') denied.push('NO_DIRECTIONAL_THESIS');
  if (score < candidateMinScore) denied.push(`SCORE_BELOW_SCOUT_CANDIDATE_${candidateMinScore}`);
  if (invalidated) denied.push('THESIS_INVALIDATED');
  if (hasHardScoutBlocker(blockers)) denied.push('HARD_SCOUT_BLOCKER');
  if (/CHOP/.test(regime)) denied.push('CHOP_BLOCKED_FOR_CANDIDATE');

  const hasCandidateContext = analysis.prefilterScoutCandidate === true ||
    pattern ||
    breakInfo?.level ||
    volume.flowScore >= 35 ||
    timingScore >= 40 ||
    structuralTarget === true ||
    /TREND|BREAKOUT|REVERSAL|SQUEEZE|RANGE/.test(regime);
  if (!hasCandidateContext) denied.push('NO_EARLY_EDGE_CONTEXT');

  if (analysis.prefilterScoutCandidate === true) reasons.push('prefilter_marked_watch_candidate');
  if (pattern) reasons.push(`pattern_${String(pattern.name || 'detected').toLowerCase().replace(/\s+/g, '_')}_watch`);
  if (breakInfo?.level) reasons.push('key_level_nearby');
  if (volume.flowScore >= 35) reasons.push('partial_flow_context');
  if (timingScore >= 40) reasons.push('timing_watchable');
  if (structuralTarget) reasons.push('structural_target_visible');
  if (/TREND|BREAKOUT|REVERSAL|SQUEEZE|RANGE/.test(regime)) reasons.push(`regime_${regime.toLowerCase()}_watchable`);
  if (score >= scoutMinScore && scout?.ready !== true) reasons.push('score_near_scout_but_waiting_trigger');

  const ready = denied.length === 0 && scout?.ready !== true;
  return {
    enabled: true,
    ready,
    minScore: candidateMinScore,
    nextScore: scoutMinScore,
    label: 'SCOUT_CANDIDATE',
    reasons,
    blockers: denied,
  };
}

function buildSummary(state, context) {
  const directionText = context.direction === 'LONG' ? 'LONG' : context.direction === 'SHORT' ? 'SHORT' : 'neutra';
  const levelText = context.keyLevel ? ` em ${context.keyLevel}` : '';
  const patternText = context.pattern?.name ? ` (${context.pattern.name})` : '';
  const map = {
    [STATES.WATCHING]: `Tese ${directionText} em observacao. Aguardando vantagem estatistica mais clara.`,
    [STATES.WAIT_BREAK]: `Aguardando rompimento do nivel-chave${levelText}.`,
    [STATES.WAIT_PATTERN_CONFIRMATION]: `Padrao${patternText} ainda em formacao. Aguardando confirmacao do rompimento.`,
    [STATES.WAIT_RETEST]: `Rompimento detectado${patternText}. Aguardando reteste/rejeicao do nivel.`,
    [STATES.WAIT_ACCEPTANCE]: `Aguardando candle de aceitacao direta ou microestrutura sustentando o rompimento.`,
    [STATES.WAIT_VOLUME]: `Preco entregou o gatilho, mas ainda falta volume/fluxo para validar entrada.`,
    [STATES.WAIT_RR]: `Gatilho tecnico existe, mas RR/alvo estrutural ainda nao compensa.`,
    [STATES.WAIT_SCORE_RECOVERY]: `Tese perdeu score no recheck rapido. Mantendo no radar para confirmar se foi ruido ou perda real de contexto.`,
    [STATES.SCOUT_CANDIDATE]: `Candidato a scout ${directionText}: oportunidade nascendo, ainda sem gatilho para entrada pequena.`,
    [STATES.SCOUT_READY]: `Scout ${directionText} liberado: tese boa o suficiente para entrada pequena, sem tamanho cheio.`,
    [STATES.READY_TO_EXECUTE]: `Plano pronto: nivel confirmado, fluxo valido e RR aceitavel.`,
    [STATES.CONTEXT_BLOCKED]: `Setup bloqueado por guarda/contexto: ${context.blockers[0] || 'bloqueio operacional'}.`,
    [STATES.INVALIDATED]: `Tese invalidada. O preco rompeu a invalidacao antes da entrada.`,
  };
  return map[state] || 'Aguardando leitura operacional.';
}

export function buildExecutionWatcherDecision(analysis = {}, previousPlan = null, options = {}) {
  const direction = normalizeSignal(analysis.rawSignal || analysis.signal || previousPlan?.direction);
  const price = currentPriceOf(analysis);
  const score = num(analysis.score100, num(analysis.confidenceScore, 0)) || 0;
  const alphaEntryScore = num(options.alphaEntryScore, 85) || 85;
  const pattern = getBestDirectionalPattern(analysis, direction);
  const breakInfo = getBreakLevel({ analysis, direction, pattern, price });
  const invalidationInfo = getInvalidation({ analysis, direction, pattern });
  const blockers = [
    ...(Array.isArray(analysis.executionBlockers) ? analysis.executionBlockers : []),
    ...(analysis.blockedByGuard ? [analysis.guardReason || 'RISK_GUARD_BLOCKED'] : []),
  ].filter(Boolean);
  const patternState = pattern?.lifecycle?.state || null;
  const patternTradable = pattern?.tradable === true;
  const patternConfirmed = pattern?.confirmed === true;
  const hasPattern = !!pattern;
  const entryStageReady = ['ENTRY', 'EXECUTABLE'].includes(String(analysis.signalStage || '').toUpperCase());
  const plannedEntryAccepted = breakInfo.source === 'planned_entry' && entryStageReady;
  const brokeLevel = patternConfirmed || plannedEntryAccepted || isDirectionallyBroken(direction, price, breakInfo.level);
  const retestConfirmed = pattern?.lifecycle?.retestConfirmed === true;
  const directAcceptance = pattern?.lifecycle?.directAcceptance === true;
  const timingScore = num(analysis?.executionQuality?.timingScore, 0) || 0;
  const acceptedWithoutPattern = !hasPattern && brokeLevel && (timingScore >= 60 || entryStageReady);
  const volume = hasVolumeConfirmation(analysis, direction);
  const rr = parseRiskReward(analysis?.tradeStrategy?.riskReward);
  const structuralTarget = analysis?.tradeStrategy?.hasStructuralTarget === true
    || analysis?.tradeStrategy?.hasStructuralTP1 === true
    || analysis?.hasStructuralTarget === true;
  const rrOk = rr >= 1.4 && structuralTarget;
  const invalidated = direction !== 'NO_TRADE' && (
    patternState === 'INVALIDATED' ||
    isDirectionallyInvalidated(direction, price, invalidationInfo.level)
  );

  let state = STATES.WATCHING;
  const reasons = [];
  let scout = null;
  let scoutCandidate = null;

  if (direction === 'NO_TRADE') {
    state = STATES.WATCHING;
    reasons.push('NO_DIRECTIONAL_THESIS');
  } else if (invalidated) {
    state = STATES.INVALIDATED;
    reasons.push('THESIS_INVALIDATED');
  } else if (blockers.length > 0) {
    scout = buildScoutDecision({
      analysis,
      direction,
      score,
      alphaEntryScore,
      pattern,
      blockers,
      volume,
      rr,
      structuralTarget,
      timingScore,
      brokeLevel,
      acceptedWithoutPattern,
      retestConfirmed,
      directAcceptance,
      options
    });
    if (scout.ready) {
      state = STATES.SCOUT_READY;
      reasons.push('SCOUT_READY_WITH_SOFT_BLOCKERS');
    } else {
      state = STATES.CONTEXT_BLOCKED;
      reasons.push(blockers[0]);
    }
  } else if (hasPattern && !patternConfirmed) {
    state = STATES.WAIT_PATTERN_CONFIRMATION;
    reasons.push('PATTERN_STILL_FORMING');
  } else if (!brokeLevel && breakInfo.level) {
    state = STATES.WAIT_BREAK;
    reasons.push('KEY_LEVEL_NOT_BROKEN');
  } else if (hasPattern && !patternTradable) {
    state = STATES.WAIT_RETEST;
    reasons.push(pattern?.lifecycle?.visualOnlyReason || 'PATTERN_NEEDS_RETEST_OR_ACCEPTANCE');
  } else if (!hasPattern && !acceptedWithoutPattern) {
    state = STATES.WAIT_ACCEPTANCE;
    reasons.push('WAITING_ACCEPTANCE_OR_MICROSTRUCTURE');
  } else if (!volume.confirmed) {
    scout = buildScoutDecision({
      analysis,
      direction,
      score,
      alphaEntryScore,
      pattern,
      blockers,
      volume,
      rr,
      structuralTarget,
      timingScore,
      brokeLevel,
      acceptedWithoutPattern,
      retestConfirmed,
      directAcceptance,
      options
    });
    if (scout.ready) {
      state = STATES.SCOUT_READY;
      reasons.push('SCOUT_READY_BEFORE_FULL_VOLUME');
    } else {
      state = STATES.WAIT_VOLUME;
      reasons.push('VOLUME_OR_FLOW_NOT_CONFIRMED');
    }
  } else if (!rrOk) {
    scout = buildScoutDecision({
      analysis,
      direction,
      score,
      alphaEntryScore,
      pattern,
      blockers,
      volume,
      rr,
      structuralTarget,
      timingScore,
      brokeLevel,
      acceptedWithoutPattern,
      retestConfirmed,
      directAcceptance,
      options
    });
    if (scout.ready) {
      state = STATES.SCOUT_READY;
      reasons.push('SCOUT_READY_WITH_REDUCED_RR');
    } else {
      state = STATES.WAIT_RR;
      reasons.push(!structuralTarget ? 'STRUCTURAL_TARGET_REQUIRED' : 'RISK_REWARD_TOO_LOW');
    }
  } else if (analysis.isExecutable === true && score >= alphaEntryScore) {
    state = STATES.READY_TO_EXECUTE;
    reasons.push('EXECUTION_PLAN_READY');
  } else {
    scout = buildScoutDecision({
      analysis,
      direction,
      score,
      alphaEntryScore,
      pattern,
      blockers,
      volume,
      rr,
      structuralTarget,
      timingScore,
      brokeLevel,
      acceptedWithoutPattern,
      retestConfirmed,
      directAcceptance,
      options
    });
    if (scout.ready) {
      state = STATES.SCOUT_READY;
      reasons.push('SCOUT_ENTRY_READY');
    } else {
      state = STATES.WATCHING;
      reasons.push(score < alphaEntryScore ? `SCORE_BELOW_ALPHA_ENTRY_${alphaEntryScore}` : 'EXECUTION_ENGINE_NOT_READY');
    }
  }

  const readyToExecute = state === STATES.READY_TO_EXECUTE;
  if (!scout) {
    scout = buildScoutDecision({
      analysis,
      direction,
      score,
      alphaEntryScore,
      pattern,
      blockers,
      volume,
      rr,
      structuralTarget,
      timingScore,
      brokeLevel,
      acceptedWithoutPattern,
      retestConfirmed,
      directAcceptance,
      options
    });
  }
  scoutCandidate = buildScoutCandidateDecision({
    analysis,
    direction,
    score,
    pattern,
    blockers,
    volume,
    structuralTarget,
    timingScore,
    breakInfo,
    invalidated,
    scout,
    options
  });
  if (scoutCandidate.ready && [STATES.WATCHING, STATES.WAIT_ACCEPTANCE].includes(state)) {
    state = STATES.SCOUT_CANDIDATE;
    reasons.push('SCOUT_CANDIDATE_WATCH');
  }
  const context = {
    direction,
    pattern,
    keyLevel: breakInfo.level,
    blockers,
  };

  return {
    version: 'execution-watcher-v1',
    state,
    stateLabel: translateDecisionReason(state),
    readyToExecute,
    scoutReady: scout.ready === true,
    candidateReady: scoutCandidate.ready === true,
    executionMode: readyToExecute ? 'FULL' : scout.ready === true ? 'SCOUT' : 'WATCH',
    positionSizeMultiplier: readyToExecute ? 1 : scout.ready === true ? scout.sizeMultiplier : 0,
    scout,
    scoutDisplay: scout ? {
      ...scout,
      reasons: translateReasonList(scout.reasons || []),
      blockers: translateReasonList(scout.blockers || [])
    } : null,
    scoutCandidate,
    scoutCandidateDisplay: scoutCandidate ? {
      ...scoutCandidate,
      reasons: translateReasonList(scoutCandidate.reasons || []),
      blockers: translateReasonList(scoutCandidate.blockers || [])
    } : null,
    direction,
    score,
    alphaEntryScore,
    createdAt: previousPlan?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    thesis: {
      setupType: analysis.setupType || analysis.smartMoneyData?.setupType || null,
      signalStage: analysis.signalStage || null,
      dominantRegime: analysis.marketRegime?.dominantRegime || null,
      regimeAction: analysis.marketRegime?.action || null,
    },
    levels: {
      keyLevel: breakInfo.level,
      keyLevelSource: breakInfo.source,
      invalidation: invalidationInfo.level,
      invalidationSource: invalidationInfo.source,
      currentPrice: price,
      entry: num(analysis.entryPrice, num(analysis.tradeStrategy?.plannedEntry, null)),
      stopLoss: num(analysis.tradeStrategy?.stopLoss, null),
      takeProfit1: num(analysis.tradeStrategy?.takeProfit, null),
    },
    pattern: pattern ? {
      name: pattern.name,
      confirmed: pattern.confirmed === true,
      tradable: pattern.tradable === true,
      lifecycleState: pattern.lifecycle?.state || null,
      visualOnlyReason: pattern.lifecycle?.visualOnlyReason || null,
    } : null,
    checks: {
      brokeLevel,
      retestConfirmed,
      directAcceptance,
      acceptedWithoutPattern,
      volumeConfirmed: volume.confirmed,
      flowScore: volume.flowScore,
      directionalFlowScore: volume.dirFlowScore,
      rr,
      rrOk,
      structuralTarget,
      timingScore,
      blockers,
    },
    reasons,
    displayReasons: translateReasonList(reasons),
    nextAction: buildSummary(state, context),
    summary: buildSummary(state, context),
  };
}

export { STATES as EXECUTION_WATCHER_STATES };
