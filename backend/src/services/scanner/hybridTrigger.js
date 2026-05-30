import { translateDecisionReason, translateReasonList } from './reasonTranslator.js';

const WATCHER_PHASE = 'watcher';
const TRIGGER_PHASE = 'trigger';
const DEFAULT_ALPHA_ENTRY_SCORE = 85;
const DEFAULT_STRICT_TIMING_MIN_SCORE = 60;
const DEFAULT_STRICT_MTF_OPPOSING_LIMIT = 35;
const DEFAULT_STRICT_TRIGGER_SCORE_MIN = 75;
const DEFAULT_SCOUT_TRIGGER_SCORE_MIN = 55;

const REGIME = {
  TREND: 'TREND',
  REVERSAL: 'REVERSAL',
  BREAKOUT: 'BREAKOUT',
  SQUEEZE: 'SQUEEZE',
  RANGE: 'RANGE',
  UNKNOWN: 'UNKNOWN',
};

function normalizeSignal(signal) {
  const upper = String(signal || '').toUpperCase();
  if (upper === 'LONG' || upper === 'SHORT') return upper;
  return 'NO_TRADE';
}

function resolveTriggerSignal(result = {}, radarEntry = {}, executionPlan = null) {
  const direct = normalizeSignal(result.rawSignal || result.signal);
  if (direct !== 'NO_TRADE') return direct;
  const planDirection = normalizeSignal(executionPlan?.direction);
  if (planDirection !== 'NO_TRADE') return planDirection;
  const radarDirection = normalizeSignal(radarEntry.signal);
  if (radarDirection !== 'NO_TRADE') return radarDirection;
  const earlyMoveDirection = result.earlyMove?.shouldWatch === true || result.earlyMove?.scoutBias === true
    ? normalizeSignal(result.earlyMove?.direction)
    : 'NO_TRADE';
  return earlyMoveDirection;
}

function normalizeRegime(regime, router = '') {
  const value = `${regime || ''} ${router || ''}`.toUpperCase();
  if (/TREND|CONTINUATION/.test(value)) return REGIME.TREND;
  if (/REVERSAL|REVERSION|SWEEP_RECLAIM/.test(value)) return REGIME.REVERSAL;
  if (/BREAKOUT|BREAK/.test(value)) return REGIME.BREAKOUT;
  if (/SQUEEZE|COMPRESSION|PRE_BREAKOUT/.test(value)) return REGIME.SQUEEZE;
  if (/RANGE|SIDEWAYS|LOW_EDGE|NO_TRADE/.test(value)) return REGIME.RANGE;
  return REGIME.UNKNOWN;
}

function moduleFilterPassed(module, filterName) {
  return Array.isArray(module?.filters) &&
    module.filters.some(filter => filter?.name === filterName && filter.passed === true);
}

function anyFilterPassed(module, names = []) {
  return names.some(name => moduleFilterPassed(module, name));
}

function getRegimeContext(result = {}, executionPlan = null) {
  const marketRegime = result.marketRegime || {};
  const policy = marketRegime.executionPolicy || {};
  const router = policy.suggestedRouter || '';
  const tradeType = String(result.tradeContext?.tradeType || executionPlan?.tradeContext?.tradeType || '').toUpperCase();
  const dominant = marketRegime.dominantRegime ||
    marketRegime.dominantModule ||
    executionPlan?.thesis?.dominantRegime ||
    result.smartMoneyData?.regime ||
    '';
  const contextRegime = /REVERSAL/.test(tradeType)
    ? REGIME.REVERSAL
    : /CONTINUATION|PULLBACK|REJECTION/.test(tradeType)
      ? REGIME.TREND
      : /BREAKOUT|BREAKDOWN/.test(tradeType)
        ? REGIME.BREAKOUT
        : /SQUEEZE/.test(tradeType)
          ? REGIME.SQUEEZE
          : /RANGE/.test(tradeType)
            ? REGIME.RANGE
            : null;

  return {
    dominantRegime: contextRegime || normalizeRegime(dominant, router),
    rawDominantRegime: dominant || null,
    action: marketRegime.action || executionPlan?.thesis?.regimeAction || null,
    suggestedRouter: router || null,
    modules: marketRegime.modules || {},
    policy,
  };
}

function resolveScoutTriggerScoreMin(regime = REGIME.UNKNOWN, base = DEFAULT_SCOUT_TRIGGER_SCORE_MIN) {
  const value = Number(base || DEFAULT_SCOUT_TRIGGER_SCORE_MIN);
  switch (regime) {
    case REGIME.TREND:
      return Math.min(value, 45);
    case REGIME.BREAKOUT:
      return Math.min(value, 48);
    case REGIME.SQUEEZE:
      return Math.min(value, 50);
    case REGIME.REVERSAL:
      return Math.max(value, 62);
    case REGIME.RANGE:
      return Math.max(value, 60);
    default:
      return value;
  }
}

function buildRegimeRouteChecks({
  regimeContext,
  executionPlan,
  microConfirmed,
  microStructureConfirmed,
  timingScore,
  flowScore,
  alignedFastTf,
  signal,
  earlyMove,
}) {
  const modules = regimeContext.modules || {};
  const trend = modules.trend || {};
  const reversal = modules.reversal || {};
  const breakout = modules.breakout || {};
  const checks = executionPlan?.checks || {};

  const trendStructure = anyFilterPassed(trend, [
    'healthy_pullback_or_impulse',
    'bos_confirmed',
    'continuation_candle',
    'continuation_candlestick_pattern',
  ]) || microStructureConfirmed;
  const trendFlowOrStructure = flowScore >= 45 || anyFilterPassed(trend, [
    'volume_growing',
    'bos_confirmed',
    'ema_stack',
    'macd_favorable',
  ]);

  const reversalFastConfirmation = microConfirmed || (
    microStructureConfirmed &&
    timingScore >= 70 &&
    flowScore >= 65
  ) || (
    anyFilterPassed(reversal, ['liquidity_sweep', 'choch']) &&
    timingScore >= 65 &&
    flowScore >= 55
  );

  const breakoutRetested = checks.retestConfirmed === true ||
    checks.directAcceptance === true ||
    moduleFilterPassed(breakout, 'retest_confirmed');
  const breakoutMomentum = flowScore >= 65 ||
    anyFilterPassed(breakout, [
      'relative_volume',
      'oi_growing',
      'impulsive_candle',
      'body_acceptance_outside_range',
      'adx_expanding',
      'momentum_accelerating',
    ]);
  const breakoutStructure = checks.brokeLevel === true ||
    anyFilterPassed(breakout, ['structure_break', 'body_acceptance_outside_range', 'bos']) ||
    microStructureConfirmed;
  const earlyMoveMatches = earlyMove?.scoutBias === true && earlyMove.direction === signal;

  const scoutContext = (() => {
    switch (regimeContext.dominantRegime) {
      case REGIME.TREND:
        return alignedFastTf && (trendStructure || timingScore >= 55 || flowScore >= 50 || earlyMoveMatches);
      case REGIME.REVERSAL:
        return reversalFastConfirmation;
      case REGIME.BREAKOUT:
        return (breakoutStructure && breakoutMomentum && (timingScore >= 55 || flowScore >= 50)) ||
          (earlyMoveMatches && timingScore >= 50 && flowScore >= 45);
      case REGIME.SQUEEZE:
        return (breakoutStructure && breakoutMomentum) ||
          (earlyMoveMatches && earlyMove?.phase === 'EARLY_EXPANSION' && timingScore >= 50);
      case REGIME.RANGE:
        return timingScore >= 55 || flowScore >= 50 || microConfirmed || microStructureConfirmed;
      default:
        return microConfirmed || timingScore >= 60 || flowScore >= 50;
    }
  })();

  return {
    trendStructure,
    trendFlowOrStructure,
    reversalFastConfirmation,
    breakoutRetested,
    breakoutMomentum,
    breakoutStructure,
    earlyMoveMatches,
    scoutContext,
  };
}

export function detectMicroReversalTrigger(klines1m = [], signal = 'NO_TRADE') {
  const direction = normalizeSignal(signal);
  const candles = Array.isArray(klines1m) && klines1m.length > 1 ? klines1m.slice(0, -1) : [];
  if (candles.length < 10 || (direction !== 'LONG' && direction !== 'SHORT')) {
    return {
      version: 'micro-trigger-v1',
      available: false,
      confirmed: false,
      direction,
      score: 0,
      reason: 'MICRO_DATA_UNAVAILABLE'
    };
  }

  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const lookback = candles.slice(-12, -2);
  const lowRef = Math.min(...lookback.map(k => Number(k.low || Infinity)));
  const highRef = Math.max(...lookback.map(k => Number(k.high || 0)));
  const avgVolume = lookback.reduce((sum, k) => sum + Number(k.volume || 0), 0) / Math.max(1, lookback.length);
  const lastOpen = Number(last.open);
  const lastHigh = Number(last.high);
  const lastLow = Number(last.low);
  const lastClose = Number(last.close);
  const prevHigh = Number(prev.high);
  const prevLow = Number(prev.low);
  const prevClose = Number(prev.close);
  const bodyPct = lastOpen > 0 ? Math.abs(lastClose - lastOpen) / lastOpen : 0;
  const volumeExpansion = avgVolume > 0 && Number(last.volume || 0) >= avgVolume * 1.15;
  const currentBullishSweep = lastLow < lowRef && lastClose > lowRef && lastClose > lastOpen;
  const currentBearishSweep = lastHigh > highRef && lastClose < highRef && lastClose < lastOpen;
  const previousBullishSweep = prevLow < lowRef && prevClose > lowRef;
  const previousBearishSweep = prevHigh > highRef && prevClose < highRef;
  const bullishReclaim = lastClose > prevHigh && lastClose > lastOpen;
  const bearishReclaim = lastClose < prevLow && lastClose < lastOpen;
  const impulse = bodyPct >= 0.001 || volumeExpansion;

  const bullishSweepReclaim = (currentBullishSweep || previousBullishSweep) && bullishReclaim && impulse;
  const bearishSweepReclaim = (currentBearishSweep || previousBearishSweep) && bearishReclaim && impulse;
  const confirmed = direction === 'LONG'
    ? bullishSweepReclaim
    : bearishSweepReclaim;
  const reasons = [];
  if (confirmed) reasons.push('one_minute_sweep_reclaim_confirmed');
  if ((currentBullishSweep || previousBullishSweep) && direction === 'LONG') reasons.push('one_minute_bullish_liquidity_sweep_detected');
  if ((currentBearishSweep || previousBearishSweep) && direction === 'SHORT') reasons.push('one_minute_bearish_liquidity_sweep_detected');
  if (bullishReclaim && direction === 'LONG') reasons.push('one_minute_bullish_reclaim');
  if (bearishReclaim && direction === 'SHORT') reasons.push('one_minute_bearish_reclaim');
  if (volumeExpansion) reasons.push('one_minute_volume_expansion');
  if (impulse) reasons.push('one_minute_displacement');

  return {
    version: 'micro-trigger-v2',
    available: true,
    confirmed,
    direction,
    score: Math.min(100, (confirmed ? 55 : 0) + (volumeExpansion ? 20 : 0) + (impulse ? 15 : 0)),
    reason: reasons[0] || 'MICRO_TRIGGER_NOT_CONFIRMED',
    reasons,
    references: {
      lowRef,
      highRef,
      lastClose,
      lastVolume: Number(last.volume || 0),
      avgVolume,
      currentBullishSweep,
      currentBearishSweep,
      previousBullishSweep,
      previousBearishSweep,
      bullishReclaim,
      bearishReclaim
    }
  };
}

export function buildHybridTriggerDecision(result = {}, radarEntry = {}, options = {}) {
  const phase = options.phase || WATCHER_PHASE;
  const executionPlan = options.executionPlan || result.executionPlan || null;
  const signal = resolveTriggerSignal(result, radarEntry, executionPlan);
  const score = Number(result.score100 ?? result.confidenceScore ?? 0);
  const alphaEntryScore = Number(options.alphaEntryScore || DEFAULT_ALPHA_ENTRY_SCORE);
  const strictTimingMinScore = Number(options.strictTimingMinScore || DEFAULT_STRICT_TIMING_MIN_SCORE);
  const strictMtfOpposingLimit = Number(options.strictMtfOpposingLimit || DEFAULT_STRICT_MTF_OPPOSING_LIMIT);
  const strictTriggerScoreMin = Number(options.strictTriggerScoreMin || DEFAULT_STRICT_TRIGGER_SCORE_MIN);
  const baseScoutTriggerScoreMin = Number(options.scoutTriggerScoreMin || DEFAULT_SCOUT_TRIGGER_SCORE_MIN);
  const microTrigger = options.microTrigger || { available: false, confirmed: false, score: 0 };
  const blockers = [
    ...(Array.isArray(result.executionBlockers) ? result.executionBlockers : []),
    ...(result.blockedByGuard ? [result.guardReason || 'RISK_GUARD_BLOCKED'] : []),
  ].filter(Boolean);

  const mtf = result.multiTimeframeComposite || result.manualMultiTimeframe || result.multiTFConfluence?.composite || {};
  const tf5 = Array.isArray(mtf.timeframes) ? mtf.timeframes.find(tf => tf.timeframe === '5m') : null;
  const tf15 = Array.isArray(mtf.timeframes) ? mtf.timeframes.find(tf => tf.timeframe === '15m') : null;
  const microStructureConfirmed = Boolean(
    result.smartMoneyData?.chochDetected ||
    result.smartMoneyData?.bosDetected ||
    tf5?.structure?.choch ||
    tf5?.structure?.bos
  );
  const timingScore = Number(result.executionQuality?.timingScore || result.scoreComponents?.executionTiming || 0);
  const entryTiming = result.entryTiming || executionPlan?.entryTiming || null;
  const entryTimingPhase = String(entryTiming?.phase || '').toUpperCase();
  const earlyContinuationTiming = entryTimingPhase === 'EARLY_CONTINUATION_SCOUT';
  const waitPullbackTiming = entryTiming?.blocked === true || String(entryTiming?.action || '').toUpperCase() === 'WAIT_PULLBACK';
  const flowScore = Number(result.scoreComponents?.flowConfirmation || 0);
  const mtfOpposingPct = Number(mtf.opposingPct || 0);
  const mtfAgreement = mtf.agreement || 'unknown';
  const directionChanged = radarEntry.signal && normalizeSignal(radarEntry.signal) !== signal;
  const hasDirectionalSignal = signal === 'LONG' || signal === 'SHORT';
  const hasExecutionIntent = result.isExecutable === true && hasDirectionalSignal;
  const scoutReady = executionPlan?.scoutReady === true || executionPlan?.executionMode === 'SCOUT';
  const planAllowsExecution = executionPlan
    ? executionPlan.readyToExecute === true || scoutReady
    : true;
  const microConfirmed = microTrigger.available === true && microTrigger.confirmed === true;
  const alignedFastTf = !tf15 || tf15.direction === signal || tf15.direction === 'NEUTRAL';
  const regimeContext = getRegimeContext(result, executionPlan);
  const scoutTriggerScoreMin = resolveScoutTriggerScoreMin(regimeContext.dominantRegime, baseScoutTriggerScoreMin);
  const routeChecks = buildRegimeRouteChecks({
    regimeContext,
    executionPlan,
    microConfirmed,
    microStructureConfirmed,
    timingScore,
    flowScore,
    alignedFastTf,
    signal,
    earlyMove: result.earlyMove,
  });
  const scoutMinScore = Number(executionPlan?.scout?.minScore || 65);
  const fullTriggerScoreMin = [REGIME.TREND, REGIME.BREAKOUT].includes(regimeContext.dominantRegime)
    ? Math.max(68, strictTriggerScoreMin - 5)
    : strictTriggerScoreMin;

  let triggerScore = 0;
  const reasons = [];
  const add = (points, reason) => {
    if (points <= 0) return;
    triggerScore += points;
    reasons.push(reason);
  };

  if (hasExecutionIntent) add(25, 'execution_engine_ready');
  if (scoutReady) add(10, 'scout_plan_ready');
  if (score >= alphaEntryScore) add(15, 'alpha_score_reached');
  if (microTrigger.confirmed) add(25, microTrigger.reason || 'micro_trigger_confirmed');
  else if (microStructureConfirmed) add(8, 'micro_structure_context_only');
  if (timingScore >= 70) add(15, 'timing_near_operational_zone');
  else if (timingScore >= strictTimingMinScore) add(8, 'timing_clean_enough');
  else if ([REGIME.TREND, REGIME.BREAKOUT].includes(regimeContext.dominantRegime) && timingScore >= 55) add(4, 'timing_watchable');
  if (flowScore >= 65) add(10, 'flow_confirmed');
  else if (flowScore >= 50) add(5, 'flow_partial');
  if (mtfAgreement === 'aligned') add(8, 'mtf_aligned');
  else if (mtfAgreement === 'mixed' && mtfOpposingPct <= strictMtfOpposingLimit) add(4, 'mtf_mixed_not_opposing');
  if (alignedFastTf) add(5, 'fast_timeframe_not_opposing');
  if (scoutReady && score >= scoutMinScore) add(8, 'scout_score_reached');
  if (routeChecks.scoutContext) add(12, `regime_${regimeContext.dominantRegime.toLowerCase()}_router_context`);
  if (routeChecks.earlyMoveMatches) add(8, 'early_move_context');
  if (earlyContinuationTiming) add(10, 'early_continuation_scout_timing');

  const fullRegimeHardReason = () => {
    switch (regimeContext.dominantRegime) {
      case REGIME.TREND:
        if (!routeChecks.trendStructure) return 'TREND_PULLBACK_OR_BOS_REQUIRED';
        if (!alignedFastTf) return 'FAST_TIMEFRAME_OPPOSES_TREND';
        if (timingScore < Math.max(55, strictTimingMinScore - 5)) return 'TREND_TIMING_CONTEXT_REQUIRED';
        if (!routeChecks.trendFlowOrStructure) return 'TREND_NEEDS_FLOW_OR_STRONG_STRUCTURE';
        return null;
      case REGIME.REVERSAL:
        if (!microConfirmed) return 'REVERSAL_SWEEP_RECLAIM_REQUIRED';
        if (timingScore <= 0) return 'TIMING_SCORE_REQUIRED_FOR_REVERSAL';
        if (timingScore < strictTimingMinScore) return 'REVERSAL_TIMING_NOT_CLEAN_ENOUGH';
        return null;
      case REGIME.BREAKOUT:
        if (!routeChecks.breakoutRetested) return 'BREAKOUT_RETEST_REQUIRED_FOR_FULL';
        if (!routeChecks.breakoutMomentum) return 'BREAKOUT_MOMENTUM_CONFIRMATION_REQUIRED';
        if (timingScore < Math.max(55, strictTimingMinScore - 5)) return 'BREAKOUT_TIMING_CONTEXT_REQUIRED';
        if (!alignedFastTf) return 'FAST_TIMEFRAME_OPPOSES_BREAKOUT';
        return null;
      case REGIME.SQUEEZE:
        return 'SQUEEZE_IS_WATCHLIST_ONLY';
      case REGIME.RANGE:
        return 'RANGE_OR_LOW_EDGE_NO_TRADE';
      default:
        if (!microConfirmed) return 'ONE_MINUTE_SWEEP_RECLAIM_REQUIRED';
        if (timingScore <= 0) return 'TIMING_SCORE_REQUIRED_FOR_STRICT_REVERSAL';
        if (timingScore < strictTimingMinScore) return 'TIMING_NOT_CLEAN_ENOUGH_FOR_REVERSAL';
        return null;
    }
  };

  const scoutRegimeHardReason = () => {
    if (routeChecks.scoutContext) return null;
    switch (regimeContext.dominantRegime) {
      case REGIME.TREND:
        return 'TREND_SCOUT_NEEDS_PULLBACK_TIMING_OR_FLOW';
      case REGIME.REVERSAL:
        return 'REVERSAL_SCOUT_NEEDS_SWEEP_OR_STRONG_FAST_CONFIRMATION';
      case REGIME.BREAKOUT:
        return 'BREAKOUT_SCOUT_NEEDS_MOMENTUM_AND_STRUCTURE';
      case REGIME.SQUEEZE:
        return 'SQUEEZE_WAIT_EXPANSION';
      case REGIME.RANGE:
        return 'RANGE_SCOUT_NEEDS_EDGE_OR_RECLAIM';
      default:
        return 'SCOUT_NEEDS_MICRO_TIMING_OR_FLOW';
    }
  };

  const fullHardReason = (() => {
    if (phase !== TRIGGER_PHASE) return 'SETUP_WATCHER_ONLY_WAITING_TRIGGER_ENGINE';
    if (!hasDirectionalSignal) return 'NO_DIRECTIONAL_SIGNAL';
    if (signal === 'SHORT') return 'SPOT_MODE_LONG_ONLY'; // Bloqueio Spot
    if (directionChanged) return 'RADAR_DIRECTION_CHANGED';
    if (waitPullbackTiming) return 'ENTRY_TOO_LATE_WAIT_PULLBACK';
    if (executionPlan && planAllowsExecution !== true) {
      return executionPlan.state ? `EXECUTION_PLAN_${executionPlan.state}` : 'EXECUTION_PLAN_NOT_READY';
    }
    if (!hasExecutionIntent) return result.noTradeReason || 'EXECUTION_ENGINE_NOT_READY';
    if (score < alphaEntryScore) return `SCORE_BELOW_ALPHA_ENTRY_${alphaEntryScore}`;
    if (blockers.length > 0) return blockers[0];
    const scoutMtfOpposingLimit = [REGIME.TREND, REGIME.BREAKOUT, REGIME.SQUEEZE].includes(regimeContext.dominantRegime) &&
      (routeChecks.scoutContext || routeChecks.earlyMoveMatches)
      ? Math.max(strictMtfOpposingLimit, 55)
      : strictMtfOpposingLimit;
    if (mtfAgreement === 'conflicted' && mtfOpposingPct > scoutMtfOpposingLimit) return 'MTF_CONFLICT_BLOCKED_STRICT_REVERSAL';
    const regimeReason = fullRegimeHardReason();
    if (regimeReason) return regimeReason;
    if (triggerScore < fullTriggerScoreMin) return `HYBRID_TRIGGER_SCORE_BELOW_${regimeContext.dominantRegime}_${fullTriggerScoreMin}`;
    return null;
  })();

  const scoutHardReason = (() => {
    if (!scoutReady) return 'SCOUT_PLAN_NOT_READY';
    if (phase !== TRIGGER_PHASE) return 'SETUP_WATCHER_ONLY_WAITING_TRIGGER_ENGINE';
    if (!hasDirectionalSignal) return 'NO_DIRECTIONAL_SIGNAL';
    if (signal === 'SHORT') return 'SPOT_MODE_LONG_ONLY'; // Bloqueio Spot
    if (directionChanged) return 'RADAR_DIRECTION_CHANGED';
    if (waitPullbackTiming) return 'ENTRY_TOO_LATE_WAIT_PULLBACK';
    if ((executionPlan?.scout?.blockers || []).length > 0) return executionPlan.scout.blockers[0];
    if (blockers.some(blocker => /HARD_CHOP|RISK_GUARD|NEWS|MAX_CONCURRENT|CORRELATION|STRUCTURAL_STOP_TOO_WIDE/i.test(String(blocker)))) {
      return blockers[0];
    }
    if (mtfAgreement === 'conflicted' && mtfOpposingPct > strictMtfOpposingLimit) return 'MTF_CONFLICT_BLOCKED_STRICT_REVERSAL';
    const regimeReason = scoutRegimeHardReason();
    if (regimeReason) return regimeReason;
    if (triggerScore < scoutTriggerScoreMin) return `SCOUT_TRIGGER_SCORE_BELOW_${scoutTriggerScoreMin}`;
    return null;
  })();

  const executionMode = !fullHardReason ? 'FULL' : !scoutHardReason ? 'SCOUT' : 'WATCH';
  const allowed = executionMode === 'FULL' || executionMode === 'SCOUT';
  const hardReason = executionMode === 'SCOUT' ? scoutHardReason : fullHardReason;
  const positionSizeMultiplier = executionMode === 'SCOUT'
    ? clamp(Number(executionPlan?.positionSizeMultiplier || executionPlan?.scout?.sizeMultiplier || 0.3), 0.1, 0.5)
    : executionMode === 'FULL'
      ? 1
      : 0;
  const reason = hardReason || (executionMode === 'SCOUT' ? 'SCOUT_TRIGGER_CONFIRMED' : reasons[0] || 'HYBRID_TRIGGER_CONFIRMED');

  return {
    version: 'hybrid-trigger-v2',
    phase,
    allowed,
    executionMode,
    positionSizeMultiplier,
    scoutReady,
    signal,
    score,
    alphaEntryScore,
    triggerScore: Math.min(100, Math.round(triggerScore)),
    reason,
    displayReason: translateDecisionReason(reason),
    reasons,
    displayReasons: translateReasonList(reasons),
    blockers,
    displayBlockers: translateReasonList(blockers),
    checks: {
      isExecutable: result.isExecutable === true,
      microConfirmed,
      microTrigger,
      microStructureConfirmed,
      timingScore,
      flowScore,
      mtfAgreement,
      mtfOpposingPct,
      strictTimingMinScore,
      strictMtfOpposingLimit,
      strictTriggerScoreMin,
      scoutTriggerScoreMin,
      fullTriggerScoreMin,
      alignedFastTf,
      directionChanged,
      dominantRegime: regimeContext.dominantRegime,
      suggestedRouter: regimeContext.suggestedRouter,
      routeChecks,
      executionPlanState: executionPlan?.state || null,
      executionPlanReady: executionPlan ? executionPlan.readyToExecute === true : null,
      executionPlanScoutReady: executionPlan ? scoutReady : null,
      entryTimingPhase: entryTiming?.phase || null,
      entryTimingAction: entryTiming?.action || null,
      executionPlanReason: executionPlan?.nextAction || executionPlan?.summary || null
    }
  };
}

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}
