import test from 'node:test';
import assert from 'node:assert/strict';
import { selectClosedCandles } from '../services/analysis/candleIntegrity.js';
import { researchReplayRuntime } from '../../scripts/lib/researchReplayRuntime.mjs';

const legacySafeSlice = arr => {
  if (!Array.isArray(arr) || arr.length === 0) return [];
  if (arr.some(c => c && typeof c === 'object' && Object.hasOwn(c, 'isClosed'))) return arr.filter(c => c?.isClosed === true);
  return arr.length > 1 ? arr.slice(0, -1) : [];
};
const candle = (i, isClosed = true) => ({ openTime: i * 3600000, closeTime: (i + 1) * 3600000,
  open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i, volume: 1000, isClosed });

test('closed candle selection preserves the original engine contract', () => {
  for (const input of [null, [], [candle(0)], [candle(0), candle(1)], [candle(0), candle(1, false)],
    [{ close: 1 }, { close: 2 }], [candle(0), { close: 2 }], [candle(0, false), candle(1, false)]]) {
    assert.deepEqual(selectClosedCandles(input), legacySafeSlice(input));
  }
});

test('latest closed candle is preserved and the open candle excluded without mutating input', () => {
  const input = [candle(0), candle(1), candle(2, false)];
  const before = JSON.stringify(input);
  assert.deepEqual(selectClosedCandles(input), input.slice(0, 2));
  assert.equal(selectClosedCandles(input.slice(0, 2)).at(-1).closeTime, candle(1).closeTime);
  assert.equal(JSON.stringify(input), before);
});

test('prefilter and engine share closed input for closed-only and open-last feeds', async () => {
  const rt = researchReplayRuntime({ sourceRoot: process.cwd(), safeFs: {}, realm: 'context' });
  const seen = [];
  rt.mocks['backend/src/services/analysis/smartMoney.js'] = {
    detectStructure: rows => { seen.push(rows.map(row => row.closeTime)); return { trend: 'bullish' }; },
    calculateSqueeze: () => ({ isSqueeze: false })
  };
  try {
    const { structurePrefilter } = await rt.import('backend/src/services/scanner/prefilter.js');
    const closed = Array.from({ length: 55 }, (_, i) => candle(i));
    const asset = { base: 'BTC', marketType: 'spot' };
    assert.equal(structurePrefilter(asset, closed, { fixedCycleAsset: true }).pass, true);
    assert.equal(structurePrefilter(asset, [...closed, candle(55, false)], { fixedCycleAsset: true }).pass, true);
    assert.equal(seen[0].at(-1), closed.at(-1).closeTime);
    assert.equal(seen[1].at(-1), closed.at(-1).closeTime);
    assert.deepEqual(seen[0], seen[1]);
    assert.equal(structurePrefilter(asset, Array.from({ length: 20 }, (_, i) => candle(i, false))).pass, false);
    const future = structurePrefilter(asset, closed, { fixedCycleAsset: true, asOfTime: closed.at(-2).closeTime });
    assert.equal(future.pass, false);
    assert.equal(future.hardBlocker, 'FUTURE_CANDLE');
    assert.equal(seen.length, 2, 'future candle must be rejected before structural analysis');
  } finally { rt.dispose(); }
});
