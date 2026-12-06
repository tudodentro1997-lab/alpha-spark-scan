import test from 'node:test';
import assert from 'node:assert/strict';
import { pastControl, futureOutcome } from '../../../audit_results/andros_fase1_coorte_20261107/labels.mjs';

const step = 900000, start = 1800000000000;
const bar = (i, close = 100) => ({ openTime: start + i * step, closeTime: start + (i + 1) * step,
  open: close, high: close + 1, low: close - 1, close, volume: 1, isClosed: true });
const past = Array.from({ length: 25 }, (_, i) => bar(i));
test('flat history is a bounded control, not a trend confirmation', () => {
  const result = pastControl(past); assert.equal(result.label, 'WITHIN_2ATR'); assert.equal(result.atr, 2);
});
test('insufficient, malformed, missing volume, gap and duplicate reject past', () => {
  for (const rows of [past.slice(1), past.filter((_, i) => i !== 10), past.map((v, i) => i === 8 ? past[7] : v),
    past.map((v, i) => i === 8 ? { ...v, volume: null } : v), past.map((v, i) => i === 8 ? { ...v, high: 0 } : v)]) {
    assert.equal(pastControl(rows).label, 'UNAVAILABLE');
  }
});
test('future upper, lower, ambiguous and no touch are distinct', () => {
  const base = past.at(-1).closeTime;
  const future = Array.from({ length: 8 }, (_, i) => ({ ...bar(25 + i), openTime: base + i * step, closeTime: base + (i + 1) * step }));
  assert.equal(futureOutcome(future, base, 100, 2).label, 'NEITHER');
  assert.equal(futureOutcome([{ ...future[0], high: 105 }, ...future.slice(1)], base, 100, 2).label, 'UP_FIRST');
  assert.equal(futureOutcome([{ ...future[0], low: 95 }, ...future.slice(1)], base, 100, 2).label, 'DOWN_FIRST');
  assert.equal(futureOutcome([{ ...future[0], high: 105, low: 95 }, ...future.slice(1)], base, 100, 2).label, 'AMBIGUOUS');
  assert.equal(futureOutcome(future.slice(0, 7), base, 100, 2).label, 'UNAVAILABLE');
  assert.equal(futureOutcome(future, base + step, 100, 2).label, 'UNAVAILABLE');
});
test('changing later data cannot change a past control', () => {
  const before = pastControl(past); const future = bar(25, 1000); futureOutcome([future], past.at(-1).closeTime, 100, 2);
  assert.deepEqual(pastControl(past), before);
});
test('price scaling does not change the normalized prior control', () => {
  const rising = past.map((v, i) => ({ ...v, open: 100 + i, high: 101 + i, low: 99 + i, close: 100 + i }));
  const scaled = rising.map(v => ({ ...v, open: v.open * 0.001, high: v.high * 0.001, low: v.low * 0.001, close: v.close * 0.001 }));
  assert.equal(pastControl(rising).label, 'UP_2ATR');
  assert.equal(pastControl(scaled).label, 'UP_2ATR');
});
test('first touch does not change because the opposite barrier is hit later', () => {
  const boundary = past.at(-1).closeTime;
  const rows = Array.from({ length: 8 }, (_, i) => ({ ...bar(25 + i), openTime: boundary + i * step, closeTime: boundary + (i + 1) * step }));
  rows[1].high = 105; rows[2].low = 95;
  assert.equal(futureOutcome(rows, boundary, 100, 2).label, 'UP_FIRST');
});
test('future open candle, duplicate, missing price or zero ATR cannot become a label', () => {
  const boundary = past.at(-1).closeTime;
  const rows = Array.from({ length: 8 }, (_, i) => ({ ...bar(25 + i), openTime: boundary + i * step, closeTime: boundary + (i + 1) * step }));
  assert.equal(futureOutcome(rows.map((v, i) => i === 4 ? { ...v, isClosed: false } : v), boundary, 100, 2).label, 'UNAVAILABLE');
  assert.equal(futureOutcome(rows.map((v, i) => i === 4 ? rows[3] : v), boundary, 100, 2).label, 'UNAVAILABLE');
  assert.equal(futureOutcome(rows, boundary, null, 2).label, 'UNAVAILABLE');
  assert.equal(futureOutcome(rows, boundary, 100, 0).label, 'UNAVAILABLE');
});
