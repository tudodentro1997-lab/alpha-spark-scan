import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeClosedCandles } from '../services/analysis/closedCandleNormalizer.js';

const candle = (openTime, close = 100) => ({ openTime, time: openTime, open: close, high: close + 1, low: close - 1, close, volume: 10 });

test('preserves the last closed candle and removes only the open candle', () => {
  const result = normalizeClosedCandles({
    candles: [candle(0), candle(300_000), candle(600_000)],
    timeframe: '5m',
    asOfTime: 600_000,
  });
  assert.deepEqual(result.candles.map(item => item.openTime), [0, 300_000]);
  assert.equal(result.telemetry.discardedOpenCandles, 1);
  assert.equal(result.telemetry.maxCandleCloseTime, 600_000);
});

test('keeps all candles when the input contains only closed candles', () => {
  const result = normalizeClosedCandles({ candles: [candle(0), candle(300_000)], timeframe: '5m', asOfTime: 600_000 });
  assert.equal(result.candles.length, 2);
});

test('accepts closeTime equal to asOfTime', () => {
  const result = normalizeClosedCandles({ candles: [{ ...candle(0), closeTime: 300_000 }], timeframe: '5m', asOfTime: 300_000 });
  assert.equal(result.candles.length, 1);
});

test('detects duplicates and gaps without inventing candles', () => {
  const result = normalizeClosedCandles({ candles: [candle(0), candle(0), candle(600_000)], timeframe: '5m', asOfTime: 900_000 });
  assert.equal(result.candles.length, 2);
  assert.equal(result.telemetry.discardedDuplicates, 1);
  assert.equal(result.telemetry.detectedGaps, 1);
});

test('rejects timestamps out of order', () => {
  assert.throws(() => normalizeClosedCandles({ candles: [candle(300_000), candle(0)], timeframe: '5m', asOfTime: 600_000 }), /OUT_OF_ORDER/);
});
