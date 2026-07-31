export function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeReplaySignal(signal = '') {
  const raw = String(signal || '').toUpperCase();
  if (raw.includes('LONG')) return 'LONG';
  if (raw.includes('SHORT')) return 'SHORT';
  return 'NO_TRADE';
}

export function classifyFrozenPlanResult(result = '') {
  const normalized = String(result || '').toUpperCase();
  const partial = normalized.includes('THEN_SL');
  return {
    result: normalized,
    isWin: !partial && (normalized.startsWith('WIN') || normalized.startsWith('TP')),
    isLoss: normalized.startsWith('LOSS') || normalized.startsWith('SL'),
    hasTp1: normalized.includes('TP1'),
    tp1ThenSl: normalized === 'WIN_TP1_THEN_SL',
    partialWin: partial,
    sameCandleLoss: normalized === 'LOSS_SL_SAME_CANDLE',
    expired: normalized.includes('EXPIRED'),
    notFilled: normalized === 'NOT_FILLED'
  };
}

export function mapRouteToGroup(routeKey, setupType) {
  const text = [routeKey, setupType].filter(Boolean).join(' ').toLowerCase();
  if (text.includes('squeeze')) return 'squeeze';
  if (text.includes('reversal') || text.includes('reverse')) return 'reversal';
  if (text.includes('breakout') || text.includes('breakdown')) return 'breakout';
  return 'trend';
}

export function classifyTradeType(signal = {}) {
  const decision = signal.features?.decision || {};
  const marketRegime = signal.features?.marketRegime || {};
  const lifecycle = signal.features?.movementLifecycle || {};
  const entryTiming = signal.features?.entryTiming || {};
  const text = [
    decision.setupType,
    decision.rawSetupType,
    decision.tradeContext?.tradeType,
    signal.setupType,
    signal.rawSetupType,
    signal.tradeContext?.tradeType,
    signal.routeKey,
    signal.route,
    signal.routeLabel,
    signal.dominantRegime,
    marketRegime.dominantRegime,
    lifecycle.phase,
    entryTiming.phase
  ].filter(Boolean).join(' ').toUpperCase();

  if (/PULLBACK|REJECTION|RETEST/.test(text)) return 'pullback';
  if (/REVERSAL|REVERSE|CHOCH/.test(text)) return 'reversal';
  if (/BREAKOUT|BREAKDOWN|ROMPIMENTO/.test(text)) return 'breakout';
  if (/SQUEEZE|COMPRESSION|COMPRESSAO/.test(text)) return 'squeeze';
  if (/RANGE|LATERAL/.test(text)) return 'range';
  if (/CONTINUATION|TREND|CONTINUACAO|TENDENCIA|BOS/.test(text)) return 'continuation';
  return 'unclassified';
}

export function evaluateFrozenPlan({
  side,
  entry,
  stopLoss,
  takeProfits = [],
  futureCandles = [],
  maxCandles = 288,
  entryPolicy = 'touch',
  entryAlreadyFilled = false,
  partialWeights = null
} = {}) {
  const direction = normalizeReplaySignal(side);
  const frozenEntry = num(entry);
  const stop = num(stopLoss);
  const targets = (takeProfits || []).map(Number).filter(value => Number.isFinite(value) && value > 0).slice(0, 3);
  const invalid = [];
  if (direction !== 'LONG' && direction !== 'SHORT') invalid.push('SEM_DIRECAO');
  if (!(frozenEntry > 0)) invalid.push('SEM_ENTRADA');
  if (!(stop > 0)) invalid.push('SEM_STOP');
  if (!targets.length) invalid.push('SEM_TP');
  if (direction === 'LONG' && stop >= frozenEntry) invalid.push('STOP_INVALIDO_LONG');
  if (direction === 'SHORT' && stop <= frozenEntry) invalid.push('STOP_INVALIDO_SHORT');
  if (invalid.length) {
    return {
      result: 'INVALID_PROTECTION',
      filled: false,
      targetHit: false,
      targetLevel: '',
      stopHit: false,
      candlesToResult: '',
      pnlR: 0,
      maxFavorableR: 0,
      maxAdverseR: 0,
      invalidReason: invalid.join('|'),
      pnlRAvailable: false
    };
  }

  const risk = Math.abs(frozenEntry - stop);
  const targetRewardR = (targetIndex) => {
    const target = targets[targetIndex];
    if (!(target > 0) || !(risk > 0)) return targetIndex + 1;
    return Math.abs(target - frozenEntry) / risk;
  };
  let maxFavorableR = 0;
  let maxAdverseR = 0;
  let highestTarget = 0;
  let filled = entryAlreadyFilled === true || entryPolicy === 'market';
  let fillCandleIndex = filled ? -1 : null;
  const horizon = futureCandles.slice(0, Math.max(1, Math.round(num(maxCandles, 288))));
  const normalizedWeights = Array.isArray(partialWeights)
    ? partialWeights.slice(0, targets.length).map(Number)
    : null;
  const weightsValid = normalizedWeights?.length === targets.length &&
    normalizedWeights.every(weight => Number.isFinite(weight) && weight >= 0) &&
    Math.abs(normalizedWeights.reduce((sum, weight) => sum + weight, 0) - 1) <= 1e-6;

  const realizedPnlR = (targetCount, stopped = false) => {
    if (targets.length === 1) return stopped ? -1 : targetRewardR(0);
    if (!weightsValid) return null;
    let realized = 0;
    let closedWeight = 0;
    for (let targetIndex = 0; targetIndex < targetCount; targetIndex += 1) {
      const weight = normalizedWeights[targetIndex];
      realized += weight * targetRewardR(targetIndex);
      closedWeight += weight;
    }
    if (stopped) realized -= Math.max(0, 1 - closedWeight);
    return Number(realized.toFixed(4));
  };

  for (let i = 0; i < horizon.length; i += 1) {
    const candle = horizon[i];
    const high = num(candle.high);
    const low = num(candle.low);
    if (!filled) {
      const touchedEntry = low <= frozenEntry && high >= frozenEntry;
      if (!touchedEntry) continue;
      filled = true;
      fillCandleIndex = i;
    }
    const favorable = direction === 'LONG' ? high - frozenEntry : frozenEntry - low;
    const adverse = direction === 'LONG' ? frozenEntry - low : high - frozenEntry;
    maxFavorableR = Math.max(maxFavorableR, favorable / risk);
    maxAdverseR = Math.max(maxAdverseR, adverse / risk);

    const stopHit = direction === 'LONG' ? low <= stop : high >= stop;
    let targetHitThisCandle = false;
    for (let targetIndex = highestTarget; targetIndex < targets.length; targetIndex += 1) {
      const target = targets[targetIndex];
      const hit = direction === 'LONG' ? high >= target : low <= target;
      if (!hit) break;
      highestTarget = targetIndex + 1;
      targetHitThisCandle = true;
    }

    if (stopHit && targetHitThisCandle) {
      return {
        result: 'LOSS_SL_SAME_CANDLE',
        filled: true,
        targetHit: false,
        targetLevel: '',
        stopHit: true,
        candlesToResult: i + 1,
        candlesToFill: fillCandleIndex == null ? 0 : fillCandleIndex + 1,
        pnlR: -1,
        pnlRAvailable: true,
        potentialPnlR: maxFavorableR,
        maxFavorableR,
        maxAdverseR,
        invalidReason: ''
      };
    }
    if (stopHit) {
      return {
        result: highestTarget > 0 ? `WIN_TP${highestTarget}_THEN_SL` : 'LOSS_SL',
        filled: true,
        targetHit: highestTarget > 0,
        targetLevel: highestTarget > 0 ? `TP${highestTarget}` : '',
        stopHit: true,
        candlesToResult: i + 1,
        candlesToFill: fillCandleIndex == null ? 0 : fillCandleIndex + 1,
        pnlR: highestTarget > 0 ? realizedPnlR(highestTarget, true) : -1,
        pnlRAvailable: highestTarget === 0 || targets.length === 1 || weightsValid,
        potentialPnlR: maxFavorableR,
        maxFavorableR,
        maxAdverseR,
        invalidReason: ''
      };
    }
    if (highestTarget >= targets.length) {
      return {
        result: `WIN_TP${highestTarget}`,
        filled: true,
        targetHit: true,
        targetLevel: `TP${highestTarget}`,
        stopHit: false,
        candlesToResult: i + 1,
        candlesToFill: fillCandleIndex == null ? 0 : fillCandleIndex + 1,
        pnlR: realizedPnlR(highestTarget, false),
        pnlRAvailable: targets.length === 1 || weightsValid,
        potentialPnlR: maxFavorableR,
        maxFavorableR,
        maxAdverseR,
        invalidReason: ''
      };
    }
  }

  if (!filled) {
    return {
      result: 'NOT_FILLED',
      filled: false,
      targetHit: false,
      targetLevel: '',
      stopHit: false,
      candlesToResult: horizon.length,
      candlesToFill: null,
      pnlR: null,
      pnlRAvailable: false,
      potentialPnlR: 0,
      maxFavorableR: 0,
      maxAdverseR: 0,
      invalidReason: ''
    };
  }

  return {
    result: highestTarget > 0 ? `WIN_TP${highestTarget}_EXPIRED` : 'EXPIRED',
    filled: true,
    targetHit: highestTarget > 0,
    targetLevel: highestTarget > 0 ? `TP${highestTarget}` : '',
    stopHit: false,
    candlesToResult: horizon.length,
    candlesToFill: fillCandleIndex == null ? 0 : fillCandleIndex + 1,
    pnlR: highestTarget > 0 ? realizedPnlR(highestTarget, false) : 0,
    pnlRAvailable: highestTarget === 0 || targets.length === 1 || weightsValid,
    potentialPnlR: maxFavorableR,
    maxFavorableR,
    maxAdverseR,
    invalidReason: ''
  };
}
