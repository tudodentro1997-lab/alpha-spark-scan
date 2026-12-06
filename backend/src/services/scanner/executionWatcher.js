import { translateDecisionReason, translateReasonList } from './reasonTranslator.js';
import { usableCvdEvidence } from '../analysis/cvdEvidence.js';

const STATES = {
  WATCHING: 'WATCHING',
  WAIT_BREAK: 'WAIT_BREAK',
  WAIT_PULLBACK: 'WAIT_PULLBACK',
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

const DEFAULT_SCOUT_MIN_SCORE = 62;
const DEFAULT_MICRO_SCOUT_MIN_SCORE = 55;
const DEFAULT_SCOUT_CANDIDATE_MIN_SCORE = 50;
const DEFAULT_SCOUT_MAX_SCORE = 84;
const DEFAULT_SCOUT_SIZE_MULTIPLIER = 0.3;
const DEFAULT_MICRO_SCOUT_SIZE_MULTIPLIER = 0.15;
const REGIME_ROUTE_PROFILES = {
  TREND: {
    key: 'TREND',
    label: 'Continuacao de tendencia',
    router: 'continuation_trigger',
    watchFor: 'pullback saudavel, BOS, candle de continuacao e fluxo a favor'
  },
  REVERSAL: {
    key: 'REVERSAL',
    label: 'Reversao de tendencia',
    router: 'reversal_sweep_reclaim_trigger',
    watchFor: 'varredura de liquidez, retomada do nivel, CHOCH e rejeicao'
  },
  BREAKOUT: {
    key: 'BREAKOUT',
    label: 'Rompimento confirmado',
    router: 'breakout_retest_trigger',
    watchFor: 'fechamento fora do range, volume, reteste ou aceitacao'
  },
  SQUEEZE: {
    key: 'SQUEEZE',
    label: 'Compressao antes da explosao',
    router: 'watchlist_pre_breakout',
    watchFor: 'expansao depois da compressao, rompimento e volume entrando'
  },
  RANGE: {
    key: 'RANGE',
    label: 'Lateralizacao',
    router: 'range_edge_or_no_trade',
    watchFor: 'borda do range, varredura ou rejeicao clara; meio do range e no trade'
  },
  UNKNOWN: {
    key: 'UNKNOWN',
    label: 'Regime nao mapeado',
    router: 'generic_trigger',
    watchFor: 'microestrutura, timing e fluxo mais claros'
  }
};
const HARD_SCOUT_BLOCKERS = [
  'HARD_CHOP_REGIME',
  'RISK_GUARD_BLOCKED',
  'NEWS_GUARD_BLOCKED',
  'BAD_SESSION',
  'MAX_CONCURRENT_TRADES_REACHED',
  'CORRELATION_GUARD_ACTIVE',
  'STRUCTURAL_STOP_TOO_WIDE',
  'SQUEEZE_IS_WATCHLIST_ONLY',
  'HARD_RANGE_NO_EDGE',
  'RANGE_OR_LOW_EDGE_NO_TRADE',
  'REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION',
  'REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION',
  'REVERSAL_WAIT_CONFIRMATION',
  'MANIPULATION_RISK_SCOUT_BLOCKED',
  'BTC RISK-OFF',
  'BTC RISK-ON',
];

function buildEntryTimingPresentation(entryTiming = {}) {
  if (entryTiming?.presentation) return entryTiming.presentation;
  const phase = String(entryTiming?.phase || '').toUpperCase();
  const action = String(entryTiming?.action || '').toUpperCase();
  const text = `${phase} ${action}`;
  if (/IDEAL_PULLBACK_ENTRY/.test(text)) {
    return {
      tag: 'PULLBACK_READY',
      label: 'Pullback pronto',
      radarTone: 'green',
      priority: 96,
      shouldHighlight: true,
      nextAction: 'Pullback em zona operacional. Prioridade para confirmar retomada no trigger.'
    };
  }
  if (/EARLY_CONTINUATION_SCOUT/.test(text)) {
    return {
      tag: 'EARLY_CONTINUATION_SCOUT',
      label: 'Scout inicial',
      radarTone: 'amber',
      priority: 84,
      shouldHighlight: true,
      nextAction: 'Movimento nascendo. Liberar apenas scout pequeno se o micro gatilho confirmar.'
    };
  }
  if (/TOO_LATE|CONTINUATION_EXTENDED/.test(text)) {
    return {
      tag: 'CONTINUATION_EXTENDED',
      label: 'Continuacao esticada',
      radarTone: 'red',
      priority: 18,
      shouldHighlight: false,
      nextAction: 'Nao perseguir candle. Esperar pullback, VWAP/EMA segurando ou reteste.'
    };
  }
  if (/WAIT_PULLBACK/.test(text)) {
    return {
      tag: 'WAIT_PULLBACK',
      label: 'Aguardar pullback',
      radarTone: 'amber',
      priority: 38,
      shouldHighlight: false,
      nextAction: 'Tese boa, mas ainda longe da zona. Esperar respiracao ou suporte virar base.'
    };
  }
  if (/REVERSAL_WAIT_CONFIRMATION/.test(text)) {
    return {
      tag: 'REVERSAL_FORMING',
      label: 'Reversao formando',
      radarTone: 'amber',
      priority: 62,
      shouldHighlight: true,
      nextAction: 'Aguardar sweep, reclaim e CHOCH antes de liberar entrada.'
    };
  }
  if (/SLIGHTLY_LATE|SCOUT_ONLY/.test(text)) {
    return {
      tag: 'REDUCED_SIZE_SCOUT',
      label: 'Entrada reduzida',
      radarTone: 'amber',
      priority: 56,
      shouldHighlight: false,
      nextAction: 'Timing um pouco atrasado. So aceitar tamanho reduzido e RR limpo.'
    };
  }
  return null;
}
const MICRO_SCOUT_SOFT_BLOCKERS = [
  'TARGET_ZONE_RR_TOO_LOW',
  'TP1_MATHEMATICAL_NOT_EXECUTABLE',
  'NO_QUALIFIED_TARGET',
  'NO_STRUCTURAL_LIQUIDITY_TARGET',
  'REGIME_EXECUTION_SCORE_LOW',
  'REGIME_EXECUTION_SCORE_NOT_FULLY_CONFIRMED',
  'MTF_CONFLICT_EXECUTION_CAP',
  'AGAINST_ASSET_4H_TREND',
  'BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED'
];

function resolveRegimeScoutThresholds(routeKey = 'UNKNOWN', {
  scoutMinScore = DEFAULT_SCOUT_MIN_SCORE,
  microScoutMinScore = DEFAULT_MICRO_SCOUT_MIN_SCORE,
  scoutCandidateMinScore = DEFAULT_SCOUT_CANDIDATE_MIN_SCORE
} = {}) {
  const route = String(routeKey || 'UNKNOWN').toUpperCase();
  const base = {
    scoutMinScore: num(scoutMinScore, DEFAULT_SCOUT_MIN_SCORE) || DEFAULT_SCOUT_MIN_SCORE,
    microScoutMinScore: num(microScoutMinScore, DEFAULT_MICRO_SCOUT_MIN_SCORE) || DEFAULT_MICRO_SCOUT_MIN_SCORE,
    scoutCandidateMinScore: num(scoutCandidateMinScore, DEFAULT_SCOUT_CANDIDATE_MIN_SCORE) || DEFAULT_SCOUT_CANDIDATE_MIN_SCORE
  };

  if (route === 'TREND') {
    return {
      scoutMinScore: Math.max(base.scoutMinScore, 58),
      microScoutMinScore: Math.max(base.microScoutMinScore, 50),
      scoutCandidateMinScore: Math.max(base.scoutCandidateMinScore, 42)
    };
  }
  if (route === 'BREAKOUT') {
    return {
      scoutMinScore: Math.max(base.scoutMinScore, 60),
      microScoutMinScore: Math.max(base.microScoutMinScore, 52),
      scoutCandidateMinScore: Math.max(base.scoutCandidateMinScore, 45)
    };
  }
  if (route === 'SQUEEZE') {
    return {
      scoutMinScore: Math.max(base.scoutMinScore, 58),
      microScoutMinScore: Math.max(base.microScoutMinScore, 50),
      scoutCandidateMinScore: Math.max(base.scoutCandidateMinScore, 42)
    };
  }
  if (route === 'REVERSAL') {
    return {
      scoutMinScore: Math.max(base.scoutMinScore, 68),
      microScoutMinScore: Math.max(base.microScoutMinScore, 62),
      scoutCandidateMinScore: Math.max(base.scoutCandidateMinScore, 55)
    };
  }

  return base;
}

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

  const route = normalizeRegimeRoute(
    analysis?.marketRegime?.dominantRegime || analysis?.smartMoneyData?.regime,
    analysis?.marketRegime?.executionPolicy?.suggestedRouter
  );
  if (route === 'TREND') {
    return { level: plannedEntry, source: plannedEntry ? 'planned_entry' : 'trend_pullback_or_continuation' };
  }
  if (route === 'REVERSAL') {
    return { level: plannedEntry, source: plannedEntry ? 'planned_entry' : 'sweep_reclaim_or_choch' };
  }
  if (route === 'RANGE') {
    return { level: plannedEntry, source: plannedEntry ? 'planned_entry' : 'range_edge_or_sweep' };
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

function normalizeRegimeRoute(regime = '', router = '') {
  const value = `${regime || ''} ${router || ''}`.toUpperCase();
  if (/TREND|CONTINUATION/.test(value)) return 'TREND';
  if (/REVERSAL|REVERSION|SWEEP_RECLAIM/.test(value)) return 'REVERSAL';
  if (/BREAKOUT|BREAK/.test(value)) return 'BREAKOUT';
  if (/SQUEEZE|COMPRESSION|PRE_BREAKOUT/.test(value)) return 'SQUEEZE';
  if (/RANGE|SIDEWAYS|LOW_EDGE|NO_TRADE/.test(value)) return 'RANGE';
  return 'UNKNOWN';
}

function getRegimeRouteProfile(analysis = {}, previousPlan = null) {
  const tradeType = String(analysis?.tradeContext?.tradeType || previousPlan?.tradeContext?.tradeType || '').toUpperCase();
  const dominantContext = [
    analysis?.marketRegime?.dominantRegime,
    analysis?.marketRegime?.action,
    previousPlan?.thesis?.dominantRegime,
    previousPlan?.thesis?.regimeAction
  ].filter(Boolean).join(' ').toUpperCase();

  if (/REVERSAL/.test(dominantContext)) return REGIME_ROUTE_PROFILES.REVERSAL;
  if (/SQUEEZE|COMPRESSION|PRE_BREAKOUT/.test(dominantContext)) return REGIME_ROUTE_PROFILES.SQUEEZE;
  if (/RANGE|SIDEWAYS|LOW_EDGE|NO_TRADE/.test(dominantContext)) return REGIME_ROUTE_PROFILES.RANGE;
  if (/REVERSAL/.test(tradeType)) return REGIME_ROUTE_PROFILES.REVERSAL;
  if (/CONTINUATION|PULLBACK|REJECTION/.test(tradeType)) return REGIME_ROUTE_PROFILES.TREND;
  if (/BREAKOUT|BREAKDOWN/.test(tradeType)) return REGIME_ROUTE_PROFILES.BREAKOUT;
  if (/SQUEEZE/.test(tradeType)) return REGIME_ROUTE_PROFILES.SQUEEZE;
  if (/RANGE/.test(tradeType)) return REGIME_ROUTE_PROFILES.RANGE;

  const route = normalizeRegimeRoute(
    analysis?.marketRegime?.dominantRegime || previousPlan?.thesis?.dominantRegime || analysis?.smartMoneyData?.regime,
    analysis?.marketRegime?.executionPolicy?.suggestedRouter || previousPlan?.route?.router
  );
  return REGIME_ROUTE_PROFILES[route] || REGIME_ROUTE_PROFILES.UNKNOWN;
}

function getEarlyMovePromotion(analysis = {}, previousPlan = null) {
  const earlyMove = analysis?.earlyMove || {};
  const direction = normalizeSignal(earlyMove.direction);
  const earlyScore = num(earlyMove.score, 0) || 0;
  if (direction !== 'LONG' && direction !== 'SHORT') return null;
  if (earlyMove.shouldWatch !== true && earlyMove.scoutBias !== true) return null;
  if (earlyScore < 72) return null;

  const route = getRegimeRouteProfile(analysis, previousPlan);
  if (route.key === 'REVERSAL') return null;
  if (route.key === 'RANGE' && earlyScore < 82) return null;

  const directionalScore = num(
    analysis?.directionalScores?.selected,
    num(analysis?.scoreComponents?.directionalEdge, 0)
  ) || 0;
  const routeFloor = route.key === 'SQUEEZE' ? 52 : route.key === 'BREAKOUT' ? 54 : 52;
  const routeCap = route.key === 'TREND' ? 58 : route.key === 'SQUEEZE' ? 56 : 60;
  const earlyWeightedScore = Math.round(earlyScore * 0.68);
  const promotedScore = Math.max(
    routeFloor,
    Math.min(routeCap, Math.max(earlyWeightedScore, Math.round(directionalScore)))
  );

  return {
    direction,
    score: promotedScore,
    route,
    reason: 'EARLY_MOVE_RADAR_PROMOTION'
  };
}

function getMovementLifecyclePromotion(analysis = {}, previousPlan = null) {
  const lifecycle = analysis?.movementLifecycle || {};
  const direction = normalizeSignal(lifecycle.direction);
  if (direction !== 'LONG' && direction !== 'SHORT') return null;
  if (lifecycle.shouldWatch !== true && lifecycle.allowsScout !== true) return null;

  const scores = lifecycle.scores || {};
  const lifecycleScore = Math.max(
    num(scores.ignitionScore, 0) || 0,
    num(scores.continuationEntryScore, 0) || 0,
    (num(scores.compressionScore, 0) || 0) * 0.85,
    num(scores.reversalFormationScore, 0) || 0
  );
  const phase = String(lifecycle.phase || '').toUpperCase();
  if (lifecycleScore < 62) return null;
  if (/EXTENDED|EXHAUSTION/.test(phase) || lifecycle.blocksChase === true) return null;

  const route = getRegimeRouteProfile(analysis, previousPlan);
  if (route.key === 'REVERSAL' && phase !== 'REVERSAL_WATCH') return null;
  if (route.key === 'RANGE' && !/COMPRESSION|IGNITION/.test(phase)) return null;

  const directionalScore = num(
    analysis?.directionalScores?.selected,
    num(analysis?.scoreComponents?.directionalEdge, 0)
  ) || 0;
  const routeFloor = route.key === 'SQUEEZE' ? 50 : route.key === 'BREAKOUT' ? 52 : route.key === 'REVERSAL' ? 55 : 50;
  const routeCap = route.key === 'TREND' ? 60 : route.key === 'SQUEEZE' ? 58 : route.key === 'REVERSAL' ? 64 : 60;
  const promotedScore = Math.max(
    routeFloor,
    Math.min(routeCap, Math.max(Math.round(lifecycleScore * 0.7), Math.round(directionalScore)))
  );

  return {
    direction,
    score: promotedScore,
    route,
    reason: 'MOVEMENT_LIFECYCLE_RADAR_PROMOTION',
    phase,
    lifecycleScore: Math.round(lifecycleScore)
  };
}

function getReversalFormationPromotion(analysis = {}) {
  const module = analysis?.marketRegime?.modules?.reversal;
  const turningPoint = module?.metadata?.turningPoint;
  const direction = normalizeSignal(module?.direction);
  if (
    turningPoint?.forming !== true ||
    (direction !== 'LONG' && direction !== 'SHORT') ||
    String(module?.status || '').toUpperCase() === 'INVALID'
  ) {
    return null;
  }

  const moduleScore = Math.round((num(module?.score, 0) || 0) * 10);
  if (moduleScore < 55) return null;

  return {
    direction,
    score: Math.min(moduleScore, 64),
    route: REGIME_ROUTE_PROFILES.REVERSAL,
    reason: 'REVERSAL_FORMING_WATCH'
  };
}

function getWatcherPromotion(analysis = {}, previousPlan = null) {
  return getReversalFormationPromotion(analysis) ||
    getMovementLifecyclePromotion(analysis, previousPlan) ||
    getEarlyMovePromotion(analysis, previousPlan);
}

function resolveWatcherDirection(analysis = {}, previousPlan = null, allowObservationalPromotion = true) {
  const directSignal = normalizeSignal(analysis.rawSignal || analysis.signal);
  if (directSignal !== 'NO_TRADE') return directSignal;
  const promotion = allowObservationalPromotion ? getWatcherPromotion(analysis, previousPlan) : null;
  if (promotion?.direction) return promotion.direction;
  return allowObservationalPromotion ? normalizeSignal(previousPlan?.direction) : 'NO_TRADE';
}

function resolveWatcherScore(analysis = {}, previousPlan = null, allowObservationalPromotion = true) {
  const baseScore = num(analysis.score100, num(analysis.confidenceScore, 0)) || 0;
  const promotion = allowObservationalPromotion ? getWatcherPromotion(analysis, previousPlan) : null;
  return promotion?.score ? Math.max(baseScore, promotion.score) : baseScore;
}

function buildRouteEvidence(analysis = {}, previousPlan = null, direction = 'NO_TRADE', allowObservationalPromotion = true) {
  const route = getRegimeRouteProfile(analysis, previousPlan);
  const genericScore = num(analysis.score100, num(analysis.confidenceScore, 0)) || 0;
  const promotion = allowObservationalPromotion ? getWatcherPromotion(analysis, previousPlan) : null;
  const promotionScore = num(promotion?.score, 0) || 0;
  const moduleKey = {
    TREND: 'trend',
    BREAKOUT: 'breakout',
    SQUEEZE: 'squeeze',
    REVERSAL: 'reversal',
    RANGE: 'range'
  }[route.key] || null;
  const module = moduleKey ? analysis?.marketRegime?.modules?.[moduleKey] : null;
  const moduleDirection = normalizeSignal(module?.direction);
  const moduleScore = module ? Math.round((num(module.score, 0) || 0) * 10) : 0;
  const canPreserveOpportunity = ['TREND', 'BREAKOUT', 'SQUEEZE'].includes(route.key) &&
    String(module?.status || '').toUpperCase() === 'VALID' &&
    direction !== 'NO_TRADE' &&
    moduleDirection === direction;
  const canWatchFormingReversal = route.key === 'REVERSAL' &&
    module?.metadata?.turningPoint?.forming === true &&
    String(module?.status || '').toUpperCase() !== 'INVALID' &&
    direction !== 'NO_TRADE' &&
    moduleDirection === direction;
  // Um modulo forte pode salvar o acompanhamento no Radar; nunca cria ordem sozinho.
  const dedicatedOpportunityScore = canPreserveOpportunity || canWatchFormingReversal ? Math.min(moduleScore, 64) : 0;
  const opportunityScore = Math.max(genericScore, promotionScore, dedicatedOpportunityScore);

  return {
    route: route.key,
    genericScore,
    earlyMoveScore: num(analysis?.earlyMove?.score, null),
    movementLifecycleScore: Math.max(
      num(analysis?.movementLifecycle?.scores?.ignitionScore, 0) || 0,
      num(analysis?.movementLifecycle?.scores?.continuationEntryScore, 0) || 0,
      num(analysis?.movementLifecycle?.scores?.reversalFormationScore, 0) || 0
    ),
    movementLifecyclePhase: analysis?.movementLifecycle?.phase || null,
    promotionScore,
    moduleKey,
    moduleStatus: module?.status || null,
    moduleDirection,
    moduleScore,
    dedicatedOpportunityScore,
    watchReason: promotion?.reason || null,
    opportunityScore,
    preservedByRoute: dedicatedOpportunityScore > Math.max(genericScore, promotionScore)
  };
}

function regimeFilterPassed(analysis = {}, moduleKey, names = []) {
  const module = analysis?.marketRegime?.modules?.[moduleKey];
  return Array.isArray(module?.filters) &&
    module.filters.some(filter => names.includes(filter?.name) && filter.passed === true);
}

function hasRouteTriggerContext({
  analysis,
  route,
  direction,
  price,
  breakInfo,
  patternConfirmed,
  plannedEntryAccepted,
  entryStageReady,
  timingScore,
  entryTiming
}) {
  const structuralBreak = isDirectionallyBroken(direction, price, breakInfo.level);
  const sweeps = analysis?.smartMoneyData?.liquiditySweeps || [];
  const routeKey = route?.key || 'UNKNOWN';
  const entryTimingPhase = String(entryTiming?.phase || '').toUpperCase();
  const earlyContinuationTiming = entryTimingPhase === 'EARLY_CONTINUATION_SCOUT';
  const idealPullbackTiming = entryTimingPhase === 'IDEAL_PULLBACK_ENTRY';

  if (patternConfirmed || plannedEntryAccepted) {
    return { confirmed: true, reason: 'planned_or_pattern_level_confirmed', structuralBreak };
  }

  if (routeKey === 'TREND') {
    const trendContext = regimeFilterPassed(analysis, 'trend', [
      'healthy_pullback_or_impulse',
      'bos_confirmed',
      'continuation_candle',
      'continuation_candlestick_pattern',
      'ema_stack',
      'macd_favorable'
    ]) || analysis?.smartMoneyData?.bosDetected === true;
    const confirmed = entryStageReady || earlyContinuationTiming || idealPullbackTiming || (trendContext && timingScore >= 45) || timingScore >= 55;
    return { confirmed, reason: confirmed ? 'trend_pullback_or_continuation_context' : 'trend_waiting_pullback_or_timing', structuralBreak };
  }

  if (routeKey === 'REVERSAL') {
    const reversalContext = regimeFilterPassed(analysis, 'reversal', [
      'liquidity_sweep',
      'choch',
      'wick_rejection',
      'candlestick_reversal'
    ]) || analysis?.smartMoneyData?.chochDetected === true || sweeps.length > 0;
    const confirmed = entryStageReady || (reversalContext && timingScore >= 45);
    return { confirmed, reason: confirmed ? 'reversal_sweep_reclaim_or_choch_context' : 'reversal_waiting_sweep_reclaim', structuralBreak };
  }

  if (routeKey === 'BREAKOUT') {
    const confirmed = entryStageReady || structuralBreak || regimeFilterPassed(analysis, 'breakout', [
      'structure_break',
      'body_acceptance_outside_range',
      'bos'
    ]);
    return { confirmed, reason: confirmed ? 'breakout_level_engaged' : 'breakout_waiting_level_break', structuralBreak };
  }

  if (routeKey === 'SQUEEZE') {
    const confirmed = structuralBreak || regimeFilterPassed(analysis, 'breakout', [
      'structure_break',
      'body_acceptance_outside_range'
    ]);
    return { confirmed, reason: confirmed ? 'squeeze_expansion_started' : 'squeeze_waiting_expansion', structuralBreak };
  }

  if (routeKey === 'RANGE') {
    const confirmed = hasRangeScoutLocation(analysis, null) || entryStageReady;
    return { confirmed, reason: confirmed ? 'range_edge_or_sweep_context' : 'range_waiting_edge_or_sweep', structuralBreak };
  }

  return {
    confirmed: entryStageReady || structuralBreak,
    reason: entryStageReady || structuralBreak ? 'generic_entry_context' : 'generic_waiting_acceptance',
    structuralBreak
  };
}

function getInvalidation({ analysis, direction, pattern }) {
  if (analysis?.marketRegime?.action === 'WATCH_REVERSAL_FORMING') {
    return { level: null, source: 'turning_point_wait_confirmation' };
  }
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
  const orderFlow = analysis?.institutionalFlow?.orderFlow || {};
  const cvd = usableCvdEvidence(analysis?.institutionalFlow?.realCvd, {
    now: analysis.asOfTime ?? Date.now(),
    allowFuturesContext: analysis?.institutionalFlow?.realCvd?.contextOnly === true,
    ...(analysis.analysisIdentity || {})
  });
  const reasons = [
    ...(Array.isArray(analysis.scoreBreakdown) ? analysis.scoreBreakdown : []),
    ...(Array.isArray(analysis.scoreCalibration?.caps) ? analysis.scoreCalibration.caps : []),
  ].map(item => String(item?.reason || item?.name || item));
  // Text is diagnostic, never proof of a current flow measurement.
  const reasonHasVolume = reasons.some(reason => /volume/i.test(reason) && !/ausente|indispon|proxy|sem confirm/i.test(reason));

  return {
    confirmed: flowScore >= 50 || dirFlowScore >= 5 || orderFlow.available === true || cvd !== null,
    flowScore,
    dirFlowScore,
    orderFlowAvailable: orderFlow.available === true || cvd !== null,
    reasonHasVolume,
  };
}

function hasHardScoutBlocker(blockers = []) {
  return blockers.some(blocker => {
    const upper = String(blocker || '').toUpperCase();
    return HARD_SCOUT_BLOCKERS.some(hard => upper.includes(hard));
  });
}

function getMicroScoutSoftBlockers(blockers = []) {
  return blockers.filter(blocker => {
    const upper = String(blocker || '').toUpperCase();
    return MICRO_SCOUT_SOFT_BLOCKERS.some(soft => upper.includes(soft));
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

function hasTrendScoutQuality(analysis = {}) {
  if (
    analysis?.smartMoneyData?.bosDetected === true ||
    analysis?.earlyMove?.scoutBias === true ||
    analysis?.movementLifecycle?.allowsScout === true
  ) return true;
  const trendModule = analysis?.marketRegime?.modules?.trend;
  return Array.isArray(trendModule?.filters) && trendModule.filters.some(filter =>
    filter?.passed === true &&
    [
      'healthy_pullback_or_impulse',
      'bos_confirmed',
      'continuation_candle',
      'continuation_candlestick_pattern',
      'ema_stack',
      'macd_favorable',
      'volume_growing'
    ].includes(filter?.name)
  );
}

function hasHighManipulationRisk(analysis = {}) {
  const vector = analysis?.marketRegime?.scoreVector || {};
  const fakeoutRisk = num(vector.fakeoutRisk, 0) || 0;
  const manipulationScore = num(vector.manipulationScore, 0) || 0;
  return fakeoutRisk >= 7 || manipulationScore >= 7;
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
  operationalTarget,
  timingScore,
  brokeLevel,
  acceptedWithoutPattern,
  retestConfirmed,
  directAcceptance,
  options
}) {
  const route = getRegimeRouteProfile(analysis);
  const thresholds = resolveRegimeScoutThresholds(route.key, {
    scoutMinScore: num(options.scoutMinScore, DEFAULT_SCOUT_MIN_SCORE) || DEFAULT_SCOUT_MIN_SCORE,
    microScoutMinScore: num(options.microScoutMinScore, DEFAULT_MICRO_SCOUT_MIN_SCORE) || DEFAULT_MICRO_SCOUT_MIN_SCORE,
    scoutCandidateMinScore: num(options.scoutCandidateMinScore, DEFAULT_SCOUT_CANDIDATE_MIN_SCORE) || DEFAULT_SCOUT_CANDIDATE_MIN_SCORE
  });
  const scoutMinScore = thresholds.scoutMinScore;
  const microScoutMinScore = thresholds.microScoutMinScore;
  const configuredScoutMax = num(options.scoutMaxScore, Math.max(DEFAULT_SCOUT_MAX_SCORE, alphaEntryScore - 1));
  const scoutMaxScore = Math.max(scoutMinScore, configuredScoutMax || DEFAULT_SCOUT_MAX_SCORE);
  const riskAdjustedSize = num(analysis?.riskAdjustment?.positionSizeMultiplier, null);
  const softBlockers = getMicroScoutSoftBlockers(blockers);
  const microEligibleRoute = ['TREND', 'BREAKOUT', 'SQUEEZE'].includes(route.key);
  const regime = getRegimeName(analysis);
  const entryTiming = analysis?.entryTiming || {};
  const entryTimingPhase = String(entryTiming.phase || '').toUpperCase();
  const entryTimingAction = String(entryTiming.action || '').toUpperCase();
  const earlyContinuationTiming = entryTimingPhase === 'EARLY_CONTINUATION_SCOUT';
  const slightlyLateTiming = entryTimingPhase === 'SLIGHTLY_LATE_REDUCED_SIZE' || entryTimingAction === 'SCOUT_ONLY';
  const waitPullbackTiming = entryTiming.blocked === true || entryTimingAction === 'WAIT_PULLBACK';
  const reversalWaitTiming = entryTimingPhase === 'REVERSAL_WAIT_CONFIRMATION';
  const reasons = [];
  const denied = [];
  const hardScoutBlocked = hasHardScoutBlocker(blockers);
  if (options.requirePullbackForSlightlyLateScout === true && slightlyLateTiming) {
    denied.push('SLIGHTLY_LATE_WAIT_PULLBACK_RECHECK');
  }
  const earlyMoveScoutContext = analysis?.earlyMove?.scoutBias === true &&
    /TREND|BREAKOUT|SQUEEZE/.test(regime) &&
    timingScore >= 45;
  const lifecycleScoutContext = analysis?.movementLifecycle?.allowsScout === true &&
    analysis?.movementLifecycle?.direction === direction &&
    /TREND|BREAKOUT|SQUEEZE/.test(regime) &&
    timingScore >= 42 &&
    !analysis?.movementLifecycle?.blocksChase;
  const smallProfitScoutContext = microEligibleRoute &&
    !hasHighManipulationRisk(analysis) &&
    !waitPullbackTiming &&
    (
      earlyMoveScoutContext ||
      lifecycleScoutContext ||
      earlyContinuationTiming ||
      brokeLevel ||
      acceptedWithoutPattern ||
      directAcceptance ||
      retestConfirmed ||
      (route.key === 'TREND' && hasTrendScoutQuality(analysis) && timingScore >= 42) ||
      (route.key === 'BREAKOUT' && brokeLevel && timingScore >= 42)
    );
  const microContext = microEligibleRoute &&
    (
      earlyContinuationTiming ||
      brokeLevel ||
      acceptedWithoutPattern ||
      retestConfirmed ||
      directAcceptance ||
      timingScore >= 50 ||
      earlyMoveScoutContext ||
      lifecycleScoutContext ||
      smallProfitScoutContext ||
      (timingScore >= 45 && volume.flowScore >= 45)
    );
  const useMicroScout = score >= microScoutMinScore &&
    (score < scoutMinScore || (earlyContinuationTiming && score <= scoutMinScore + 4) || softBlockers.length > 0) &&
    microContext &&
    !hardScoutBlocked;
  const sizeMultiplier = useMicroScout
    ? Math.min(
        0.2,
        Math.max(
          0.1,
          riskAdjustedSize ?? num(options.microScoutSizeMultiplier, DEFAULT_MICRO_SCOUT_SIZE_MULTIPLIER) ?? DEFAULT_MICRO_SCOUT_SIZE_MULTIPLIER
        )
      )
    : Math.min(
        0.5,
        Math.max(
          0.1,
          riskAdjustedSize ?? num(entryTiming.sizeMultiplierCap, null) ?? num(options.scoutSizeMultiplier, DEFAULT_SCOUT_SIZE_MULTIPLIER) ?? DEFAULT_SCOUT_SIZE_MULTIPLIER
        )
      );
  const cappedSizeMultiplier = num(entryTiming.sizeMultiplierCap, null);
  const finalSizeMultiplier = cappedSizeMultiplier !== null && cappedSizeMultiplier > 0
    ? Math.min(sizeMultiplier, cappedSizeMultiplier)
    : sizeMultiplier;

  if (direction !== 'LONG' && direction !== 'SHORT') denied.push('NO_DIRECTIONAL_THESIS');
  if (score < scoutMinScore && !useMicroScout) denied.push(`SCORE_BELOW_SCOUT_${scoutMinScore}`);
  if (score > scoutMaxScore && analysis?.isExecutable === true) denied.push('FULL_ENTRY_SCORE_RANGE');
  if (pattern && pattern.confirmed !== true) denied.push('PATTERN_NOT_CONFIRMED_FOR_SCOUT');
  if (pattern && pattern.confirmed === true && pattern.tradable !== true) denied.push('PATTERN_NOT_TRADABLE_FOR_SCOUT');
  if (hardScoutBlocked) denied.push('HARD_SCOUT_BLOCKER');
  if (waitPullbackTiming) denied.push('ENTRY_TOO_LATE_WAIT_PULLBACK');
  if (route.key === 'REVERSAL' && reversalWaitTiming) denied.push('REVERSAL_WAIT_CONFIRMATION');
  if (/CHOP/.test(regime)) denied.push('CHOP_BLOCKED_FOR_SCOUT');
  if (/SQUEEZE/.test(regime) && !brokeLevel) denied.push('SQUEEZE_WAIT_EXPANSION');
  if (/RANGE/.test(regime) && !hasRangeScoutLocation(analysis, pattern)) denied.push('RANGE_NEEDS_EXTREME_OR_SWEEP');
  if (route.key === 'TREND' && score < 68 && !hasTrendScoutQuality(analysis)) denied.push('TREND_SCOUT_NEEDS_STRUCTURE_OR_EARLY_MOVE');
  if (route.key === 'TREND' && hasHighManipulationRisk(analysis) && !retestConfirmed && !directAcceptance) {
    denied.push('MANIPULATION_RISK_SCOUT_BLOCKED');
  }

  const triggerContext = brokeLevel ||
    acceptedWithoutPattern ||
    retestConfirmed ||
    directAcceptance ||
    earlyContinuationTiming ||
    smallProfitScoutContext ||
    timingScore >= 55 ||
    earlyMoveScoutContext ||
    lifecycleScoutContext ||
    (useMicroScout && microContext);
  if (!triggerContext) denied.push('SCOUT_NEEDS_TRIGGER_CONTEXT');

  const isHunter = options.operationalMode === 'HUNTER_STANDARD';
  const hunterRrOk = isHunter && (volume?.flowScore >= 50 || volume?.dirFlowScore >= 4) && !/CHOP|RANGE/.test(regime) && rr >= 0.8;
  const rrGoodEnoughForScout = rr >= 1.0 || operationalTarget === true || hunterRrOk;
  const rrGoodEnoughForMicro = useMicroScout && microEligibleRoute && (
    rr >= (smallProfitScoutContext ? 0.45 : 0.5) ||
    operationalTarget === true ||
    hunterRrOk
  );
  if (!rrGoodEnoughForScout && !rrGoodEnoughForMicro) denied.push('SCOUT_RR_TOO_LOW');

  if (volume.confirmed) reasons.push('volume_or_flow_supports_scout');
  if (timingScore >= 55) reasons.push('timing_clean_enough_for_scout');
  for (const reason of analysis?.riskAdjustment?.reasons || []) reasons.push(reason);
  if (brokeLevel) reasons.push('key_level_engaged');
  if (retestConfirmed || directAcceptance) reasons.push('acceptance_or_retest_present');
  if (earlyMoveScoutContext) reasons.push('early_move_scout_context');
  if (lifecycleScoutContext) reasons.push('movement_lifecycle_scout_context');
  if (earlyContinuationTiming) reasons.push('early_continuation_scout_timing');
  if (smallProfitScoutContext) reasons.push('small_profit_micro_scout_context');
  if (slightlyLateTiming) reasons.push('entry_slightly_late_reduced_size');
  if (/TREND|BREAKOUT|REVERSAL/.test(regime)) reasons.push(`regime_${regime.toLowerCase()}_allows_scout`);
  if (/RANGE/.test(regime) && hasRangeScoutLocation(analysis, pattern)) reasons.push('range_extreme_or_sweep_context');
  if (useMicroScout) reasons.push('MICRO_SCOUT_SMALL_SIZE');
  if (softBlockers.length > 0 && useMicroScout) reasons.push('SOFT_BLOCKERS_REDUCED_TO_MICRO_SCOUT');

  const ready = denied.length === 0;
  return {
    enabled: true,
    ready,
    tier: useMicroScout ? 'MICRO' : 'STANDARD',
    minScore: useMicroScout ? microScoutMinScore : scoutMinScore,
    standardMinScore: scoutMinScore,
    microMinScore: microScoutMinScore,
    maxScore: scoutMaxScore,
    sizeMultiplier: finalSizeMultiplier,
    label: useMicroScout ? 'MICRO_SCOUT' : 'SCOUT',
    allowMathematicalTarget: useMicroScout,
    softBlockers,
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
  operationalTarget,
  timingScore,
  breakInfo,
  invalidated,
  scout,
  options
}) {
  const route = getRegimeRouteProfile(analysis);
  const thresholds = resolveRegimeScoutThresholds(route.key, {
    scoutMinScore: num(options.scoutMinScore, DEFAULT_SCOUT_MIN_SCORE) || DEFAULT_SCOUT_MIN_SCORE,
    microScoutMinScore: num(options.microScoutMinScore, DEFAULT_MICRO_SCOUT_MIN_SCORE) || DEFAULT_MICRO_SCOUT_MIN_SCORE,
    scoutCandidateMinScore: num(options.scoutCandidateMinScore, num(options.radarMinScore, DEFAULT_SCOUT_CANDIDATE_MIN_SCORE)) || DEFAULT_SCOUT_CANDIDATE_MIN_SCORE
  });
  const candidateMinScore = thresholds.scoutCandidateMinScore;
  const scoutMinScore = thresholds.scoutMinScore;
  const regime = getRegimeName(analysis);
  const reasons = [];
  const denied = [];

  if (direction !== 'LONG' && direction !== 'SHORT') denied.push('NO_DIRECTIONAL_THESIS');
  if (score < candidateMinScore) denied.push(`SCORE_BELOW_SCOUT_CANDIDATE_${candidateMinScore}`);
  if (invalidated) denied.push('THESIS_INVALIDATED');
  if (hasHardScoutBlocker(blockers)) denied.push('HARD_SCOUT_BLOCKER');
  if (/CHOP/.test(regime)) denied.push('CHOP_BLOCKED_FOR_CANDIDATE');

  const hasCandidateContext = analysis.prefilterScoutCandidate === true ||
    analysis?.earlyMove?.shouldWatch === true ||
    pattern ||
    breakInfo?.level ||
    volume.flowScore >= 35 ||
    timingScore >= 40 ||
    operationalTarget === true ||
    /TREND|BREAKOUT|REVERSAL|SQUEEZE|RANGE/.test(regime);
  if (!hasCandidateContext) denied.push('NO_EARLY_EDGE_CONTEXT');

  if (analysis.prefilterScoutCandidate === true) reasons.push('prefilter_marked_watch_candidate');
  if (analysis?.earlyMove?.shouldWatch === true) reasons.push('early_move_watch_candidate');
  if (analysis?.marketRegime?.action === 'WATCH_REVERSAL_FORMING') reasons.push('REVERSAL_FORMING_WATCH');
  if (pattern) reasons.push(`pattern_${String(pattern.name || 'detected').toLowerCase().replace(/\s+/g, '_')}_watch`);
  if (breakInfo?.level) reasons.push('key_level_nearby');
  if (volume.flowScore >= 35) reasons.push('partial_flow_context');
  if (timingScore >= 40) reasons.push('timing_watchable');
  if (structuralTarget) reasons.push('structural_target_visible');
  else if (operationalTarget) reasons.push('qualified_operational_target_visible');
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
  const routeText = context.route?.label ? ` (${context.route.label})` : '';
  const map = {
    [STATES.WATCHING]: `Tese ${directionText} em observacao${routeText}. Aguardando vantagem estatistica mais clara.`,
    [STATES.WAIT_BREAK]: `Aguardando rompimento do nivel-chave${levelText}.`,
    [STATES.WAIT_PULLBACK]: `Tese preservada. Aguardando retorno a zona operacional antes de procurar retomada.`,
    [STATES.WAIT_PATTERN_CONFIRMATION]: `Padrao${patternText} ainda em formacao. Aguardando confirmacao do rompimento.`,
    [STATES.WAIT_RETEST]: `Rompimento detectado${patternText}. Aguardando reteste/rejeicao do nivel.`,
    [STATES.WAIT_ACCEPTANCE]: `Aguardando candle de aceitacao direta ou microestrutura sustentando o rompimento.`,
    [STATES.WAIT_VOLUME]: `Preco entregou o gatilho, mas ainda falta volume/fluxo para validar entrada.`,
    [STATES.WAIT_RR]: `Gatilho tecnico existe, mas RR/alvo estrutural ainda nao compensa.`,
    [STATES.WAIT_SCORE_RECOVERY]: `Tese perdeu score no recheck rapido. Mantendo no radar para confirmar se foi ruido ou perda real de contexto.`,
    [STATES.SCOUT_CANDIDATE]: `Candidato a scout ${directionText}${routeText}: oportunidade nascendo, ainda sem gatilho para entrada pequena.`,
    [STATES.SCOUT_READY]: `Scout ${directionText} liberado${routeText}: tese boa o suficiente para entrada pequena, sem tamanho cheio.`,
    [STATES.READY_TO_EXECUTE]: `Plano pronto: nivel confirmado, fluxo valido e RR aceitavel.`,
    [STATES.CONTEXT_BLOCKED]: `Setup bloqueado por guarda/contexto: ${context.blockers[0] || 'bloqueio operacional'}.`,
    [STATES.INVALIDATED]: `Tese invalidada. O preco rompeu a invalidacao antes da entrada.`,
  };
  return map[state] || 'Aguardando leitura operacional.';
}

export function buildExecutionWatcherDecision(analysis = {}, previousPlan = null, options = {}) {
  const decisionTimeMs = Number(options.decisionTime ?? analysis?.timestamp);
  const clockMs = Number.isFinite(decisionTimeMs) && decisionTimeMs > 0 ? decisionTimeMs : Date.now();
  const clockIso = new Date(clockMs).toISOString();
  const pullbackWatchTtlMs = Math.max(60 * 60 * 1000, Number(options.pullbackWatchTtlMs || 4 * 60 * 60 * 1000));
  const isHunter = options.operationalMode === 'HUNTER_STANDARD';
  const alphaScoreDefault = isHunter ? 75 : 85;
  const scoutDefault = isHunter ? 55 : 62;
  const microDefault = isHunter ? 48 : 55;
  
  const allowObservationalPromotion = options.allowObservationalPromotion !== false;
  const direction = resolveWatcherDirection(analysis, previousPlan, allowObservationalPromotion);
  const price = currentPriceOf(analysis);
  const routeEvidence = buildRouteEvidence(analysis, previousPlan, direction, allowObservationalPromotion);
  const score = routeEvidence.opportunityScore || resolveWatcherScore(analysis, previousPlan, allowObservationalPromotion);
  const scoutExecutionScore = Math.max(routeEvidence.genericScore, routeEvidence.promotionScore);
  const alphaEntryScore = num(options.alphaEntryScore, alphaScoreDefault) || alphaScoreDefault;
  options.scoutMinScore = num(options.scoutMinScore, scoutDefault) || scoutDefault;
  options.microScoutMinScore = num(options.microScoutMinScore, microDefault) || microDefault;
  
  const route = getRegimeRouteProfile(analysis, previousPlan);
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
  const timingScore = num(analysis?.executionQuality?.timingScore, 0) || 0;
  const entryTiming = analysis?.entryTiming || previousPlan?.entryTiming || null;
  const entryTimingPhase = String(entryTiming?.phase || '').toUpperCase();
  const entryTimingAction = String(entryTiming?.action || '').toUpperCase();
  const previousWaitPullback = previousPlan?.state === STATES.WAIT_PULLBACK;
  const previousPullbackRequestedMs = Date.parse(previousPlan?.pullbackWatch?.requestedAt || '');
  const previousPullbackExpired = previousWaitPullback && Number.isFinite(previousPullbackRequestedMs)
    ? clockMs - previousPullbackRequestedMs > pullbackWatchTtlMs
    : false;
  const waitPullbackRequested = entryTimingAction === 'WAIT_PULLBACK' || (
    previousWaitPullback && !previousPullbackExpired && ['', 'WAIT', 'NO_DIRECTION', 'NO_TRADE'].includes(entryTimingAction)
  );
  const requirePullbackRecheck = options.requirePullbackForSlightlyLateScout === true && (
    entryTimingPhase === 'SLIGHTLY_LATE_REDUCED_SIZE' || entryTimingAction === 'SCOUT_ONLY'
  );
  const routeTrigger = hasRouteTriggerContext({
    analysis,
    route,
    direction,
    price,
    breakInfo,
    patternConfirmed,
    plannedEntryAccepted,
    entryStageReady,
    timingScore,
    entryTiming
  });
  const brokeLevel = routeTrigger.confirmed === true;
  const retestConfirmed = pattern?.lifecycle?.retestConfirmed === true;
  const directAcceptance = pattern?.lifecycle?.directAcceptance === true;
  const acceptedWithoutPattern = !hasPattern && brokeLevel && (timingScore >= 45 || entryStageReady || ['TREND', 'REVERSAL', 'RANGE'].includes(route.key));
  const volume = hasVolumeConfirmation(analysis, direction);
  const rr = parseRiskReward(analysis?.tradeStrategy?.riskReward);
  const structuralTarget = analysis?.tradeStrategy?.hasStructuralTarget === true
    || analysis?.tradeStrategy?.hasStructuralTP1 === true
    || analysis?.hasStructuralTarget === true;
  const operationalTarget = structuralTarget
    || analysis?.tradeStrategy?.hasOperationalTarget === true
    || analysis?.hasOperationalTarget === true
    || analysis?.tradeStrategy?.qualifiedSetupAwareTP === true
    || analysis?.tradeStrategy?.qualifiedMathematicalTP === true;
  const rrOk = rr >= 1.4 && operationalTarget;
  const invalidated = direction !== 'NO_TRADE' && (
    patternState === 'INVALIDATED' ||
    isDirectionallyInvalidated(direction, price, invalidationInfo.level)
  );

  let state = STATES.WATCHING;
  const reasons = [];
  let scout = null;
  let scoutCandidate = null;

  if (routeEvidence.preservedByRoute) reasons.push('ROUTE_SCORE_PRESERVED_FOR_RADAR');

  if (direction === 'NO_TRADE') {
    state = STATES.WATCHING;
    reasons.push('NO_DIRECTIONAL_THESIS');
  } else if (invalidated) {
    state = STATES.INVALIDATED;
    reasons.push('THESIS_INVALIDATED');
  } else if (requirePullbackRecheck) {
    state = STATES.WAIT_RETEST;
    reasons.push('SLIGHTLY_LATE_WAIT_PULLBACK_RECHECK');
  } else if (waitPullbackRequested) {
    state = STATES.WAIT_PULLBACK;
    reasons.push(entryTimingPhase === 'EARLY_CONTINUATION_WAIT_PULLBACK'
      ? 'ENTRY_NEEDS_PULLBACK_OR_VWAP_HOLD'
      : 'ENTRY_TOO_LATE_WAIT_PULLBACK');
  } else if (blockers.length > 0) {
    scout = buildScoutDecision({
      analysis,
      direction,
      score: scoutExecutionScore,
      alphaEntryScore,
      pattern,
      blockers,
      volume,
      rr,
      structuralTarget,
      operationalTarget,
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
      score: scoutExecutionScore,
      alphaEntryScore,
      pattern,
      blockers,
      volume,
      rr,
      structuralTarget,
      operationalTarget,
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
      score: scoutExecutionScore,
      alphaEntryScore,
      pattern,
      blockers,
      volume,
      rr,
      structuralTarget,
      operationalTarget,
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
      reasons.push(!operationalTarget ? 'OPERATIONAL_TARGET_REQUIRED' : 'RISK_REWARD_TOO_LOW');
    }
  } else if (analysis.isExecutable === true && scoutExecutionScore >= alphaEntryScore) {
    state = STATES.READY_TO_EXECUTE;
    reasons.push('EXECUTION_PLAN_READY');
  } else {
    scout = buildScoutDecision({
      analysis,
      direction,
      score: scoutExecutionScore,
      alphaEntryScore,
      pattern,
      blockers,
      volume,
      rr,
      structuralTarget,
      operationalTarget,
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
      score: scoutExecutionScore,
      alphaEntryScore,
      pattern,
      blockers,
      volume,
      rr,
      structuralTarget,
      operationalTarget,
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
    operationalTarget,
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
    route,
  };
  const entryTimingPresentation = buildEntryTimingPresentation(entryTiming);

  return {
    version: 'execution-watcher-v1',
    readinessIsIntentOnly: true,
    requiredAuthority: 'FINAL_EXECUTION_DECISION_AFTER_TRIGGER',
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
    decisionAuthority: {
      source: 'OFFICIAL_ANALYSIS',
      observationalPromotionAllowed: allowObservationalPromotion,
      observationCanExecute: false
    },
    score,
    executionScore: scoutExecutionScore,
    routeEvidence,
    alphaEntryScore,
    createdAt: previousPlan?.createdAt || clockIso,
    updatedAt: clockIso,
    thesis: {
      setupType: analysis.setupType || analysis.smartMoneyData?.setupType || null,
      signalStage: analysis.signalStage || null,
      dominantRegime: analysis.marketRegime?.dominantRegime || null,
      regimeAction: analysis.marketRegime?.action || null,
    },
    entryTiming,
    entryTimingPresentation,
    pullbackWatch: state === STATES.WAIT_PULLBACK || previousPlan?.pullbackWatch
      ? {
          requestedAt: previousPullbackExpired || !previousPlan?.pullbackWatch?.requestedAt
            ? clockIso
            : previousPlan.pullbackWatch.requestedAt,
          lastCheckedAt: clockIso,
          targetPrice: num(
            previousPlan?.pullbackWatch?.targetPrice,
            num(analysis.entryPrice, num(analysis.tradeStrategy?.plannedEntry, null))
          ),
          invalidation: num(previousPlan?.pullbackWatch?.invalidation, invalidationInfo.level),
          currentPrice: price,
          status: state === STATES.WAIT_PULLBACK
            ? 'WAITING'
            : previousPullbackExpired
              ? 'EXPIRED'
              : 'RECHECKED',
          expiresAt: new Date((previousPullbackExpired || !Number.isFinite(previousPullbackRequestedMs)
            ? clockMs
            : previousPullbackRequestedMs) + pullbackWatchTtlMs).toISOString()
        }
      : null,
    tradeContext: analysis.tradeContext || previousPlan?.tradeContext || null,
    route,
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
      entryTimingPhase: entryTiming?.phase || null,
      entryTimingAction: entryTiming?.action || null,
      entryTimingTag: entryTimingPresentation?.tag || null,
      entryTimingLabel: entryTimingPresentation?.label || null,
      blockers,
      route: route.key,
      routeLabel: route.label,
      routeWatchFor: route.watchFor,
      routeTriggerConfirmed: routeTrigger.confirmed,
      routeTriggerReason: routeTrigger.reason,
      structuralBreak: routeTrigger.structuralBreak,
      genericScore: routeEvidence.genericScore,
      scoutExecutionScore,
      routeModuleScore: routeEvidence.moduleScore,
      routeOpportunityScore: routeEvidence.opportunityScore,
      routePreservedOpportunity: routeEvidence.preservedByRoute,
    },
    reasons,
    displayReasons: translateReasonList(reasons),
    nextAction: buildSummary(state, context),
    summary: buildSummary(state, context),
  };
}

export { STATES as EXECUTION_WATCHER_STATES };
