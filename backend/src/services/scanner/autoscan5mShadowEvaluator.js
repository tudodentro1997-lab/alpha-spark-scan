const HORIZONS_MS = Object.freeze({
  '30m': 30 * 60 * 1000,
  '2h': 2 * 60 * 60 * 1000,
  '4h': 4 * 60 * 60 * 1000,
  '8h': 8 * 60 * 60 * 1000
});

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function timestampMs(value) {
  const parsed = number(value);
  if (parsed !== null && parsed > 0) return parsed < 1_000_000_000_000 ? parsed * 1000 : parsed;
  const date = Date.parse(value || '');
  return Number.isFinite(date) ? date : null;
}

function normalizeCandle(candle) {
  if (Array.isArray(candle)) {
    return {
      timestamp: timestampMs(candle[0]),
      open: number(candle[1]),
      high: number(candle[2]),
      low: number(candle[3]),
      close: number(candle[4]),
      isClosed: true
    };
  }
  return {
    timestamp: timestampMs(candle?.timestamp ?? candle?.openTime ?? candle?.time),
    open: number(candle?.open),
    high: number(candle?.high),
    low: number(candle?.low),
    close: number(candle?.close),
    isClosed: candle?.isClosed !== false
  };
}

function validCandle(candle) {
  return candle.isClosed &&
    candle.timestamp > 0 &&
    [candle.open, candle.high, candle.low, candle.close].every(value => value !== null && value > 0) &&
    candle.high >= candle.low;
}

function favorableMove(direction, entry, price) {
  return direction === 'LONG' ? price - entry : entry - price;
}

function adverseMove(direction, entry, price) {
  return direction === 'LONG' ? entry - price : price - entry;
}

export function evaluateAutoscan5mShadowSnapshot(snapshot = {}, candles = [], options = {}) {
  const candidate = snapshot.candidate5m || {};
  const direction = candidate.direction;
  const decisionTimestamp = timestampMs(candidate.antiRepaint?.candleTimestamp);
  const plannedEntry = number(candidate.entry);
  const stopLoss = number(candidate.stopLoss);
  const tp1 = number(candidate.takeProfit?.[0]);
  const future = (candles || [])
    .map(normalizeCandle)
    .filter(validCandle)
    .filter(candle => decisionTimestamp !== null && candle.timestamp > decisionTimestamp)
    .sort((a, b) => a.timestamp - b.timestamp);

  if (!['LONG', 'SHORT'].includes(direction) || !decisionTimestamp || !plannedEntry || !stopLoss || !tp1 || future.length === 0) {
    return {
      snapshotId: snapshot.snapshotId || null,
      status: 'INSUFFICIENT_REPLAY_DATA',
      evaluatedAt: options.evaluatedAt || new Date().toISOString(),
      candlesUsed: 0
    };
  }

  // The decision used the previous closed candle. Earliest possible fill is
  // the next candle open, never the decision candle itself.
  const entry = future[0].open;
  const risk = Math.abs(entry - stopLoss);
  const geometryValid = direction === 'LONG'
    ? stopLoss < entry && tp1 > entry
    : stopLoss > entry && tp1 < entry;
  if (!(risk > 0) || !geometryValid) {
    return {
      snapshotId: snapshot.snapshotId || null,
      status: 'INVALID_REPLAY_GEOMETRY',
      evaluatedAt: options.evaluatedAt || new Date().toISOString(),
      candlesUsed: future.length,
      entry
    };
  }

  let maxFavorable = 0;
  let maxAdverse = 0;
  let firstTpIndex = null;
  let firstStopIndex = null;
  for (let index = 0; index < future.length; index++) {
    const candle = future[index];
    const favorablePrice = direction === 'LONG' ? candle.high : candle.low;
    const adversePrice = direction === 'LONG' ? candle.low : candle.high;
    maxFavorable = Math.max(maxFavorable, favorableMove(direction, entry, favorablePrice));
    maxAdverse = Math.max(maxAdverse, adverseMove(direction, entry, adversePrice));
    const tpHit = direction === 'LONG' ? candle.high >= tp1 : candle.low <= tp1;
    const stopHit = direction === 'LONG' ? candle.low <= stopLoss : candle.high >= stopLoss;
    if (stopHit && firstStopIndex === null) firstStopIndex = index;
    if (tpHit && firstTpIndex === null) firstTpIndex = index;
    if (tpHit || stopHit) break;
  }

  const sameCandleCollision = firstTpIndex !== null && firstTpIndex === firstStopIndex;
  const tp1BeforeStop = firstTpIndex !== null &&
    (firstStopIndex === null || firstTpIndex < firstStopIndex) &&
    !sameCandleCollision;
  const stopBeforeTp1 = firstStopIndex !== null && !tp1BeforeStop;
  const grossResultR = tp1BeforeStop
    ? Math.abs(tp1 - entry) / risk
    : stopBeforeTp1
      ? -1
      : favorableMove(direction, entry, future[future.length - 1].close) / risk;
  const roundTripCostPct = Math.max(0, Number(options.roundTripCostPct || 0));
  const costR = entry > 0 ? (entry * roundTripCostPct / 100) / risk : 0;
  const horizons = {};
  for (const [label, duration] of Object.entries(HORIZONS_MS)) {
    const eligible = future.filter(candle => candle.timestamp <= decisionTimestamp + duration);
    const last = eligible[eligible.length - 1];
    horizons[label] = last ? {
      close: last.close,
      movePct: Number((favorableMove(direction, entry, last.close) / entry * 100).toFixed(4)),
      favorable: favorableMove(direction, entry, last.close) > 0
    } : null;
  }

  return {
    version: 'autoscan-5m-shadow-outcome-v1',
    snapshotId: snapshot.snapshotId || null,
    status: tp1BeforeStop ? 'TP1_BEFORE_STOP' : stopBeforeTp1 ? 'STOP_BEFORE_TP1' : 'OPEN_AT_WINDOW_END',
    evaluatedAt: options.evaluatedAt || new Date().toISOString(),
    decisionTimestamp,
    firstReplayCandleTimestamp: future[0].timestamp,
    candlesUsed: future.length,
    direction,
    plannedEntry,
    replayEntry: entry,
    stopLoss,
    takeProfit1: tp1,
    sameCandleCollision,
    intrabarPolicy: 'STOP_FIRST_CONSERVATIVE',
    mfe: maxFavorable,
    mae: maxAdverse,
    mfeR: Number((maxFavorable / risk).toFixed(4)),
    maeR: Number((maxAdverse / risk).toFixed(4)),
    grossResultR: Number(grossResultR.toFixed(4)),
    costR: Number(costR.toFixed(4)),
    netResultR: Number((grossResultR - costR).toFixed(4)),
    tp1BeforeStop,
    horizons
  };
}

export function summarizeAutoscan5mOutcomes(outcomes = []) {
  const valid = (outcomes || []).filter(outcome => Number.isFinite(Number(outcome?.netResultR)));
  const wins = valid.filter(outcome => Number(outcome.netResultR) > 0);
  const losses = valid.filter(outcome => Number(outcome.netResultR) < 0);
  const grossProfit = wins.reduce((sum, outcome) => sum + Number(outcome.netResultR), 0);
  const grossLoss = Math.abs(losses.reduce((sum, outcome) => sum + Number(outcome.netResultR), 0));
  let equityR = 0;
  let peakR = 0;
  let maxDrawdownR = 0;
  for (const outcome of valid) {
    equityR += Number(outcome.netResultR);
    peakR = Math.max(peakR, equityR);
    maxDrawdownR = Math.max(maxDrawdownR, peakR - equityR);
  }
  const horizonAccuracy = {};
  for (const label of Object.keys(HORIZONS_MS)) {
    const available = valid.map(outcome => outcome.horizons?.[label]).filter(Boolean);
    horizonAccuracy[label] = {
      samples: available.length,
      favorable: available.filter(item => item.favorable === true).length,
      rate: available.length
        ? Number((available.filter(item => item.favorable === true).length / available.length * 100).toFixed(2))
        : null
    };
  }
  return {
    samples: valid.length,
    wins: wins.length,
    losses: losses.length,
    open: valid.filter(outcome => outcome.status === 'OPEN_AT_WINDOW_END').length,
    winRate: valid.length ? Number((wins.length / valid.length * 100).toFixed(2)) : null,
    profitFactor: grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(4)) : null,
    expectancyR: valid.length
      ? Number((valid.reduce((sum, outcome) => sum + Number(outcome.netResultR), 0) / valid.length).toFixed(4))
      : null,
    maxDrawdownR: Number(maxDrawdownR.toFixed(4)),
    averageMfeR: valid.length
      ? Number((valid.reduce((sum, outcome) => sum + Number(outcome.mfeR || 0), 0) / valid.length).toFixed(4))
      : null,
    averageMaeR: valid.length
      ? Number((valid.reduce((sum, outcome) => sum + Number(outcome.maeR || 0), 0) / valid.length).toFixed(4))
      : null,
    horizonAccuracy
  };
}
