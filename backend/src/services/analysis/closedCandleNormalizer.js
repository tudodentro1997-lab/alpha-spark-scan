const TIMEFRAME_MS = Object.freeze({
  '1m': 60_000, '3m': 180_000, '5m': 300_000, '15m': 900_000,
  '30m': 1_800_000, '1h': 3_600_000, '4h': 14_400_000,
  '1d': 86_400_000, '1w': 604_800_000,
});

export const CLOSED_CANDLE_NORMALIZER_VERSION = 'CLOSED_CANDLES_V1';

function finite(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function openTimeOf(candle) {
  return finite(Array.isArray(candle) ? candle[0] : candle?.openTime ?? candle?.time ?? candle?.timestamp);
}

function cloneWithMetadata(candle, metadata) {
  if (!Array.isArray(candle)) return { ...candle, ...metadata };
  const clone = [...candle];
  Object.assign(clone, metadata);
  return clone;
}

export function normalizeClosedCandles({ candles = [], timeframe, asOfTime, source = 'unknown', inputContract = 'RAW_OHLCV' } = {}) {
  const durationMs = TIMEFRAME_MS[String(timeframe || '').toLowerCase()];
  const asOfMs = finite(asOfTime);
  if (!durationMs) throw new Error(`UNSUPPORTED_CANDLE_TIMEFRAME:${timeframe}`);
  if (asOfMs === null) throw new Error('CANDLE_AS_OF_TIME_REQUIRED');

  const input = Array.isArray(candles) ? candles : [];
  const indexed = input.map(candle => ({ candle, openTime: openTimeOf(candle) }));
  if (indexed.some(item => item.openTime === null)) throw new Error('CANDLE_OPEN_TIME_REQUIRED');
  for (let index = 1; index < indexed.length; index += 1) {
    if (indexed[index].openTime < indexed[index - 1].openTime) throw new Error('CANDLE_TIMESTAMPS_OUT_OF_ORDER');
  }

  const seen = new Set();
  const closed = [];
  let discardedOpenCandles = 0;
  let discardedDuplicates = 0;
  let detectedGaps = 0;
  let previousOpenTime = null;

  for (const item of indexed) {
    if (seen.has(item.openTime)) {
      discardedDuplicates += 1;
      continue;
    }
    seen.add(item.openTime);
    const explicitCloseTime = finite(item.candle?.closeTime);
    const closeTime = explicitCloseTime ?? item.openTime + durationMs;
    if (closeTime > asOfMs) {
      discardedOpenCandles += 1;
      continue;
    }
    if (previousOpenTime !== null && item.openTime - previousOpenTime > durationMs) detectedGaps += 1;
    previousOpenTime = item.openTime;
    closed.push(cloneWithMetadata(item.candle, {
      openTime: item.openTime,
      time: item.candle?.time ?? item.openTime,
      closeTime,
      closeTimeDerived: explicitCloseTime === null,
      isClosed: true,
    }));
  }

  const last = closed[closed.length - 1] || null;
  return {
    candles: closed,
    telemetry: {
      source, inputContract, timeframe, asOfTime: asOfMs,
      inputCandleCount: input.length, closedCandleCount: closed.length,
      discardedOpenCandles, discardedDuplicates, detectedGaps,
      maxCandleOpenTime: last?.openTime ?? null,
      maxCandleCloseTime: last?.closeTime ?? null,
      normalizerVersion: CLOSED_CANDLE_NORMALIZER_VERSION,
    },
  };
}

export function resolveAnalysisAsOfTime({ data = {}, options = {} } = {}) {
  const explicit = finite(options.asOfTime ?? data.asOfTime ?? data.timestamp ?? data.ticker?.timestamp);
  if (explicit !== null) return explicit;
  if (options.backtestMode === true) throw new Error('BACKTEST_AS_OF_TIME_REQUIRED');
  return Date.now();
}
