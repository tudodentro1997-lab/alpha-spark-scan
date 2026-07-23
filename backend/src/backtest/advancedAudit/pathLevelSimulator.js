function num(value, fallback = null) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeSide(value) {
  const upper = String(value || '').toUpperCase();
  if (upper.includes('LONG') || upper === 'BUY') return 'LONG';
  if (upper.includes('SHORT') || upper === 'SELL') return 'SHORT';
  return 'NO_TRADE';
}

function validGeometry(side, entry, stop, targets) {
  if (!(entry > 0 && stop > 0 && targets.length)) return false;
  if (side === 'LONG') return stop < entry && targets.every(target => target > entry);
  if (side === 'SHORT') return stop > entry && targets.every(target => target < entry);
  return false;
}

function touched(candle, price) {
  return num(candle.low, Infinity) <= price && num(candle.high, -Infinity) >= price;
}

function favorableClose(side, close, level) {
  return side === 'LONG' ? close >= level : close <= level;
}

function adverseHit(side, candle, stop) {
  return side === 'LONG' ? num(candle.low, Infinity) <= stop : num(candle.high, -Infinity) >= stop;
}

function targetHit(side, candle, target) {
  return side === 'LONG' ? num(candle.high, -Infinity) >= target : num(candle.low, Infinity) <= target;
}

function rMultiple(side, entry, stop, exit) {
  const risk = Math.abs(entry - stop);
  if (!(risk > 0)) return 0;
  const pnl = side === 'LONG' ? exit - entry : entry - exit;
  return pnl / risk;
}

function priceMfeR(side, averageEntry, stop, highest, lowest) {
  const risk = Math.abs(averageEntry - stop);
  if (!(risk > 0)) return { mfeR: 0, maeR: 0 };
  return side === 'LONG'
    ? { mfeR: (highest - averageEntry) / risk, maeR: (lowest - averageEntry) / risk }
    : { mfeR: (averageEntry - lowest) / risk, maeR: (averageEntry - highest) / risk };
}

function weightedAverage(fills) {
  const total = fills.reduce((sum, fill) => sum + fill.weight, 0);
  if (!(total > 0)) return null;
  return fills.reduce((sum, fill) => sum + fill.price * fill.weight, 0) / total;
}

function closeResult({ side, fills, stop, exits, highest, lowest, status, closeReason, candlesHeld, fillStatus }) {
  const filledWeight = fills.reduce((sum, fill) => sum + fill.weight, 0);
  const averageEntry = weightedAverage(fills);
  if (!(filledWeight > 0) || !(averageEntry > 0)) {
    return {
      status: 'NOT_FILLED',
      closeReason: 'ENTRY_NOT_TOUCHED',
      fillStatus,
      fills,
      exits: [],
      grossResultR: 0,
      resultR: 0,
      maxFavorableR: 0,
      maxAdverseR: 0,
      candlesHeld: 0,
      averageEntry: null,
      filledWeight: 0
    };
  }
  const grossResultR = exits.reduce((sum, exit) => {
    const normalizedWeight = exit.weight / filledWeight;
    return sum + rMultiple(side, averageEntry, stop, exit.price) * normalizedWeight;
  }, 0);
  const excursions = priceMfeR(side, averageEntry, stop, highest, lowest);
  return {
    status,
    closeReason,
    fillStatus,
    fills,
    exits,
    averageEntry,
    filledWeight: Number(filledWeight.toFixed(6)),
    grossResultR: Number(grossResultR.toFixed(6)),
    resultR: Number(grossResultR.toFixed(6)),
    maxFavorableR: Number(excursions.mfeR.toFixed(6)),
    maxAdverseR: Number(excursions.maeR.toFixed(6)),
    candlesHeld
  };
}

function normalizedTargets(targets = []) {
  return [...new Set(targets.map(Number).filter(value => Number.isFinite(value) && value > 0))];
}

export function simulateSingleEntryPlan({
  side,
  entry,
  stop,
  targets = [],
  futureCandles = [],
  targetWeights = [0.5, 0.25, 0.25]
} = {}) {
  const direction = normalizeSide(side);
  const e = num(entry);
  const s = num(stop);
  const tps = normalizedTargets(targets).slice(0, 3);
  if (!validGeometry(direction, e, s, tps)) return { status: 'INVALID', closeReason: 'INVALID_PLAN_GEOMETRY', invalidReason: 'INVALID_PLAN_GEOMETRY' };
  const fills = [];
  const exits = [];
  let remaining = 1;
  let highest = e;
  let lowest = e;
  let filledAtIndex = null;
  let activeStop = s;

  for (let index = 0; index < futureCandles.length; index += 1) {
    const candle = futureCandles[index];
    if (filledAtIndex == null) {
      if (!touched(candle, e)) continue;
      filledAtIndex = index;
      fills.push({ layer: 1, weight: 1, price: e, timestamp: candle.time ?? candle.timestamp ?? candle.openTime ?? null, reason: 'PLANNED_ENTRY_TOUCHED' });
    }
    highest = Math.max(highest, num(candle.high, highest));
    lowest = Math.min(lowest, num(candle.low, lowest));

    // Conservador: quando stop e alvo aparecem no mesmo candle, o stop vence.
    if (adverseHit(direction, candle, activeStop)) {
      exits.push({ weight: remaining, price: activeStop, reason: 'STOP', timestamp: candle.time ?? candle.timestamp ?? null });
      return closeResult({
        side: direction,
        fills,
        stop: s,
        exits,
        highest,
        lowest,
        status: 'CLOSED',
        closeReason: exits.some(exit => exit.reason.startsWith('TP')) ? 'PARTIALS_THEN_STOP' : 'STOP_LOSS_HIT',
        candlesHeld: index - filledAtIndex + 1,
        fillStatus: 'FULL'
      });
    }

    for (let targetIndex = exits.filter(exit => exit.reason.startsWith('TP')).length; targetIndex < tps.length; targetIndex += 1) {
      const target = tps[targetIndex];
      if (!targetHit(direction, candle, target)) break;
      const plannedWeight = targetWeights[targetIndex] ?? (targetIndex === tps.length - 1 ? remaining : 0);
      const weight = Math.min(remaining, targetIndex === tps.length - 1 ? remaining : plannedWeight);
      if (!(weight > 0)) continue;
      exits.push({ weight, price: target, reason: `TP${targetIndex + 1}`, timestamp: candle.time ?? candle.timestamp ?? null });
      remaining = Math.max(0, remaining - weight);
      if (targetIndex === 0) activeStop = e;
      if (remaining <= 1e-9) {
        return closeResult({
          side: direction,
          fills,
          stop: s,
          exits,
          highest,
          lowest,
          status: 'CLOSED',
          closeReason: 'ALL_TARGETS_FILLED',
          candlesHeld: index - filledAtIndex + 1,
          fillStatus: 'FULL'
        });
      }
    }
  }

  if (filledAtIndex == null) return closeResult({ side: direction, fills, stop: s, exits, highest, lowest, status: 'NOT_FILLED', closeReason: 'ENTRY_NOT_TOUCHED', candlesHeld: 0, fillStatus: 'NONE' });
  const last = futureCandles[futureCandles.length - 1];
  const mark = num(last?.close, e);
  exits.push({ weight: remaining, price: mark, reason: 'HORIZON_MARK', timestamp: last?.time ?? last?.timestamp ?? null });
  return closeResult({
    side: direction,
    fills,
    stop: s,
    exits,
    highest,
    lowest,
    status: 'EXPIRED',
    closeReason: 'HORIZON_MARK',
    candlesHeld: futureCandles.length - filledAtIndex,
    fillStatus: 'FULL'
  });
}

export function simulateLayeredEntryPlan({
  side,
  entry,
  stop,
  targets = [],
  futureCandles = [],
  layerWeights = [0.3, 0.3, 0.4],
  confirmationR = 0.25,
  retestToleranceR = 0.15,
  targetWeights = [0.5, 0.25, 0.25]
} = {}) {
  const direction = normalizeSide(side);
  const e = num(entry);
  const s = num(stop);
  const tps = normalizedTargets(targets).slice(0, 3);
  if (!validGeometry(direction, e, s, tps)) return { status: 'INVALID', closeReason: 'INVALID_PLAN_GEOMETRY', invalidReason: 'INVALID_PLAN_GEOMETRY' };
  const initialRisk = Math.abs(e - s);
  const confirmationLevel = direction === 'LONG' ? e + initialRisk * confirmationR : e - initialRisk * confirmationR;
  const retestLow = e - initialRisk * retestToleranceR;
  const retestHigh = e + initialRisk * retestToleranceR;
  const fills = [];
  const exits = [];
  let filledAtIndex = null;
  let confirmationSeen = false;
  let retestSeenAfterConfirmation = false;
  let remaining = 0;
  let highest = e;
  let lowest = e;
  let activeStop = s;

  for (let index = 0; index < futureCandles.length; index += 1) {
    const candle = futureCandles[index];
    const close = num(candle.close);
    if (!fills.length && touched(candle, e)) {
      fills.push({ layer: 1, weight: layerWeights[0], price: e, timestamp: candle.time ?? candle.timestamp ?? null, reason: 'AGGRESSIVE_INITIAL_ENTRY' });
      remaining += layerWeights[0];
      filledAtIndex = index;
    }
    if (!fills.length) continue;

    highest = Math.max(highest, num(candle.high, highest));
    lowest = Math.min(lowest, num(candle.low, lowest));

    if (adverseHit(direction, candle, activeStop)) {
      exits.push({ weight: remaining, price: activeStop, reason: 'STOP', timestamp: candle.time ?? candle.timestamp ?? null });
      return closeResult({
        side: direction,
        fills,
        stop: s,
        exits,
        highest,
        lowest,
        status: 'CLOSED',
        closeReason: exits.some(exit => exit.reason.startsWith('TP')) ? 'PARTIALS_THEN_STOP' : 'STOP_LOSS_HIT',
        candlesHeld: index - filledAtIndex + 1,
        fillStatus: fills.length === 3 ? 'FULL_LAYERED' : 'PARTIAL_LAYERED'
      });
    }

    if (fills.length === 1 && favorableClose(direction, close, confirmationLevel)) {
      fills.push({ layer: 2, weight: layerWeights[1], price: close, timestamp: candle.time ?? candle.timestamp ?? null, reason: 'CONFIRMATION_CLOSE' });
      remaining += layerWeights[1];
      confirmationSeen = true;
    }

    if (confirmationSeen && fills.length === 2) {
      const retestTouched = num(candle.low, Infinity) <= retestHigh && num(candle.high, -Infinity) >= retestLow;
      if (retestTouched) retestSeenAfterConfirmation = true;
      const reclaim = retestSeenAfterConfirmation && favorableClose(direction, close, e);
      const continuation = favorableClose(direction, close, direction === 'LONG' ? confirmationLevel + initialRisk * 0.2 : confirmationLevel - initialRisk * 0.2);
      if (reclaim || continuation) {
        fills.push({ layer: 3, weight: layerWeights[2], price: close, timestamp: candle.time ?? candle.timestamp ?? null, reason: reclaim ? 'RETEST_RECLAIM' : 'CONTINUATION_CONFIRMATION' });
        remaining += layerWeights[2];
      }
    }

    const averageEntry = weightedAverage(fills);
    const completedTargets = exits.filter(exit => exit.reason.startsWith('TP')).length;
    for (let targetIndex = completedTargets; targetIndex < tps.length; targetIndex += 1) {
      const target = tps[targetIndex];
      if (!targetHit(direction, candle, target)) break;
      const totalFilled = fills.reduce((sum, fill) => sum + fill.weight, 0);
      const plannedWeight = totalFilled * (targetWeights[targetIndex] ?? 0);
      const weight = Math.min(remaining, targetIndex === tps.length - 1 ? remaining : plannedWeight);
      if (!(weight > 0)) continue;
      exits.push({ weight, price: target, reason: `TP${targetIndex + 1}`, timestamp: candle.time ?? candle.timestamp ?? null });
      remaining = Math.max(0, remaining - weight);
      if (targetIndex === 0 && averageEntry > 0) activeStop = averageEntry;
      if (remaining <= 1e-9) {
        return closeResult({
          side: direction,
          fills,
          stop: s,
          exits,
          highest,
          lowest,
          status: 'CLOSED',
          closeReason: 'ALL_TARGETS_FILLED',
          candlesHeld: index - filledAtIndex + 1,
          fillStatus: fills.length === 3 ? 'FULL_LAYERED' : 'PARTIAL_LAYERED'
        });
      }
    }
  }

  if (!fills.length) return closeResult({ side: direction, fills, stop: s, exits, highest, lowest, status: 'NOT_FILLED', closeReason: 'ENTRY_NOT_TOUCHED', candlesHeld: 0, fillStatus: 'NONE' });
  const last = futureCandles[futureCandles.length - 1];
  const mark = num(last?.close, weightedAverage(fills));
  exits.push({ weight: remaining, price: mark, reason: 'HORIZON_MARK', timestamp: last?.time ?? last?.timestamp ?? null });
  return closeResult({
    side: direction,
    fills,
    stop: s,
    exits,
    highest,
    lowest,
    status: 'EXPIRED',
    closeReason: 'HORIZON_MARK',
    candlesHeld: futureCandles.length - filledAtIndex,
    fillStatus: fills.length === 3 ? 'FULL_LAYERED' : 'PARTIAL_LAYERED'
  });
}
