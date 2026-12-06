export const CANDLE_TIMEFRAME_MS = Object.freeze({
  '1m': 60_000,
  '3m': 3 * 60_000,
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '30m': 30 * 60_000,
  '1h': 60 * 60_000,
  '4h': 4 * 60 * 60_000,
  '1d': 24 * 60 * 60_000,
  '1w': 7 * 24 * 60 * 60_000
});

export function selectClosedCandles(candles) {
  if (!Array.isArray(candles) || candles.length === 0) return [];
  const hasExplicitClosure = candles.some(candle => candle && typeof candle === 'object' && Object.hasOwn(candle, 'isClosed'));
  if (hasExplicitClosure) return candles.filter(candle => candle?.isClosed === true);
  return candles.length > 1 ? candles.slice(0, -1) : [];
}

function finiteNumber(value) {
  if (value == null || (typeof value === 'string' && !value.trim()) || typeof value === 'boolean' || typeof value === 'object') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function getCandleOpenTime(candle) {
  return finiteNumber(candle?.openTime ?? candle?.time ?? candle?.timestamp ?? candle?.[0]);
}

export function getCandleCloseTime(candle, timeframe) {
  const explicit = finiteNumber(candle?.closeTime ?? candle?.closeTimestamp);
  if (explicit != null) return explicit;
  const openTime = getCandleOpenTime(candle);
  const duration = CANDLE_TIMEFRAME_MS[String(timeframe || '').toLowerCase()];
  return openTime != null && Number.isFinite(duration) ? openTime + duration : null;
}

export function resolveAnalysisAsOfTime(candles = [], timeframe) {
  if (!Array.isArray(candles) || candles.length === 0) return null;
  return getCandleCloseTime(candles[candles.length - 1], timeframe);
}

export function inspectCandleSeries(candles = [], timeframe, asOfTime = null, { requireVolume = true, requireContinuity = true } = {}) {
  const rows = Array.isArray(candles) ? candles : [];
  const duration = CANDLE_TIMEFRAME_MS[String(timeframe || '').toLowerCase()] || null;
  const decisionTime = finiteNumber(asOfTime);
  const seenOpenTimes = new Set();
  let duplicateTimestamps = 0;
  let outOfOrder = 0;
  let futureClosedCandles = 0;
  let invalidOhlc = 0;
  let invalidVolume = 0;
  let missingVolume = 0;
  let misalignedIntervals = 0;
  let missingTimestamp = 0;
  let gapCount = 0;
  let previousOpenTime = null;
  let lastCloseTime = null;

  for (const candle of rows) {
    const openTime = getCandleOpenTime(candle);
    const closeTime = getCandleCloseTime(candle, timeframe);
    if (openTime == null || closeTime == null) {
      missingTimestamp += 1;
    } else {
      if (seenOpenTimes.has(openTime)) duplicateTimestamps += 1;
      seenOpenTimes.add(openTime);
      if (previousOpenTime != null) {
        if (openTime <= previousOpenTime) outOfOrder += 1;
        if (duration && openTime - previousOpenTime > duration) gapCount += 1;
        if (duration && openTime > previousOpenTime && (openTime - previousOpenTime) % duration !== 0) misalignedIntervals += 1;
      }
      previousOpenTime = openTime;
      lastCloseTime = closeTime;
      if (decisionTime != null && closeTime > decisionTime) futureClosedCandles += 1;
    }

    const open = finiteNumber(candle?.open ?? candle?.[1]);
    const high = finiteNumber(candle?.high ?? candle?.[2]);
    const low = finiteNumber(candle?.low ?? candle?.[3]);
    const close = finiteNumber(candle?.close ?? candle?.[4]);
    if (
      open == null || high == null || low == null || close == null ||
      Math.min(open, high, low, close) <= 0 || high < Math.max(open, low, close) || low > Math.min(open, high, close)
    ) {
      invalidOhlc += 1;
    }
    const volume = finiteNumber(candle?.volume ?? candle?.[5]);
    if (volume == null) missingVolume += 1;
    if (volume != null && volume < 0) invalidVolume += 1;
  }

  const stalenessMs = decisionTime != null && lastCloseTime != null
    ? Math.max(0, decisionTime - lastCloseTime)
    : null;
  const stale = duration != null && stalenessMs != null && stalenessMs > duration * 2;
  const hardIssueCount = duplicateTimestamps + outOfOrder + futureClosedCandles + invalidOhlc + invalidVolume + missingTimestamp
    + (requireVolume ? missingVolume : 0) + (requireContinuity ? gapCount + misalignedIntervals : 0);

  return {
    timeframe,
    count: rows.length,
    lastCloseTime,
    asOfTime: decisionTime,
    duplicateTimestamps,
    outOfOrder,
    futureClosedCandles,
    invalidOhlc,
    invalidVolume,
    missingVolume,
    misalignedIntervals,
    missingTimestamp,
    gapCount,
    stalenessMs,
    stale,
    executionSafe: hardIssueCount === 0 && !stale
  };
}
