const MINUTE_MS = 60_000;

export const SIGNAL_15M_5M_SHADOW_VERSION = 'signal-15m-trigger-5m-shadow-v1';

export const SIGNAL_15M_5M_STATES = Object.freeze({
  SETUP_15M_DETECTED: 'SETUP_15M_DETECTED',
  WAITING_5M_TRIGGER: 'WAITING_5M_TRIGGER',
  ENTRY_5M_READY: 'ENTRY_5M_READY',
  INVALIDATED: 'INVALIDATED',
  EXPIRED: 'EXPIRED',
  DATA_BLOCKED: 'DATA_BLOCKED'
});

function num(value, fallback = null) {
  if (value == null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function directionOf(analysis = {}) {
  const raw = String(analysis.rawSignal || analysis.direction || analysis.signal || '').toUpperCase();
  if (raw.includes('LONG')) return 'LONG';
  if (raw.includes('SHORT')) return 'SHORT';
  return 'NO_TRADE';
}

function setupOf(analysis = {}) {
  return String(
    analysis.setupType
      || analysis.rawSetupType
      || analysis.tradeContext?.tradeType
      || analysis.executionPlan?.route?.key
      || 'UNKNOWN'
  ).toUpperCase();
}

function levelsOf(analysis = {}, executionPlan = {}) {
  const strategy = analysis.tradeStrategy || {};
  const levels = executionPlan.levels || {};
  const entry = num(levels.entry, num(strategy.plannedEntry, num(analysis.entryPrice, null)));
  const stopLoss = num(levels.stopLoss, num(strategy.stopLoss, null));
  const targets = [
    num(levels.takeProfit1, num(strategy.takeProfit, null)),
    num(levels.takeProfit2, num(strategy.takeProfit2, null)),
    num(levels.takeProfit3, num(strategy.takeProfit3, null))
  ].filter(value => Number.isFinite(value) && value > 0);
  return {
    entry,
    stopLoss,
    targets,
    invalidation: num(levels.invalidation, stopLoss)
  };
}

function hasValidGeometry(direction, levels) {
  if (!(levels.entry > 0 && levels.stopLoss > 0 && levels.targets.length > 0)) return false;
  if (direction === 'LONG') {
    return levels.stopLoss < levels.entry && levels.targets.every(target => target > levels.entry);
  }
  if (direction === 'SHORT') {
    return levels.stopLoss > levels.entry && levels.targets.every(target => target < levels.entry);
  }
  return false;
}

function candleCloseTime(candle = {}) {
  return num(candle.closeTime, null);
}

function latestClosedCandle(candles = [], asOfTime) {
  return candles
    .filter(candle => {
      const closeTime = candleCloseTime(candle);
      return Number.isFinite(closeTime) && closeTime <= asOfTime;
    })
    .sort((a, b) => candleCloseTime(a) - candleCloseTime(b))
    .at(-1) || null;
}

function buildTransition(thesis, state, reason, asOfTime, extra = {}) {
  return {
    version: SIGNAL_15M_5M_SHADOW_VERSION,
    thesisId: thesis?.thesisId || null,
    symbol: thesis?.symbol || null,
    marketType: thesis?.marketType || null,
    direction: thesis?.direction || 'NO_TRADE',
    setup: thesis?.setup || 'UNKNOWN',
    state,
    reason,
    timestampMs: asOfTime,
    timestamp: Number.isFinite(asOfTime) ? new Date(asOfTime).toISOString() : null,
    ...extra
  };
}

export function createSignal15mThesis({
  analysis = {},
  executionPlan = {},
  symbol,
  marketType = 'spot',
  timestamp,
  ttlMinutes = 60
} = {}) {
  const createdAt = num(timestamp, null);
  if (!Number.isFinite(createdAt)) {
    return { accepted: false, reason: 'INVALID_15M_TIMESTAMP', thesis: null };
  }
  const direction = directionOf(analysis);
  if (direction === 'NO_TRADE') {
    return { accepted: false, reason: 'NO_DIRECTIONAL_15M_THESIS', thesis: null };
  }
  const levels = levelsOf(analysis, executionPlan);
  if (!hasValidGeometry(direction, levels)) {
    return { accepted: false, reason: 'INVALID_FROZEN_15M_PLAN', thesis: null };
  }

  const dataUsedUntil = num(
    analysis.marketSnapshot?.maxCandleCloseTime,
    num(analysis.marketSnapshot?.asOfTime, createdAt)
  );
  if (Number.isFinite(dataUsedUntil) && dataUsedUntil > createdAt) {
    return { accepted: false, reason: 'LOOKAHEAD_IN_15M_THESIS', thesis: null };
  }

  const setup = setupOf(analysis);
  const normalizedSymbol = String(symbol || analysis.symbol || analysis.asset?.symbol || '').toUpperCase();
  const thesisId = [normalizedSymbol, marketType, direction, setup, createdAt].join(':');
  const thesis = Object.freeze({
    version: SIGNAL_15M_5M_SHADOW_VERSION,
    thesisId,
    symbol: normalizedSymbol,
    marketType: String(marketType || 'spot').toLowerCase(),
    direction,
    setup,
    analysisTimeframe: '15m',
    triggerTimeframe: '5m',
    createdAt,
    createdAtIso: new Date(createdAt).toISOString(),
    expiresAt: createdAt + Math.max(1, num(ttlMinutes, 60)) * MINUTE_MS,
    dataUsedUntil,
    score: num(analysis.technicalScore, num(analysis.score100, num(analysis.confidenceScore, null))),
    plan: Object.freeze({
      entry: levels.entry,
      stopLoss: levels.stopLoss,
      targets: Object.freeze([...levels.targets]),
      invalidation: levels.invalidation
    }),
    initialState: SIGNAL_15M_5M_STATES.SETUP_15M_DETECTED
  });

  return { accepted: true, reason: 'SETUP_15M_DETECTED', thesis };
}

export function evaluateSignal5mTrigger({
  thesis,
  candles5m = [],
  microTrigger = {},
  asOfTime
} = {}) {
  const now = num(asOfTime, null);
  if (!thesis || !Number.isFinite(now)) {
    return buildTransition(thesis, SIGNAL_15M_5M_STATES.DATA_BLOCKED, 'INVALID_5M_EVALUATION_INPUT', now);
  }
  if (now > thesis.expiresAt) {
    return buildTransition(thesis, SIGNAL_15M_5M_STATES.EXPIRED, 'THESIS_15M_TTL_EXPIRED', now);
  }

  const latest = latestClosedCandle(candles5m, now);
  if (!latest) {
    return buildTransition(thesis, SIGNAL_15M_5M_STATES.DATA_BLOCKED, 'NO_CLOSED_5M_CANDLE', now);
  }
  const latestCloseTime = candleCloseTime(latest);
  if (latestCloseTime <= thesis.createdAt) {
    return buildTransition(thesis, SIGNAL_15M_5M_STATES.WAITING_5M_TRIGGER, 'WAIT_NEXT_CLOSED_5M_CANDLE', now, {
      latest5mCloseTime: latestCloseTime
    });
  }

  const low = num(latest.low, num(latest.close, null));
  const high = num(latest.high, num(latest.close, null));
  const close = num(latest.close, null);
  const invalidation = num(thesis.plan?.invalidation, num(thesis.plan?.stopLoss, null));
  const tp1 = num(thesis.plan?.targets?.[0], null);
  const invalidated = thesis.direction === 'LONG' ? low <= invalidation : high >= invalidation;
  if (invalidated) {
    return buildTransition(thesis, SIGNAL_15M_5M_STATES.INVALIDATED, 'STRUCTURAL_INVALIDATION_REACHED', now, {
      latest5mCloseTime: latestCloseTime,
      observedPrice: close
    });
  }

  const targetAlreadyReached = thesis.direction === 'LONG' ? high >= tp1 : low <= tp1;
  if (targetAlreadyReached) {
    return buildTransition(thesis, SIGNAL_15M_5M_STATES.EXPIRED, 'TP1_REACHED_BEFORE_5M_TRIGGER', now, {
      latest5mCloseTime: latestCloseTime,
      observedPrice: close
    });
  }

  const triggerDirection = directionOf(microTrigger);
  const oppositeTrigger = microTrigger.confirmed === true
    && triggerDirection !== 'NO_TRADE'
    && triggerDirection !== thesis.direction;
  if (oppositeTrigger) {
    return buildTransition(thesis, SIGNAL_15M_5M_STATES.WAITING_5M_TRIGGER, 'OPPOSITE_5M_NOISE_IGNORED', now, {
      latest5mCloseTime: latestCloseTime,
      observedPrice: close
    });
  }

  if (microTrigger.available === true && microTrigger.confirmed === true) {
    const riskDistance = Math.abs(close - thesis.plan.stopLoss);
    const rewardDistance = Math.abs(tp1 - close);
    return buildTransition(thesis, SIGNAL_15M_5M_STATES.ENTRY_5M_READY, 'CLOSED_5M_TRIGGER_CONFIRMED', now, {
      latest5mCloseTime: latestCloseTime,
      observedPrice: close,
      shadowEntryPrice: close,
      remainingTp1R: riskDistance > 0 ? rewardDistance / riskDistance : null,
      triggerReason: microTrigger.reason || null,
      frozenPlan: thesis.plan
    });
  }

  return buildTransition(thesis, SIGNAL_15M_5M_STATES.WAITING_5M_TRIGGER, 'CLOSED_5M_TRIGGER_NOT_CONFIRMED', now, {
    latest5mCloseTime: latestCloseTime,
    observedPrice: close,
    triggerReason: microTrigger.reason || null
  });
}

export function summarizeSignal15m5mShadow({ theses = [], transitions = [], rejected = [] } = {}) {
  const terminal = transitions.filter(item => [
    SIGNAL_15M_5M_STATES.ENTRY_5M_READY,
    SIGNAL_15M_5M_STATES.INVALIDATED,
    SIGNAL_15M_5M_STATES.EXPIRED
  ].includes(item.state));
  const countState = state => terminal.filter(item => item.state === state).length;
  const ready = countState(SIGNAL_15M_5M_STATES.ENTRY_5M_READY);
  const evaluated = terminal.filter(item => item.state === SIGNAL_15M_5M_STATES.ENTRY_5M_READY && item.outcome);
  const wins = evaluated.filter(item => item.outcome.targetHit === true).length;
  const losses = evaluated.filter(item => item.outcome.stopHit === true && item.outcome.targetHit !== true).length;
  const grossProfitR = evaluated.reduce((sum, item) => sum + Math.max(0, num(item.outcome.pnlR, 0)), 0);
  const grossLossR = Math.abs(evaluated.reduce((sum, item) => sum + Math.min(0, num(item.outcome.pnlR, 0)), 0));
  const totalR = evaluated.reduce((sum, item) => sum + num(item.outcome.pnlR, 0), 0);
  return {
    version: SIGNAL_15M_5M_SHADOW_VERSION,
    theses15m: theses.length,
    rejected15m: rejected.length,
    terminalTransitions: terminal.length,
    entry5mReady: ready,
    invalidated: countState(SIGNAL_15M_5M_STATES.INVALIDATED),
    expired: countState(SIGNAL_15M_5M_STATES.EXPIRED),
    triggerConversionPct: theses.length ? (ready / theses.length) * 100 : 0,
    pending: Math.max(0, theses.length - terminal.length),
    diagnosticOutcome: {
      evaluated: evaluated.length,
      wins,
      losses,
      unresolved: evaluated.length - wins - losses,
      winRatePct: evaluated.length ? (wins / evaluated.length) * 100 : 0,
      totalR,
      avgR: evaluated.length ? totalR / evaluated.length : 0,
      profitFactorR: grossLossR > 0 ? grossProfitR / grossLossR : grossProfitR > 0 ? Infinity : 0,
      includesFeesAndSlippage: false,
      fillModel: 'CLOSED_5M_OBSERVED_PRICE'
    }
  };
}
