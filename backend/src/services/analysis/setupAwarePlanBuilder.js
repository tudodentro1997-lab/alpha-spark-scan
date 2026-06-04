const VALID_SIGNALS = new Set(['LONG', 'SHORT']);

const PROFILES = {
  REVERSAL: {
    minStopPct: 0.0045,
    maxStopPct: 0.020,
    atrStop: 0.50,
    targetRs: [0.75, 1.25, 2.0],
    minFirstR: 0.7,
    label: 'reversao'
  },
  PULLBACK: {
    minStopPct: 0.0105,
    maxStopPct: 0.052,
    atrStop: 1.35,
    targetRs: [0.95, 1.75, 2.7],
    minFirstR: 0.75,
    label: 'pullback'
  },
  CONTINUATION: {
    minStopPct: 0.0100,
    maxStopPct: 0.052,
    atrStop: 1.30,
    targetRs: [0.95, 1.75, 2.8],
    minFirstR: 0.75,
    label: 'continuacao'
  },
  BREAKOUT: {
    minStopPct: 0.0065,
    maxStopPct: 0.034,
    atrStop: 0.80,
    targetRs: [0.80, 1.45, 2.4],
    minFirstR: 0.65,
    label: 'rompimento'
  },
  SQUEEZE: {
    minStopPct: 0.0065,
    maxStopPct: 0.034,
    atrStop: 0.85,
    targetRs: [0.80, 1.45, 2.4],
    minFirstR: 0.65,
    label: 'squeeze'
  },
  DEFAULT: {
    minStopPct: 0.007,
    maxStopPct: 0.038,
    atrStop: 0.80,
    targetRs: [0.90, 1.6, 2.5],
    minFirstR: 0.75,
    label: 'setup'
  }
};

const num = (value, fallback = null) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const isLong = signal => signal === 'LONG';

const targetOk = (signal, entry, target) => (
  Number.isFinite(target) &&
  Number.isFinite(entry) &&
  (isLong(signal) ? target > entry : target < entry)
);

const stopOk = (signal, entry, stop) => (
  Number.isFinite(stop) &&
  Number.isFinite(entry) &&
  (isLong(signal) ? stop < entry : stop > entry)
);

function lastValidCandles(klines = [], count = 20) {
  if (!Array.isArray(klines)) return [];
  return klines
    .filter(k => [k.open, k.high, k.low, k.close].every(v => Number.isFinite(Number(v))))
    .slice(-count);
}

function candleExtreme(klines, field, fallback = null) {
  const values = klines.map(k => num(k[field])).filter(Number.isFinite);
  if (!values.length) return fallback;
  return field === 'low' ? Math.min(...values) : Math.max(...values);
}

export function classifySetupPlan({ directionalDecision = null, stages = {} } = {}) {
  const setup = String(directionalDecision?.setupType || '').toUpperCase();
  const primaryReason = String(directionalDecision?.primaryReason || '').toUpperCase();
  const stage1 = stages?.stage1 || {};
  const regime = String(stages?.marketRegime?.dominantRegime || '').toUpperCase();
  const lifecyclePhase = String(stages?.movementLifecycle?.phase || '').toUpperCase();
  const lifecycleSignal = String(stages?.movementLifecycle?.signalType || '').toUpperCase();

  const text = `${setup} ${primaryReason} ${regime} ${lifecyclePhase} ${lifecycleSignal}`;

  if (/REVERSAL|CHOCH|SWEEP|TURNING/.test(text) || stage1.phase === 'reversal_warning') {
    return 'REVERSAL';
  }
  if (/PULLBACK|REJECTION|RETEST/.test(text) || stage1.phase === 'pullback') {
    return 'PULLBACK';
  }
  if (/BREAKOUT|BREAKDOWN|BOS/.test(text) && !/COMPRESSION|SQUEEZE/.test(text)) {
    return 'BREAKOUT';
  }
  if (/SQUEEZE|COMPRESSION|IGNITION|EARLY_EXPANSION/.test(text)) {
    return 'SQUEEZE';
  }
  if (/CONTINUATION|TREND/.test(text) || stage1.bos) {
    return 'CONTINUATION';
  }
  return 'DEFAULT';
}

function collectStopCandidates({ signal, entry, klines, stages, entryZone, stopZone }) {
  const stage1 = stages?.stage1 || {};
  const last8 = lastValidCandles(klines, 8);
  const last14 = lastValidCandles(klines, 14);
  const last24 = lastValidCandles(klines, 24);
  const candidates = [];

  if (isLong(signal)) {
    candidates.push(
      num(entryZone?.bottom),
      num(stopZone?.bottom),
      num(stage1.protectedLow),
      candleExtreme(last8, 'low'),
      candleExtreme(last14, 'low'),
      candleExtreme(last24, 'low')
    );
    return candidates.filter(value => Number.isFinite(value) && value < entry);
  }

  candidates.push(
    num(entryZone?.top),
    num(stopZone?.top),
    num(stage1.protectedHigh),
    candleExtreme(last8, 'high'),
    candleExtreme(last14, 'high'),
    candleExtreme(last24, 'high')
  );
  return candidates.filter(value => Number.isFinite(value) && value > entry);
}

function chooseStop({ signal, entry, existingStop, candidates, minRisk, maxRisk, warnings }) {
  const existingRisk = Math.abs(entry - existingStop);
  if (stopOk(signal, entry, existingStop) && existingRisk >= minRisk * 0.95 && existingRisk <= maxRisk * 1.10) {
    return { stop: existingStop, source: 'existing_structural_plan', adjusted: false };
  }

  const ranked = candidates
    .map(price => ({ price, risk: Math.abs(entry - price) }))
    .filter(item => item.risk >= minRisk * 0.95)
    .sort((a, b) => a.risk - b.risk);

  const balanced = ranked.find(item => item.risk <= maxRisk * 1.15);
  if (balanced) {
    return { stop: balanced.price, source: 'setup_local_structure', adjusted: true };
  }

  if (ranked.length > 0) {
    warnings.push('SETUP_AWARE_SL_RISK_CAPPED');
    return {
      stop: isLong(signal) ? entry - maxRisk : entry + maxRisk,
      source: 'setup_risk_cap',
      adjusted: true
    };
  }

  warnings.push('SETUP_AWARE_SL_ATR_FALLBACK');
  return {
    stop: isLong(signal) ? entry - minRisk : entry + minRisk,
    source: 'setup_atr_fallback',
    adjusted: true
  };
}

function makeTarget(signal, entry, risk, rMultiple) {
  return isLong(signal) ? entry + (risk * rMultiple) : entry - (risk * rMultiple);
}

function normalizeTargets({ signal, entry, risk, profile, plan, warnings }) {
  const existing = [
    num(plan.takeProfit1),
    num(plan.takeProfit2),
    num(plan.takeProfit3)
  ];
  const currentRr = targetOk(signal, entry, existing[0]) ? Math.abs(existing[0] - entry) / risk : 0;
  
  // Limita o TP1 estrutural se estiver muito longe (> 2.2R) e nao for matematico puro
  const tp1TooFar = currentRr > 2.2 && plan.tpSource !== 'Mathematical RR 3:1';
  const keepTp1 = currentRr >= profile.minFirstR && !tp1TooFar;

  const targets = [];
  if (keepTp1) {
    targets.push(existing[0]);
  } else {
    targets.push(makeTarget(signal, entry, risk, profile.targetRs[0]));
    warnings.push('SETUP_AWARE_TP1_REBUILT');
  }

  if (tp1TooFar) {
    // Se o TP1 estrutural original era muito longe, ele é empurrado para TP2
    targets.push(existing[0]);
    // E o TP2 estrutural vira TP3 se for válido e maior que o novo TP2
    targets.push(targetOk(signal, entry, existing[1])
      && (isLong(signal) ? existing[1] > targets[1] : existing[1] < targets[1])
      ? existing[1]
      : makeTarget(signal, entry, risk, profile.targetRs[2]));
  } else {
    const minTp2 = makeTarget(signal, entry, risk, profile.targetRs[1]);
    const minTp3 = makeTarget(signal, entry, risk, profile.targetRs[2]);

    targets.push(targetOk(signal, entry, existing[1])
      && (isLong(signal) ? existing[1] > targets[0] : existing[1] < targets[0])
      ? existing[1]
      : minTp2);

    targets.push(targetOk(signal, entry, existing[2])
      && (isLong(signal) ? existing[2] > targets[1] : existing[2] < targets[1])
      ? existing[2]
      : minTp3);
  }

  return {
    takeProfit1: targets[0],
    takeProfit2: targets[1],
    takeProfit3: targets[2],
    targetRr: Math.abs(targets[0] - entry) / risk,
    rebuilt: !keepTp1
  };
}

export function refineSetupAwarePlan({
  signal,
  currentPrice,
  atr = 0,
  klines = [],
  stages = {},
  directionalDecision = null,
  entryZone = null,
  stopZone = null,
  plan = {}
} = {}) {
  const entry = num(plan.entry, num(currentPrice, 0));
  if (!VALID_SIGNALS.has(signal) || !(entry > 0)) {
    return { ...plan, adjusted: false, valid: false, setupClass: 'NONE', warnings: [] };
  }

  const setupClass = classifySetupPlan({ directionalDecision, stages });
  const profile = PROFILES[setupClass] || PROFILES.DEFAULT;
  const warnings = [];
  const minRisk = Math.max(num(atr, 0) * profile.atrStop, entry * profile.minStopPct);
  const maxRisk = Math.max(minRisk * 1.4, entry * profile.maxStopPct);
  const existingStop = num(plan.stopLoss);
  const candidates = collectStopCandidates({ signal, entry, klines, stages, entryZone, stopZone });
  const preserveStructuralStop = ['CONTINUATION', 'PULLBACK'].includes(setupClass)
    && existingStop > 0
    && stopOk(signal, entry, existingStop)
    && Math.abs(entry - existingStop) >= minRisk * 0.95;
  const chosenStop = preserveStructuralStop
    ? { stop: existingStop, source: 'existing_structural_plan', adjusted: false }
    : chooseStop({
      signal,
      entry,
      existingStop,
      candidates,
      minRisk,
      maxRisk,
      warnings
    });

  const stopLoss = chosenStop.stop;
  const risk = Math.abs(entry - stopLoss);
  const targetPlan = normalizeTargets({ signal, entry, risk, profile, plan, warnings });
  const adjusted = chosenStop.adjusted || targetPlan.rebuilt;
  const valid = stopOk(signal, entry, stopLoss) && targetOk(signal, entry, targetPlan.takeProfit1) && risk > 0;

  const tpSource = targetPlan.rebuilt
    ? `Setup-Aware ${setupClass} RR`
    : plan.tpSource;

  return {
    ...plan,
    entry,
    stopLoss,
    takeProfit1: targetPlan.takeProfit1,
    takeProfit2: targetPlan.takeProfit2,
    takeProfit3: targetPlan.takeProfit3,
    adjusted,
    valid,
    setupClass,
    profile: profile.label,
    warnings,
    riskAmount: risk,
    riskRewardRatio: targetPlan.targetRr,
    tpSource,
    slAnchor: chosenStop.adjusted ? chosenStop.source : plan.slAnchor,
    slReason: chosenStop.adjusted
      ? `SL adaptado ao setup de ${profile.label}: invalida se romper a estrutura local.`
      : plan.slReason,
    tpReason: targetPlan.rebuilt
      ? `TPs adaptados ao setup de ${profile.label}, usando alvos em R para nao depender de alvo estrutural inexistente.`
      : plan.tpReason,
    targetQuality: targetPlan.rebuilt ? 'setup_aware' : 'existing',
    targetMinRMet: targetPlan.targetRr >= profile.minFirstR
  };
}
