import { CANDLE_TIMEFRAME_MS } from './candleIntegrity.js';

// Do not impose crypto gap rules on exchange sessions, weekends or holidays.
// Explicit provider closure/session timestamps take precedence; unknown closure
// is not permission to use the last observed quote as a confirmed candle.
export function prepareTraditionalTechnicalData(rows = [], timeframe = '1d', asOf = Date.now()) {
  const malformed = !Array.isArray(rows) || rows.some(row => !row || typeof row !== 'object');
  rows = Array.isArray(rows) ? rows.filter(row => row && typeof row === 'object') : [];
  const observation = rows.at(-1) ? { price: rows.at(-1).close, confirmed: false } : null;
  const duration = CANDLE_TIMEFRAME_MS[timeframe];
  const closed = rows.filter(row => {
    if (row.isClosed === false) return false;
    const end = row.sessionCloseTime ?? row.closeTime;
    if (end != null) return end !== '' && Number.isFinite(Number(end)) && Number(end) <= asOf;
    if (row.isClosed === true) return true;
    const start = row.openTime ?? row.time ?? row.timestamp;
    return start != null && duration && Number.isFinite(Number(start)) && Number(start) + duration <= asOf;
  });
  const times = closed.map(row => row.openTime ?? row.time ?? row.timestamp);
  const ordered = times.every((time, i) => time == null || Number.isFinite(Number(time)) &&
    (i === 0 || times[i - 1] == null || Number(time) > Number(times[i - 1])));
  const valid = !malformed && ordered && closed.every(row => [row.open, row.high, row.low, row.close].every(Number.isFinite) &&
    row.low <= Math.min(row.open, row.close) && row.high >= Math.max(row.open, row.close) && row.low <= row.high && row.close > 0);
  const ready = valid && closed.length >= 21;
  return { candles: ready ? closed : [], observation,
    readiness: { ready, status: !valid ? 'INVALID' : ready ? 'READY' : 'INSUFFICIENT_CLOSED_CANDLES',
      closedCount: closed.length, required: { ema9: 9, ema21: 21, rsi14: 15 },
      closurePolicy: 'PROVIDER_SESSION_OR_CONSERVATIVE_INTERVAL', calendarGapsAccepted: true } };
}
