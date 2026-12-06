import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getCandleCloseTime,
  inspectCandleSeries,
  resolveAnalysisAsOfTime
} from '../services/analysis/candleIntegrity.js';

function candle(openTime, overrides = {}) {
  return {
    openTime,
    open: 100,
    high: 102,
    low: 99,
    close: 101,
    volume: 10,
    ...overrides
  };
}

test('analysis as-of time is the close of the last candle, not its opening', () => {
  const rows = [candle(0), candle(15 * 60_000)];
  assert.equal(resolveAnalysisAsOfTime(rows, '15m'), 30 * 60_000);
  assert.equal(getCandleCloseTime(rows[1], '15m'), 30 * 60_000);
});

test('candle integrity rejects a higher-timeframe candle that closes after the decision', () => {
  const result = inspectCandleSeries([
    candle(0, { closeTime: 4 * 60 * 60_000 })
  ], '4h', 60 * 60_000);

  assert.equal(result.futureClosedCandles, 1);
  assert.equal(result.executionSafe, false);
});

test('candle integrity detects duplicates, ordering and impossible OHLC', () => {
  const result = inspectCandleSeries([
    candle(15 * 60_000),
    candle(15 * 60_000),
    candle(0, { high: 98, low: 99 })
  ], '15m');

  assert.equal(result.duplicateTimestamps, 1);
  assert.ok(result.outOfOrder >= 1);
  assert.equal(result.invalidOhlc, 1);
  assert.equal(result.executionSafe, false);
});
