const REGIME = {
  TREND: 'TREND',
  REVERSAL: 'REVERSAL',
  BREAKOUT: 'BREAKOUT',
  SQUEEZE: 'SQUEEZE',
  RANGE: 'RANGE',
  UNKNOWN: 'UNKNOWN'
};

const normalizeSignal = signal => {
  const upper = String(signal || '').toUpperCase();
  return upper === 'LONG' || upper === 'SHORT' ? upper : 'NO_TRADE';
};

const normalizeRegime = regime => {
  const upper = String(regime || '').toUpperCase();
  if (/TREND|CONTINUATION|PULLBACK/.test(upper)) return REGIME.TREND;
  if (/REVERSAL|REVERSION/.test(upper)) return REGIME.REVERSAL;
  if (/BREAKOUT|BREAKDOWN/.test(upper)) return REGIME.BREAKOUT;
  if (/SQUEEZE|COMPRESSION|PRE_BREAKOUT/.test(upper)) return REGIME.SQUEEZE;
  if (/RANGE|SIDEWAYS|CHOP/.test(upper)) return REGIME.RANGE;
  return REGIME.UNKNOWN;
};

const num = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

function phase(value) {
  return String(value || '').toUpperCase();
}

function buildDecision({ allowed, blocker = null, reasons = [] }) {
  return {
    allowed,
    blocker: allowed ? null : blocker,
    reasons
  };
}

export function evaluateEntryTrigger({
  phase: triggerPhase = 'watcher',
  signal = 'NO_TRADE',
  regime = REGIME.UNKNOWN,
  microTrigger = {},
  routeChecks = {},
  timingScore = 0,
  flowScore = 0,
  alignedFastTf = true,
  entryTiming = null,
  movementLifecycle = null,
  earlyMove = null,
  score = 0,
  mtfAgreement = 'unknown',
  mtfOpposingPct = 0,
  blockers = []
} = {}) {
  const direction = normalizeSignal(signal);
  const dominantRegime = normalizeRegime(regime);
  const triggerIsActive = String(triggerPhase || '').toLowerCase() === 'trigger';
  const microConfirmed = microTrigger?.available === true && microTrigger?.confirmed === true;
  const microScore = num(microTrigger?.score, 0);
  const timing = num(timingScore, 0);
  const flow = num(flowScore, 0);
  const entryTimingPhase = phase(entryTiming?.phase);
  const entryTimingAction = phase(entryTiming?.action);
  const waitPullback = entryTiming?.blocked === true || entryTimingAction === 'WAIT_PULLBACK';
  const earlyContinuationTiming = entryTimingPhase === 'EARLY_CONTINUATION_SCOUT';
  const lifecyclePhase = phase(movementLifecycle?.phase);
  const lifecycleMatches = movementLifecycle?.direction === direction &&
    movementLifecycle?.blocksChase !== true &&
    (movementLifecycle?.allowsScout === true || movementLifecycle?.shouldWatch === true);
  const lifecycleExpansion = lifecycleMatches &&
    /IGNITION|EARLY_EXPANSION|CONTINUATION_ENTRY/.test(lifecyclePhase);
  const earlyMoveMatches = earlyMove?.direction === direction &&
    (earlyMove?.scoutBias === true || earlyMove?.shouldWatch === true);
  const routeScoutContext = routeChecks?.scoutContext === true;
  const routeContext = routeScoutContext ||
    routeChecks?.trendStructure === true ||
    routeChecks?.breakoutStructure === true ||
    routeChecks?.breakoutMomentum === true ||
    routeChecks?.reversalFastConfirmation === true ||
    earlyContinuationTiming ||
    lifecycleExpansion ||
    earlyMoveMatches;
  const criticalBlocker = (blockers || []).some(blocker =>
    /HARD_CHOP|RISK_GUARD|NEWS|MAX_CONCURRENT|CORRELATION|STRUCTURAL_STOP_TOO_WIDE/i.test(String(blocker))
  );
  const noisyMicro =
    microTrigger?.available === true &&
    microConfirmed !== true &&
    microScore < 35 &&
    timing < 50 &&
    flow < 45 &&
    !routeContext;

  const reasons = [];
  if (microConfirmed) reasons.push('entry_trigger_micro_confirmed');
  if (routeContext) reasons.push('entry_trigger_context_confirmed');
  if (lifecycleExpansion) reasons.push('entry_trigger_lifecycle_expansion');
  if (earlyContinuationTiming) reasons.push('entry_trigger_early_continuation');
  if (noisyMicro) reasons.push('MICRO_TRIGGER_NOISY_WAIT_5M_CLOSE');

  const baseBlocker = (() => {
    if (!triggerIsActive) return 'SETUP_WATCHER_ONLY_WAITING_TRIGGER_ENGINE';
    if (direction === 'NO_TRADE') return 'NO_DIRECTIONAL_SIGNAL';
    if (waitPullback) return 'ENTRY_TOO_LATE_WAIT_PULLBACK';
    if (criticalBlocker) return 'ENTRY_TRIGGER_CRITICAL_BLOCKER';
    if (mtfAgreement === 'conflicted' && num(mtfOpposingPct, 0) > 65) return 'MTF_CONFLICT_BLOCKED_STRICT_REVERSAL';
    if (noisyMicro) return 'MICRO_TRIGGER_NOISY_WAIT_5M_CLOSE';
    return null;
  })();

  const full = (() => {
    if (baseBlocker) return buildDecision({ allowed: false, blocker: baseBlocker, reasons });
    switch (dominantRegime) {
      case REGIME.TREND:
        return buildDecision({
          allowed: routeChecks.trendStructure === true &&
            routeChecks.trendFlowOrStructure === true &&
            alignedFastTf === true &&
            timing >= 55,
          blocker: 'TREND_TRIGGER_CONTEXT_REQUIRED',
          reasons
        });
      case REGIME.REVERSAL:
        return buildDecision({
          allowed: microConfirmed && timing >= 60,
          blocker: 'REVERSAL_SWEEP_RECLAIM_REQUIRED',
          reasons
        });
      case REGIME.BREAKOUT:
        return buildDecision({
          allowed: routeChecks.breakoutStructure === true &&
            routeChecks.breakoutMomentum === true &&
            routeChecks.breakoutRetested === true &&
            alignedFastTf === true &&
            timing >= 55,
          blocker: 'BREAKOUT_RETEST_REQUIRED_FOR_FULL',
          reasons
        });
      case REGIME.SQUEEZE:
        return buildDecision({
          allowed: false,
          blocker: 'SQUEEZE_IS_WATCHLIST_ONLY',
          reasons
        });
      case REGIME.RANGE:
        return buildDecision({
          allowed: false,
          blocker: 'RANGE_OR_LOW_EDGE_NO_TRADE',
          reasons
        });
      default:
        return buildDecision({
          allowed: microConfirmed && timing >= 60,
          blocker: 'SCOUT_NEEDS_MICRO_TIMING_OR_FLOW',
          reasons
        });
    }
  })();

  const scout = (() => {
    if (baseBlocker) return buildDecision({ allowed: false, blocker: baseBlocker, reasons });
    switch (dominantRegime) {
      case REGIME.TREND:
        return buildDecision({
          allowed: routeScoutContext ||
            earlyContinuationTiming ||
            lifecycleExpansion ||
            (routeChecks.trendStructure === true && (timing >= 50 || flow >= 50)),
          blocker: 'TREND_SCOUT_NEEDS_PULLBACK_TIMING_OR_FLOW',
          reasons
        });
      case REGIME.REVERSAL:
        return buildDecision({
          allowed: microConfirmed || (routeChecks.reversalFastConfirmation === true && timing >= 65 && flow >= 55),
          blocker: 'REVERSAL_SCOUT_NEEDS_SWEEP_OR_STRONG_FAST_CONFIRMATION',
          reasons
        });
      case REGIME.BREAKOUT:
        return buildDecision({
          allowed: routeChecks.breakoutStructure === true &&
            routeChecks.breakoutMomentum === true &&
            (microConfirmed || timing >= 55 || flow >= 50),
          blocker: 'BREAKOUT_SCOUT_NEEDS_MOMENTUM_AND_STRUCTURE',
          reasons
        });
      case REGIME.SQUEEZE:
        return buildDecision({
          allowed: microConfirmed || lifecycleExpansion || (routeChecks.breakoutStructure === true && routeChecks.breakoutMomentum === true),
          blocker: 'SQUEEZE_WAIT_EXPANSION',
          reasons
        });
      case REGIME.RANGE:
        return buildDecision({
          allowed: microConfirmed && timing >= 55,
          blocker: 'RANGE_SCOUT_NEEDS_EDGE_OR_RECLAIM',
          reasons
        });
      default:
        return buildDecision({
          allowed: microConfirmed || routeScoutContext || (timing >= 60 && flow >= 50),
          blocker: 'SCOUT_NEEDS_MICRO_TIMING_OR_FLOW',
          reasons
        });
    }
  })();

  const scoreBonus = (() => {
    if (full.allowed) return 8;
    if (scout.allowed) return dominantRegime === REGIME.SQUEEZE ? 8 : 6;
    if (routeContext) return 3;
    return 0;
  })();

  return {
    version: 'entry-trigger-engine-v1',
    signal: direction,
    regime: dominantRegime,
    full,
    scout,
    noisyMicro,
    routeContext,
    lifecycleExpansion,
    earlyMoveMatches,
    score: Math.min(100, Math.round(num(score, 0) + scoreBonus)),
    scoreBonus,
    reasons,
    checks: {
      microConfirmed,
      microScore,
      timingScore: timing,
      flowScore: flow,
      alignedFastTf,
      waitPullback,
      earlyContinuationTiming,
      lifecyclePhase,
      routeScoutContext,
      criticalBlocker
    }
  };
}

