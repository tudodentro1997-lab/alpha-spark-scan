import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDataQualityGate } from '../services/analysis/index.js';

function candles(count, timeframe = '5m') {
  const duration = timeframe === '15m' ? 900000 : 300000;
  return Array.from({ length: count }, (_, index) => ({
    time: index * duration,
    open: 100,
    high: 101,
    low: 99,
    close: 100,
    volume: 10
  }));
}

function timeframeCandles(count, durationMs, start = 0) {
  return Array.from({ length: count }, (_, index) => ({
    time: start + index * durationMs,
    closeTime: start + (index + 1) * durationMs,
    open: 100,
    high: 101,
    low: 99,
    close: 100,
    volume: 10
  }));
}

test('data quality keeps missing HTF as a hard blocker by default', () => {
  const result = buildDataQualityGate({
    selectedTimeframe: '5m',
    executionTimeframe: '5m',
    closed5m: candles(50),
    closed15m: candles(50, '15m')
  });

  assert.equal(result.executionAllowed, false);
  assert.ok(result.hardBlockers.includes('HTF_DATA_INSUFFICIENT'));
});

test('data quality scopes missing HTF to degraded scout context when explicitly requested', () => {
  const result = buildDataQualityGate({
    selectedTimeframe: '5m',
    executionTimeframe: '5m',
    allowDegradedHtfForScout: true,
    closed5m: candles(50),
    closed15m: candles(50, '15m'),
    closed1h: timeframeCandles(50, 3600000)
  });

  assert.equal(result.executionAllowed, true);
  assert.deepEqual(result.hardBlockers, []);
  assert.ok(result.softBlockers.includes('HTF_DATA_DEGRADED_SCOUT_ONLY'));
  assert.deepEqual(result.degradedHtf, ['4h', '1d']);
});

test('data quality blocks execution when a required timeframe contains future data', () => {
  const start = Date.UTC(2026, 0, 1);
  const closed5m = timeframeCandles(50, 5 * 60_000, start);
  const closed4h = timeframeCandles(50, 4 * 60 * 60_000, start);
  const closed1d = timeframeCandles(50, 24 * 60 * 60_000, start);
  const asOfTime = closed5m[closed5m.length - 1].closeTime;

  const result = buildDataQualityGate({
    selectedTimeframe: '5m',
    executionTimeframe: '5m',
    asOfTime,
    closed5m,
    closed4h,
    closed1d
  });

  assert.equal(result.executionAllowed, false);
  assert.ok(result.hardBlockers.includes('HTF_DATA_INTEGRITY_FAILED'));
  assert.deepEqual(result.unsafeRequired.sort(), ['1d', '4h']);
});

test('data quality blocks duplicate candles in the execution timeframe', () => {
  const start = Date.UTC(2026, 0, 1);
  const closed5m = timeframeCandles(50, 5 * 60_000, start);
  closed5m[49] = { ...closed5m[48] };
  const closed4h = timeframeCandles(50, 4 * 60 * 60_000, start - 50 * 4 * 60 * 60_000);
  const closed1d = timeframeCandles(50, 24 * 60 * 60_000, start - 50 * 24 * 60 * 60_000);

  const result = buildDataQualityGate({
    selectedTimeframe: '5m',
    executionTimeframe: '5m',
    asOfTime: start + 50 * 5 * 60_000,
    closed5m,
    closed4h,
    closed1d
  });

  assert.equal(result.executionAllowed, false);
  assert.ok(result.hardBlockers.includes('EXECUTION_TF_DATA_INTEGRITY_FAILED'));
  assert.equal(result.timeframes['5m'].integrity.duplicateTimestamps, 1);
});
