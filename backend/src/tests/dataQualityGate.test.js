import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDataQualityGate } from '../services/analysis/index.js';

function candles(count) {
  return Array.from({ length: count }, (_, index) => ({
    time: index * 60_000,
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
    closed15m: candles(50)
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
    closed15m: candles(50)
  });

  assert.equal(result.executionAllowed, true);
  assert.deepEqual(result.hardBlockers, []);
  assert.ok(result.softBlockers.includes('HTF_DATA_DEGRADED_SCOUT_ONLY'));
  assert.deepEqual(result.degradedHtf, ['4h', '1d']);
});
