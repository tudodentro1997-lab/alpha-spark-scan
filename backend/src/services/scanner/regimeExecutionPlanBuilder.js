const VALID_SIGNALS = new Set(['LONG', 'SHORT']);

const PROFILES = {
  TREND: {
    minStopPct: 0.0095,
    maxStopPct: 0.052,
    atrStop: 1.15,
    targetRs: [0.95, 1.80, 2.8],
    label: 'continuidade'
  },
  PULLBACK: {
    minStopPct: 0.0105,
    maxStopPct: 0.052,
    atrStop: 1.35,
    targetRs: [0.95, 1.80, 2.8],
    label: 'pullback'
  },
  BREAKOUT: {
    minStopPct: 0.0065,
    maxStopPct: 0.034,
    atrStop: 0.80,
    targetRs: [0.85, 1.60, 2.6],
    label: 'rompimento'
  },
  SQUEEZE: {
    minStopPct: 0.0065,
    maxStopPct: 0.034,
    atrStop: 0.85,
    targetRs: [0.80, 1.50, 2.5],
    label: 'squeeze'
  },
  REVERSAL: {
    minStopPct: 0.0045,
    maxStopPct: 0.020,
    atrStop: 0.50,
    targetRs: [1.1, 1.7, 2.5],
    label: 'reversao'
  },
  RANGE: {
    minStopPct: 0.0045,
    maxStopPct: 0.020,
    atrStop: 0.55,
    targetRs: [1.0, 1.5, 2.2],
    label: 'borda do range'
  },
  UNKNOWN: {
    minStopPct: 0.007,
    maxStopPct: 0.038,
    atrStop: 0.80,
    targetRs: [0.90, 1.65, 2.6],
    label: 'setup'
  }
};

function num(value, fallback = null) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeSignal(value) {
  const upper = String(value || '').toUpperCase();
  return VALID_SIGNALS.has(upper) ? upper : 'NO_TRADE';
}

function isLong(signal) {
  return signal === 'LONG';
}

function stopOk(signal, entry, stop) {
  return Number.isFinite(entry) && Number.isFinite(stop) && (isLong(signal) ? stop < entry : stop > entry);
}

function targetOk(signal, entry, target) {
  return Number.isFinite(entry) && Number.isFinite(target) && (isLong(signal) ? target > entry : target < entry);
}

function normalizeCandle(candle = {}) {
  if (Array.isArray(candle)) {
    return {
      open: num(candle[1]),
      high: num(candle[2]),
      low: num(candle[3]),
      close: num(candle[4]),
      volume: num(candle[5], 0)
    };
  }
  return {
    open: num(candle.open),
    high: num(candle.high),
    low: num(candle.low),
    close: num(candle.close),
    volume: num(candle.volume, 0)
  };
}

function normalizeCandles(candles = []) {
  if (!Array.isArray(candles)) return [];
  return candles
    .map(normalizeCandle)
    .filter(candle => [candle.open, candle.high, candle.low, candle.close].every(Number.isFinite));
}

function trueRange(current, previousClose) {
  if (!current) return 0;
  if (!Number.isFinite(previousClose)) return current.high - current.low;
  return Math.max(
    current.high - current.low,
    Math.abs(current.high - previousClose),
    Math.abs(current.low - previousClose)
  );
}

function calcAtr(candles = [], period = 14) {
  const normalized = normalizeCandles(candles).slice(-(period + 1));
  if (normalized.length < 2) return 0;
  const ranges = [];
  for (let index = 1; index < normalized.length; index += 1) {
    ranges.push(trueRange(normalized[index], normalized[index - 1].close));
  }
  return ranges.length ? ranges.reduce((sum, value) => sum + value, 0) / ranges.length : 0;
}

function resolveRoute(analysis = {}, executionPlan = {}, hybridTrigger = {}) {
  const explicit = String(
    analysis?.setupType ||
    analysis?.tradeType ||
    hybridTrigger?.checks?.dominantRegime ||
    executionPlan?.route?.key ||
    executionPlan?.thesis?.dominantRegime ||
    analysis?.marketRegime?.dominantRegime ||
    analysis?.marketRegime?.executionPolicy?.suggestedRouter ||
    ''
  ).toUpperCase();

  if (/REVERSAL/.test(explicit)) return 'REVERSAL';
  if (/SQUEEZE|COMPRESSION/.test(explicit)) return 'SQUEEZE';
  if (/BREAKOUT|BREAKDOWN|BREAK/.test(explicit)) return 'BREAKOUT';
  if (/RANGE|SIDEWAYS/.test(explicit)) return 'RANGE';
  if (/PULLBACK|REJECTION/.test(explicit)) return 'PULLBACK';
  if (/TREND|CONTINUATION/.test(explicit)) return 'TREND';
  return 'UNKNOWN';
}

function resolveDirection({ analysis = {}, executionPlan = {}, hybridTrigger = {}, preferredSignal = null } = {}) {
  return normalizeSignal(preferredSignal) !== 'NO_TRADE'
    ? normalizeSignal(preferredSignal)
    : normalizeSignal(hybridTrigger.signal) !== 'NO_TRADE'
      ? normalizeSignal(hybridTrigger.signal)
      : normalizeSignal(executionPlan.direction) !== 'NO_TRADE'
        ? normalizeSignal(executionPlan.direction)
        : normalizeSignal(analysis.rawSignal || analysis.signal);
}

function resolveEntry(analysis = {}, executionPlan = {}) {
  return num(
    analysis.entryPrice,
    num(
      analysis.tradeStrategy?.plannedEntry,
      num(executionPlan?.levels?.entry, num(executionPlan?.levels?.currentPrice, num(analysis.analysisPrice, num(analysis.price, null))))
    )
  );
}

function extreme(candles = [], field) {
  const values = normalizeCandles(candles).map(candle => candle[field]).filter(Number.isFinite);
  if (!values.length) return null;
  return field === 'low' ? Math.min(...values) : Math.max(...values);
}

function buildStopCandidates({ signal, entry, analysis, executionPlan, candles }) {
  const candidates = [];
  const existingStop = num(analysis.tradeStrategy?.stopLoss, num(analysis.stopLoss, null));
  const invalidation = num(executionPlan?.levels?.invalidation, null);
  const local4 = candles.slice(-4);
  const local8 = candles.slice(-8);
  const local14 = candles.slice(-14);

  candidates.push(existingStop, invalidation);
  if (isLong(signal)) {
    candidates.push(extreme(local4, 'low'), extreme(local8, 'low'), extreme(local14, 'low'));
  } else {
    candidates.push(extreme(local4, 'high'), extreme(local8, 'high'), extreme(local14, 'high'));
  }

  return candidates.filter(value => stopOk(signal, entry, value));
}

function chooseStop({ signal, entry, candidates, atr, profile }) {
  const minRisk = Math.max(entry * profile.minStopPct, atr * profile.atrStop);
  const maxRisk = Math.max(minRisk * 1.35, entry * profile.maxStopPct);
  const ranked = candidates
    .map(price => ({ price, risk: Math.abs(entry - price) }))
    .filter(item => item.risk >= minRisk * 0.95)
    .sort((a, b) => a.risk - b.risk);
  const balanced = ranked.find(item => item.risk <= maxRisk * 1.2);
  if (balanced) {
    return {
      stopLoss: balanced.price,
      risk: balanced.risk,
      source: 'estrutura_local'
    };
  }

  const risk = ranked.length ? maxRisk : minRisk;
  return {
    stopLoss: isLong(signal) ? entry - risk : entry + risk,
    risk,
    source: ranked.length ? 'risco_capado_por_regime' : 'atr_minimo_por_regime'
  };
}

function makeTarget(signal, entry, risk, multiple) {
  return isLong(signal) ? entry + risk * multiple : entry - risk * multiple;
}

function existingTargets(analysis = {}) {
  return [
    num(analysis.tradeStrategy?.takeProfit, num(analysis.takeProfit, null)),
    num(analysis.tradeStrategy?.takeProfit2, num(analysis.takeProfit2, null)),
    num(analysis.tradeStrategy?.takeProfit3, num(analysis.takeProfit3, null))
  ];
}

function normalizeTargets({ signal, entry, risk, analysis, profile }) {
  const existing = existingTargets(analysis);
  const targets = [];

  const target1 = existing[0];
  const rr1 = targetOk(signal, entry, target1) ? Math.abs(target1 - entry) / risk : 0;
  const tp1TooFar = rr1 > 2.2 && analysis.tpSource !== 'Mathematical RR 3:1';

  if (targetOk(signal, entry, target1) && rr1 >= profile.targetRs[0] * 0.95 && !tp1TooFar) {
    targets.push(target1);
  } else {
    targets.push(makeTarget(signal, entry, risk, profile.targetRs[0]));
  }

  const target2 = existing[1];
  if (tp1TooFar) {
    // Se o TP1 estrutural original era muito longe, ele é empurrado para TP2
    targets.push(target1);
  } else if (targetOk(signal, entry, target2) && (isLong(signal) ? target2 > targets[0] : target2 < targets[0])) {
    targets.push(target2);
  } else {
    targets.push(makeTarget(signal, entry, risk, profile.targetRs[1]));
  }

  const target3 = existing[2];
  if (tp1TooFar) {
    if (targetOk(signal, entry, target2) && (isLong(signal) ? target2 > targets[1] : target2 < targets[1])) {
      targets.push(target2);
    } else {
      targets.push(makeTarget(signal, entry, risk, profile.targetRs[2]));
    }
  } else if (targetOk(signal, entry, target3) && (isLong(signal) ? target3 > targets[1] : target3 < targets[1])) {
    targets.push(target3);
  } else {
    targets.push(makeTarget(signal, entry, risk, profile.targetRs[2]));
  }

  for (let index = 1; index < targets.length; index += 1) {
    if (isLong(signal) && targets[index] <= targets[index - 1]) {
      targets[index] = makeTarget(signal, entry, risk, profile.targetRs[index]);
    }
    if (!isLong(signal) && targets[index] >= targets[index - 1]) {
      targets[index] = makeTarget(signal, entry, risk, profile.targetRs[index]);
    }
  }

  return targets;
}

export function buildRegimeExecutionPlan({
  analysis = {},
  executionPlan = {},
  hybridTrigger = {},
  preferredSignal = null,
  klines5m = [],
  klines1m = []
} = {}) {
  const signal = resolveDirection({ analysis, executionPlan, hybridTrigger, preferredSignal });
  const entry = resolveEntry(analysis, executionPlan);
  if (!VALID_SIGNALS.has(signal) || !(entry > 0)) {
    return { valid: false, reason: 'NO_EXECUTABLE_DIRECTION_OR_ENTRY', signal, entry: entry || 0 };
  }

  const route = resolveRoute(analysis, executionPlan, hybridTrigger);
  const profile = PROFILES[route] || PROFILES.UNKNOWN;
  const candles = normalizeCandles(klines5m).length >= 6
    ? normalizeCandles(klines5m)
    : normalizeCandles(klines1m);
  const atr = Math.max(
    calcAtr(candles, 14),
    num(analysis.atr, 0) || 0,
    entry * profile.minStopPct
  );
  const stopCandidates = buildStopCandidates({ signal, entry, analysis, executionPlan, candles });
  const stopPlan = chooseStop({ signal, entry, candidates: stopCandidates, atr, profile });
  const targets = normalizeTargets({ signal, entry, risk: stopPlan.risk, analysis, profile });
  const rr = Math.abs(targets[0] - entry) / stopPlan.risk;
  const valid = stopOk(signal, entry, stopPlan.stopLoss) && targetOk(signal, entry, targets[0]) && rr >= profile.targetRs[0] * 0.95;

  return {
    valid,
    signal,
    route,
    profile: profile.label,
    entry,
    stopLoss: stopPlan.stopLoss,
    takeProfit1: targets[0],
    takeProfit2: targets[1],
    takeProfit3: targets[2],
    riskReward: rr,
    atr,
    stopSource: stopPlan.source,
    tpSource: 'Regime Execution Plan',
    reason: valid
      ? `Plano por regime: ${profile.label}`
      : 'REGIME_PLAN_INVALID'
  };
}

export function applyRegimeExecutionPlanToSignal({
  analysis = {},
  executionPlan = {},
  hybridTrigger = {},
  preferredSignal = null,
  klines5m = [],
  klines1m = []
} = {}) {
  const plan = buildRegimeExecutionPlan({ analysis, executionPlan, hybridTrigger, preferredSignal, klines5m, klines1m });
  if (!plan.valid) {
    return {
      signal: analysis,
      plan,
      applied: false
    };
  }

  const originalReason = analysis.reason || analysis.signalReason || null;
  const originalExecutionBlockers = Array.isArray(analysis.executionBlockers)
    ? [...analysis.executionBlockers]
    : [];
  const executionMode = String(hybridTrigger.executionMode || executionPlan.executionMode || '').toUpperCase();
  const targetOnlyScoutPlan = executionMode === 'SCOUT' && [
    originalReason,
    ...originalExecutionBlockers
  ].some(reason => /TARGET_ZONE_RR_TOO_LOW|TP1_MATHEMATICAL_NOT_EXECUTABLE|NO_QUALIFIED_TARGET|NO_STRUCTURAL_LIQUIDITY_TARGET/i.test(String(reason || '')));
  const effectiveReason = targetOnlyScoutPlan
    ? 'SCOUT_REGIME_TARGET_PLAN'
    : originalReason || plan.reason;

  const tradeStrategy = {
    ...(analysis.tradeStrategy || {}),
    entry: plan.entry,
    plannedEntry: plan.entry,
    stopLoss: plan.stopLoss,
    takeProfit: plan.takeProfit1,
    takeProfit2: plan.takeProfit2,
    takeProfit3: plan.takeProfit3,
    targetMetadata: [plan.takeProfit1, plan.takeProfit2, plan.takeProfit3].map(price => {
      const observed = analysis.tradePlan?.targets?.find(target => target.price === price && target.structural === true);
      return observed || { price, source: 'SETUP_AWARE', mathematical: true, structural: false,
        reason: 'Projecao do plano por regime; nao nivel estrutural observado' };
    }),
    riskReward: plan.riskReward.toFixed(2),
    tpSource: plan.tpSource,
    stopLossReason: `Stop por ${plan.stopSource} para ${plan.profile}.`,
    takeProfitReason: `Alvos por R minimo do regime (${plan.profile}).`,
    hasStructuralTarget: analysis.tradeStrategy?.hasStructuralTarget === true,
    hasStructuralTP1: analysis.tradeStrategy?.hasStructuralTP1 === true,
    hasOperationalTarget: true,
    targetPlanType: 'regime_execution_plan',
    qualifiedSetupAwareTP: true,
    regimeExecutionPlan: plan
  };

  return {
    applied: true,
    plan,
    signal: {
      ...analysis,
      signal: plan.signal,
      rawSignal: plan.signal,
      direction: plan.signal,
      entryPrice: plan.entry,
      stopLoss: plan.stopLoss,
      takeProfit1: plan.takeProfit1,
      takeProfit: plan.takeProfit1,
      takeProfit2: plan.takeProfit2,
      takeProfit3: plan.takeProfit3,
      tradeStrategy,
      hybridTrigger,
      executionPlan,
      reason: effectiveReason,
      signalReason: effectiveReason,
      executionOverride: targetOnlyScoutPlan
        ? {
            type: 'SCOUT_REGIME_TARGET_PLAN',
            originalReason,
            originalExecutionBlockers,
            executionMode,
            justification: plan.reason
          }
        : analysis.executionOverride,
      executionWarnings: [
        ...new Set([
          ...(analysis.executionWarnings || []),
          'REGIME_EXECUTION_PLAN_BUILT',
          ...(targetOnlyScoutPlan ? ['SCOUT_TARGET_BLOCKER_PRESERVED_AS_AUDIT_CONTEXT'] : [])
        ])
      ]
    }
  };
}
