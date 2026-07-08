export const isFiniteNumber = value => typeof value === 'number' && Number.isFinite(value);

export function toClosedCandles(candles = []) {
  return (Array.isArray(candles) ? candles : [])
    .filter(candle => candle?.isClosed !== false && candle?.closed !== false && candle?.isFinal !== false)
    .filter(candle => [candle?.open, candle?.high, candle?.low, candle?.close].every(value => Number.isFinite(Number(value))))
    .map(candle => ({
      ...candle,
      open: Number(candle.open),
      high: Number(candle.high),
      low: Number(candle.low),
      close: Number(candle.close),
      volume: Number(candle.volume || 0)
    }));
}

export function last(candles = [], offset = 0) {
  return candles[candles.length - 1 - offset] || null;
}

export function average(values = []) {
  const nums = values.filter(isFiniteNumber);
  return nums.length ? nums.reduce((sum, value) => sum + value, 0) / nums.length : 0;
}

export function clamp(value, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return min;
  return Math.max(min, Math.min(max, parsed));
}

export function calcATR(candles = [], period = 14) {
  const closed = toClosedCandles(candles);
  if (closed.length < period + 1) return 0;
  const ranges = [];
  for (let i = 1; i < closed.length; i++) {
    const c = closed[i];
    const prev = closed[i - 1];
    ranges.push(Math.max(
      c.high - c.low,
      Math.abs(c.high - prev.close),
      Math.abs(c.low - prev.close)
    ));
  }
  return average(ranges.slice(-period));
}

export function avgVolume(candles = [], period = 20) {
  return average(toClosedCandles(candles).slice(-period).map(candle => candle.volume));
}

export function candleBodyRatio(candle) {
  const range = Number(candle?.high || 0) - Number(candle?.low || 0);
  if (range <= 0) return 0;
  return Math.abs(Number(candle.close || 0) - Number(candle.open || 0)) / range;
}

export function wickRatios(candle) {
  const high = Number(candle?.high || 0);
  const low = Number(candle?.low || 0);
  const open = Number(candle?.open || 0);
  const close = Number(candle?.close || 0);
  const range = high - low;
  if (range <= 0) return { upper: 0, lower: 0 };
  return {
    upper: (high - Math.max(open, close)) / range,
    lower: (Math.min(open, close) - low) / range
  };
}

export function directionIsLong(direction) {
  return direction === 'LONG';
}

export function validDirectionalPlan(direction, entry, stopLoss, takeProfit = []) {
  const tp1 = Array.isArray(takeProfit) ? takeProfit[0] : takeProfit;
  if (!['LONG', 'SHORT'].includes(direction)) return false;
  if (![entry, stopLoss, tp1].every(isFiniteNumber)) return false;
  return directionIsLong(direction)
    ? stopLoss < entry && tp1 > entry
    : stopLoss > entry && tp1 < entry;
}

export function riskReward(direction, entry, stopLoss, takeProfit = []) {
  const tp1 = Array.isArray(takeProfit) ? takeProfit[0] : takeProfit;
  if (!validDirectionalPlan(direction, entry, stopLoss, [tp1])) return null;
  const risk = Math.abs(entry - stopLoss);
  if (risk <= 0) return null;
  return Number((Math.abs(tp1 - entry) / risk).toFixed(2));
}

export function makeEntryZone(price, atr = 0, widthAtr = 0.18) {
  if (!isFiniteNumber(price) || price <= 0) return null;
  const width = Math.max(price * 0.001, Number(atr || 0) * widthAtr);
  return {
    bottom: Number((price - width).toPrecision(12)),
    top: Number((price + width).toPrecision(12)),
    midpoint: Number(price.toPrecision(12))
  };
}

export function nearestLevel(levels = {}, side, price) {
  const pool = [
    ...(Array.isArray(levels[side]) ? levels[side] : []),
    ...(Array.isArray(levels.keyLevels) ? levels.keyLevels.filter(level => level?.type === side) : [])
  ];
  const values = pool
    .map(level => Number(level?.price ?? level))
    .filter(isFiniteNumber);
  if (!values.length || !isFiniteNumber(price)) return null;
  return values.sort((a, b) => Math.abs(a - price) - Math.abs(b - price))[0];
}

export function classifyBias(candles = []) {
  const closed = toClosedCandles(candles);
  if (closed.length < 20) return 'MIXED';
  const recent = closed.slice(-20);
  const first = recent[0].close;
  const current = last(recent).close;
  const highsUp = last(recent).high > recent[Math.floor(recent.length / 2)].high;
  const lowsUp = last(recent).low > recent[Math.floor(recent.length / 2)].low;
  const change = first > 0 ? (current - first) / first : 0;
  if (Math.abs(change) < 0.012) return 'RANGE';
  if (change > 0 && highsUp && lowsUp) return 'BULLISH';
  if (change < 0 && !highsUp && !lowsUp) return 'BEARISH';
  return 'MIXED';
}

export function stableSignalId({ symbol, timeframe, direction, pattern, phase, entryZone }) {
  const zone = entryZone
    ? `${roundKey(entryZone.bottom)}:${roundKey(entryZone.top)}`
    : 'nozone';
  return [symbol, timeframe, direction, pattern || 'nopattern', phase || 'nophase', zone].join('|');
}

function roundKey(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed.toPrecision(8) : 'na';
}
