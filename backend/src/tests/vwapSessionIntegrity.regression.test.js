import test from 'node:test';
import assert from 'node:assert/strict';
import { calcVWAP } from '../services/analysis/indicators.js';

const day = Date.UTC(2026, 9, 15);
const bar = (minutes) => ({ time: day + minutes * 60000, open: 100, high: 102, low: 98, close: 100, volume: 10 });

test('VWAP does not label a partial UTC window as a complete session', () => {
  const partial = calcVWAP([bar(60), bar(65), bar(70)], { timeframe: '5m' });
  assert.equal(partial.anchorType, 'UTC_PARTIAL_WINDOW');
  assert.equal(partial.sessionComplete, false);
  const complete = calcVWAP([bar(0), bar(5), bar(10)], { timeframe: '5m' });
  assert.equal(complete.anchorType, 'UTC_SESSION');
  assert.equal(complete.sessionComplete, true);
  const gaps = calcVWAP([bar(0), bar(5), bar(15)], { timeframe: '5m' });
  assert.notEqual(gaps.sessionComplete, true);
  const unknown = calcVWAP([{ open: 100, high: 102, low: 98, close: 100, volume: 10 }]);
  assert.notEqual(unknown.sessionComplete, true);
  const missingTimeframe = calcVWAP([bar(0), bar(5), bar(10)]);
  assert.equal(missingTimeframe.anchorType, 'UTC_WINDOW_UNVERIFIED');
  assert.equal(missingTimeframe.sessionComplete, null);
});
