import test from 'node:test';
import assert from 'node:assert/strict';
import { compareCandles } from '../../../audit_results/andros_fase1_validacao_20261108/compare.mjs';

const step = 900000, start = 1800000000000;
const bar = i => ({ openTime: start + i * step, closeTime: start + (i + 1) * step,
  open: 100, high: 102, low: 99, close: 101, volume: 3 });
test('identical, ordered candles match', () => assert.equal(compareCandles([bar(0), bar(1)], [bar(0), bar(1)], step).status, 'MATCH'));
test('reports price and volume differences instead of replacing values', () => {
  const out = compareCandles([bar(0)], [{ ...bar(0), close: 100, volume: 4 }], step);
  assert.equal(out.status, 'DIFFERENT'); assert.deepEqual(out.differences[0].fields, ['close', 'volume']);
});
test('missing or extra candle is not a match', () => {
  assert.equal(compareCandles([bar(0), bar(1)], [bar(0)], step).status, 'DIFFERENT');
  assert.equal(compareCandles([bar(0)], [bar(0), bar(1)], step).status, 'DIFFERENT');
});
test('invalid, duplicated, reordered, gapped or empty series cannot be a match', () => {
  for (const rows of [[], [bar(0), bar(0)], [bar(1), bar(0)], [bar(0), bar(2)],
    [{ ...bar(0), high: 1 }], [{ ...bar(0), volume: null }], [{ ...bar(0), closeTime: bar(0).closeTime - 1 }]]) {
    assert.notEqual(compareCandles(rows, rows, step).status, 'MATCH');
  }
});
