import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBinanceClosedCandles } from '../../../audit_results/radar_causal_2026_11_05/forwardPilotCandles.mjs';

const step = 300000, start = 1800000000000;
const raw = i => [start + i * step, '100', '102', '99', '101', '10', start + (i + 1) * step - 1];
test('only candles closed before request are returned, including boundary', () => {
  const out = parseBinanceClosedCandles([raw(0), raw(1)], '5m', start + step);
  assert.equal(out.length, 1);
  assert.equal(out[0].closeTime, start + step);
});
test('rejects malformed and nonpositive prices or negative volume', () => {
  for (const patch of [{ 1: '0' }, { 3: '-1' }, { 5: '-1' }, { 4: 'NaN' }, { 2: '1' }]) {
    assert.throws(() => parseBinanceClosedCandles([Object.assign(raw(0), patch)], '5m', start + step));
  }
  assert.throws(() => parseBinanceClosedCandles({}, '5m', start + step));
  assert.throws(() => parseBinanceClosedCandles([raw(0)], 'unknown', start + step));
  assert.throws(() => parseBinanceClosedCandles([Object.assign(raw(0), { 6: NaN })], '5m', start + step));
});
test('rejects gaps, duplicates, inconsistent timestamps and out-of-order candles', () => {
  for (const rows of [[raw(0), raw(2)], [raw(0), raw(0)], [raw(1), raw(0)],
    [Object.assign(raw(0), { 6: start + step })]]) {
    assert.throws(() => parseBinanceClosedCandles(rows, '5m', start + 3 * step));
  }
});
test('zero volume remains observable and is not invented or rejected', () => {
  assert.equal(parseBinanceClosedCandles([Object.assign(raw(0), { 5: '0' })], '5m', start + step)[0].volume, 0);
});
