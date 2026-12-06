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
  return {
    result: normalized,
    isWin: normalized.startsWith('WIN') || normalized.startsWith('TP'),
    isLoss: normalized.startsWith('LOSS') || normalized.startsWith('SL'),
    hasTp1: normalized.includes('TP1'),
    tp1ThenSl: normalized === 'WIN_TP1_THEN_SL',
    partialWin: normalized.includes('THEN_SL'),
    sameCandleLoss: normalized === 'LOSS_SL_SAME_CANDLE',
    expired: normalized.includes('EXPIRED')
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

function evaluateFrozenPlanPath({
  side,
  entry,
  stopLoss,
  takeProfits = [],
  futureCandles = [],
  maxCandles = 288,
  entryFillPolicy = 'limit_touch_strict'
} = {}) {
  const direction = normalizeReplaySignal(side);
  const frozenEntry = typeof entry === 'boolean' ? 0 : num(entry);
  const stop = typeof stopLoss === 'boolean' ? 0 : num(stopLoss);
  const targets = Array.isArray(takeProfits) ? takeProfits.map(Number) : [];
  const invalid = [];
  if (direction !== 'LONG' && direction !== 'SHORT') invalid.push('SEM_DIRECAO');
  if (!(frozenEntry > 0)) invalid.push('SEM_ENTRADA');
  if (!(stop > 0)) invalid.push('SEM_STOP');
  if (!targets.length) invalid.push('SEM_TP');
  if (targets.length > 3 || targets.some((target, index) => {
    const previous = index === 0 ? frozenEntry : targets[index - 1];
    return !Number.isFinite(target) || target <= 0 || typeof takeProfits[index] === 'boolean' ||
      (direction === 'LONG' ? target <= previous : target >= previous);
  })) invalid.push('TP_GEOMETRY_INVALID');
  if (!['assume_filled', 'limit_touch_strict'].includes(entryFillPolicy)) invalid.push('ENTRY_FILL_POLICY_INVALID');
  if (direction === 'LONG' && stop >= frozenEntry) invalid.push('STOP_INVALIDO_LONG');
  if (direction === 'SHORT' && stop <= frozenEntry) invalid.push('STOP_INVALIDO_SHORT');
  if (invalid.length) {
    return {
      result: 'INVALID_PROTECTION',
      targetHit: false,
      targetLevel: '',
      stopHit: false,
      candlesToResult: '',
      pnlR: 0,
      maxFavorableR: 0,
      maxAdverseR: 0,
      invalidReason: invalid.join('|')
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
  const horizon = Array.isArray(futureCandles) ? futureCandles.slice(0, Math.max(1, Math.round(num(maxCandles, 288)))) : [];
  if (horizon.some((candle, index) => {
    const high = Number(candle?.high), low = Number(candle?.low);
    const timestamp = candle?.openTime ?? candle?.time;
    const previous = horizon[index - 1]?.openTime ?? horizon[index - 1]?.time;
    return candle?.high == null || candle?.low == null || !Number.isFinite(high) || !Number.isFinite(low) || low <= 0 || high < low ||
      (timestamp != null && (!Number.isFinite(Number(timestamp)) || (index > 0 && previous != null && Number(timestamp) <= Number(previous))));
  })) return {
    result: 'INVALID_DATA', entryFilled: false, targetHit: false, stopHit: false, targetLevel: '',
    pnlR: null, maxFavorableR: 0, maxAdverseR: 0, invalidReason: 'INVALID_OR_UNORDERED_CANDLES'
  };
  const requireEntryTouch = String(entryFillPolicy).toLowerCase() === 'limit_touch_strict';
  let entryFilled = !requireEntryTouch;
  let entryFillTimestamp = entryFilled ? null : null;

  for (let i = 0; i < horizon.length; i += 1) {
    const candle = horizon[i];
    const high = num(candle.high);
    const low = num(candle.low);

    if (!entryFilled) {
      const entryTouched = low <= frozenEntry && high >= frozenEntry;
      if (!entryTouched) {
        const invalidated = direction === 'LONG'
          ? low <= stop || high >= targets[0]
          : high >= stop || low <= targets[0];
        if (invalidated) return {
          result: 'INVALIDATED_BEFORE_FILL', entryFilled: false, entryFillTimestamp: null,
          targetHit: false, targetLevel: '', stopHit: false, candlesToResult: i + 1,
          pnlR: 0, maxFavorableR: 0, maxAdverseR: 0, invalidReason: 'EXIT_TOUCHED_BEFORE_FILL'
        };
        continue;
      }

      entryFilled = true;
      entryFillTimestamp = candle.openTime || candle.time || null;
      const stopTouched = direction === 'LONG' ? low <= stop : high >= stop;
      const targetTouched = targets.some(target => direction === 'LONG' ? high >= target : low <= target);
      if (stopTouched || targetTouched) {
        return {
          result: 'ENTRY_AMBIGUOUS_SAME_CANDLE',
          entryFilled,
          entryFillTimestamp,
          targetHit: false,
          targetLevel: '',
          stopHit: false,
          candlesToResult: i + 1,
          pnlR: 0,
          potentialPnlR: 0,
          maxFavorableR: 0,
          maxAdverseR: 0,
          invalidReason: 'ENTRY_AMBIGUOUS_SAME_CANDLE'
        };
      }
      continue;
    }

    const favorable = direction === 'LONG' ? high - frozenEntry : frozenEntry - low;
    const adverse = direction === 'LONG' ? frozenEntry - low : high - frozenEntry;
    maxFavorableR = Math.max(maxFavorableR, favorable / risk);
    maxAdverseR = Math.max(maxAdverseR, adverse / risk);

    const stopHit = direction === 'LONG' ? low <= stop : high >= stop;
    const priorHighestTarget = highestTarget;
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
        result: priorHighestTarget ? `WIN_TP${priorHighestTarget}_THEN_SL` : 'LOSS_SL_SAME_CANDLE',
        entryFilled,
        entryFillTimestamp,
        targetHit: priorHighestTarget > 0,
        targetLevel: priorHighestTarget ? `TP${priorHighestTarget}` : '',
        stopHit: true,
        candlesToResult: i + 1,
        pnlR: priorHighestTarget ? targetRewardR(priorHighestTarget - 1) : -1,
        potentialPnlR: maxFavorableR,
        maxFavorableR,
        maxAdverseR,
        invalidReason: ''
      };
    }
    if (stopHit) {
      return {
        result: highestTarget > 0 ? `WIN_TP${highestTarget}_THEN_SL` : 'LOSS_SL',
        entryFilled,
        entryFillTimestamp,
        targetHit: highestTarget > 0,
        targetLevel: highestTarget > 0 ? `TP${highestTarget}` : '',
        stopHit: true,
        candlesToResult: i + 1,
        pnlR: highestTarget > 0 ? Number(targetRewardR(highestTarget - 1).toFixed(4)) : -1,
        potentialPnlR: maxFavorableR,
        maxFavorableR,
        maxAdverseR,
        invalidReason: ''
      };
    }
    if (highestTarget >= targets.length) {
      return {
        result: `WIN_TP${highestTarget}`,
        entryFilled,
        entryFillTimestamp,
        targetHit: true,
        targetLevel: `TP${highestTarget}`,
        stopHit: false,
        candlesToResult: i + 1,
        pnlR: Number(targetRewardR(highestTarget - 1).toFixed(4)),
        potentialPnlR: maxFavorableR,
        maxFavorableR,
        maxAdverseR,
        invalidReason: ''
      };
    }
  }

  if (!entryFilled) {
    return {
      result: 'NOT_FILLED',
      entryFilled: false,
      entryFillTimestamp: null,
      targetHit: false,
      targetLevel: '',
      stopHit: false,
      candlesToResult: horizon.length,
      pnlR: 0,
      potentialPnlR: 0,
      maxFavorableR: 0,
      maxAdverseR: 0,
      invalidReason: ''
    };
  }

  return {
    result: highestTarget > 0 ? `WIN_TP${highestTarget}_EXPIRED` : 'EXPIRED',
    entryFilled,
    entryFillTimestamp,
    targetHit: highestTarget > 0,
    targetLevel: highestTarget > 0 ? `TP${highestTarget}` : '',
    stopHit: false,
    candlesToResult: horizon.length,
    pnlR: highestTarget > 0 ? Number(targetRewardR(highestTarget - 1).toFixed(4)) : 0,
    potentialPnlR: maxFavorableR,
    maxFavorableR,
    maxAdverseR,
    invalidReason: ''
  };
}

// This evaluator observes a frozen price path, not fills, partial management or account PnL.
export function evaluateFrozenPlan(options = {}) {
  const result = evaluateFrozenPlanPath(options);
  return {
    ...result,
    measurementVersion: 'frozen-path-v3',
    measurementKind: 'PRICE_PATH_OBSERVATION',
    entryFillPolicy: options.entryFillPolicy ?? 'limit_touch_strict',
    entryFilled: result.entryFilled ?? false,
    pathReturnR: result.pnlR,
    pnlR: null,
    realizedPnlR: null,
    pnlUnavailableReason: 'NO_EXECUTION_MANAGEMENT_AND_COST_MODEL'
  };
}
