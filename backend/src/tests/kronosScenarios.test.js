import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSnapshot } from '../services/quant/snapshot.js';
import { classifyProjectedOutcome, compareKronosDirection, freezeKronosPlan, compareClosePathsToPlan, interpretKronosPaths, kronosHorizonMinutes, summarizeKronosPaths, validateKronosSnapshot } from '../services/quant/kronosScenarios.js';

const minute = 60_000;
const step = 5 * minute;
const end = 1_800_000_000_000;
const candles = Array.from({ length: 512 }, (_, i) => ({
  time: end - (512 - i) * step, open: 100, high: 102, low: 98, close: 100, volume: 10
}));
const envelope = buildSnapshot({
  source: 'binance:ohlcv', exchange: 'binance', market: 'spot', symbol: 'BTC/USDT', timeframe: '5m',
  asOf: end, candles
});

describe('ordered close-only path interpretation', () => {
  const read = (paths, atr = 4) => {
    const summary = summarizeKronosPaths(paths, { referencePrice: 100, horizon: 4, requestedCount: paths.length });
    return interpretKronosPaths(paths, summary, { referencePrice: 100, atr });
  };
  it('counts a terminal rise without a significant prior retreat', () => {
    const result = read([[101, 102, 103, 104]]);
    assert.equal(result.up.noCounterMove, 1); assert.equal(result.up.denominator, 1);
    assert.equal(result.up.medianFirstFavorableStep, 1);
  });
  it('counts a retreat followed by recovery in a path ending higher', () => {
    const result = read([[99, 97, 99, 103]]);
    assert.equal(result.up.withRecovery, 1); assert.equal(result.up.medianFirstCounterMoveStep, 2);
    assert.equal(result.up.medianRecoveryStep, 3); assert.equal(result.up.medianMaxCounterMoveAtr, 0.75);
  });
  it('handles a bounce followed by recovery in a path ending lower', () => {
    const result = read([[101, 103, 101, 97]]);
    assert.equal(result.down.withRecovery, 1); assert.equal(result.down.medianFirstCounterMoveStep, 2);
    assert.equal(result.down.medianRecoveryStep, 3);
  });
  it('does not invent recovery after a retreat', () => {
    const result = read([[105, 102, 101, 101]]);
    assert.equal(result.up.withoutRecovery, 1); assert.equal(result.up.withRecovery, 0);
  });
  it('detects retreat from a projected peak even while remaining above the reference', () => {
    const result = read([[105, 103, 105, 106]]);
    assert.equal(result.up.withRecovery, 1);
    assert.equal(result.up.medianFirstCounterMoveStep, 2);
    assert.equal(result.up.medianRecoveryStep, 3);
  });
  it('measures a later recovery separately from the first adverse close', () => {
    const result = read([[105, 102, 101, 103]]);
    assert.equal(result.up.withRecovery, 1);
    assert.equal(result.up.medianFirstCounterMoveStep, 2);
    assert.equal(result.up.medianRecoveryStep, 4);
  });
  it('counts a terminal decline without a significant bounce', () => {
    assert.equal(read([[99, 98, 97, 96]]).down.noCounterMove, 1);
  });
  it('keeps neutral terminal paths outside directional denominators', () => {
    const result = read([[98, 102, 99, 100]]);
    assert.equal(result.sideways, 1); assert.equal(result.up.denominator, 0); assert.equal(result.down.denominator, 0);
  });
  it('does not call a small fluctuation a significant retreat', () => {
    assert.equal(read([[99.5, 99.2, 101, 103]]).up.noCounterMove, 1);
  });
  it('uses the neutral margin as a minimum threshold when it exceeds half ATR', () => {
    const result = read([[100, 99.8, 100, 101]], 0.1);
    assert.equal(result.threshold, 0.1);
    assert.equal(result.up.withRecovery, 1);
  });
  it('does not claim recovery when the adverse move happens only at the last close', () => {
    assert.equal(read([[101, 103, 104, 101]]).up.withRecovery, 0);
    assert.equal(read([[101, 103, 104, 101]]).up.noCounterMove, 1);
  });
  it('returns unavailable instead of inventing ATR for missing or zero volatility', () => {
    assert.equal(read([[100, 100, 100, 101]], null).reason, 'ATR_UNAVAILABLE');
    assert.equal(read([[100, 100, 100, 101]], 0).status, 'UNAVAILABLE');
  });
  it('does not expose non-finite metrics for numerically extreme inputs', () => {
    const paths = [[1, 1, 1, 1]];
    const summary = summarizeKronosPaths(paths, { referencePrice: 1, horizon: 4, requestedCount: 1 });
    const result = interpretKronosPaths(paths, summary, { referencePrice: 1, atr: Number.MIN_VALUE });
    assert.equal(result.status, 'AVAILABLE');
    const extreme = interpretKronosPaths(paths, summary, { referencePrice: Number.MIN_VALUE, atr: 1 });
    assert.equal(extreme.reason, 'NUMERIC_RANGE');
  });
  it('excludes malformed trajectories and reports the valid denominator', () => {
    const result = read([[101, 102, 103, 104], [100, NaN, 100, 100]]);
    assert.equal(result.valid, 1); assert.equal(result.up.denominator, 1);
  });
  it('does not count every candle as an independent scenario', () => {
    const result = read([[99, 97, 99, 103], [101, 103, 101, 97], [98, 102, 99, 100]]);
    assert.equal(result.up.denominator + result.down.denominator + result.sideways, 3);
    assert.equal(result.valid, 3);
  });
  it('rejects a summary for a different set of valid paths', () => {
    const paths = [[101, 102, 103, 104]];
    const summary = summarizeKronosPaths(paths, { referencePrice: 100, horizon: 4, requestedCount: 1 });
    assert.throws(() => interpretKronosPaths(paths, { ...summary, valid: 2 }, { referencePrice: 100, atr: 4 }), /INVALID_SCENARIO_INPUT/);
  });
  it('distinguishes a prior close past the LONG invalidation from proximity without breach', () => {
    const paths = [[94, 96, 100, 103], [96, 98, 101, 103], [99, 100, 102, 104], [96, 94, 100, 103], [94, 93, 92, 91]];
    const summary = summarizeKronosPaths(paths, { referencePrice: 100, horizon: 4, requestedCount: paths.length });
    const result = interpretKronosPaths(paths, summary, { referencePrice: 100, atr: 4,
      plan: { direction: 'LONG', entry: 100, stop: 95, targets: [110], geometryValid: true } });
    assert.deepEqual(result.invalidationProximity, { denominator: 4, closedAtOrBeyond: 2, approachedWithoutBreach: 1, neither: 1, scope: 'PRE_TERMINAL_CLOSES' });
  });
  it('treats SHORT invalidation symmetrically and skips invalid plans', () => {
    const paths = [[106, 104, 100, 97], [104, 102, 99, 97], [101, 100, 99, 96]];
    const summary = summarizeKronosPaths(paths, { referencePrice: 100, horizon: 4, requestedCount: paths.length });
    const options = { referencePrice: 100, atr: 4, plan: { direction: 'SHORT', entry: 100, stop: 105, targets: [90], geometryValid: true } };
    assert.deepEqual(interpretKronosPaths(paths, summary, options).invalidationProximity,
      { denominator: 3, closedAtOrBeyond: 1, approachedWithoutBreach: 1, neither: 1, scope: 'PRE_TERMINAL_CLOSES' });
    assert.equal(interpretKronosPaths(paths, summary, { ...options, plan: { ...options.plan, stop: 95 } }).invalidationProximity, null);
    assert.equal(interpretKronosPaths(paths, summary, { ...options, plan: { direction: 'NO_TRADE' } }).invalidationProximity, null);
  });
});
const plan = { direction: 'LONG', entry: 100, stop: 90, target: 110 };
const bar = (low, high, close = 100) => ({ open: 100, low, high, close });

describe('Kronos scenario contract', () => {
  it('derives the effective horizon from each timeframe', () => {
    assert.deepEqual(['5m', '15m', '1h', '4h'].map(tf => kronosHorizonMinutes(tf)), [120, 360, 1440, 5760]);
    assert.throws(() => kronosHorizonMinutes('1d'), /INVALID_KRONOS_HORIZON/);
  });
  it('accepts a complete closed and fresh identity-bound snapshot', () => {
    const result = validateKronosSnapshot(envelope, { now: end + 10 });
    assert.equal(result.snapshot.symbol, 'BTC/USDT');
    assert.equal(result.lastClosedAt, end);
    assert.equal(result.referencePrice, 100);
  });

  it('rejects insufficient history', () => {
    assert.throws(() => validateKronosSnapshot(envelope, { now: end, minimumCandles: 513 }), /INSUFFICIENT_CANDLES/);
    assert.throws(() => validateKronosSnapshot(envelope, { now: end, minimumCandles: 1 }), /INSUFFICIENT_CANDLES/);
  });

  it('rejects stale and future snapshots', () => {
    assert.throws(() => validateKronosSnapshot(envelope, { now: end + step }), /STALE_OR_FUTURE/);
    assert.throws(() => validateKronosSnapshot(envelope, { now: end - 1 }), /STALE_OR_FUTURE/);
  });

  it('permits old data only under explicit research reference', () => {
    assert.throws(() => validateKronosSnapshot(envelope, { now: end + step * 100 }), /STALE_OR_FUTURE/);
    assert.throws(() => validateKronosSnapshot(envelope, { now: end + step * 100, mode: 'RESEARCH' }), /STALE_OR_FUTURE/);
    assert.equal(validateKronosSnapshot(envelope, { now: end + step * 100, mode: 'RESEARCH', referenceTime: end }).lastClosedAt, end);
    assert.throws(() => validateKronosSnapshot(envelope, { now: end, mode: 'RESEARCH', referenceTime: end + 1 }), /STALE_OR_FUTURE/);
  });

  it('rejects tampering and altered asset identity', () => {
    const changed = { ...envelope, payload: envelope.payload.replace('BTC/USDT', 'ETH/USDT') };
    assert.throws(() => validateKronosSnapshot(changed, { now: end }), /SNAPSHOT_HASH_MISMATCH/);
  });

  it('rejects timeframes not supported by the installed runtime', () => {
    const day = 24 * 60 * minute;
    const daily = Array.from({ length: 512 }, (_, i) => ({ ...candles[i], time: end - end % day - (512 - i) * day }));
    const dailyEnvelope = buildSnapshot({ source: 'binance:ohlcv', exchange: 'binance', market: 'spot', symbol: 'BTC/USDT', timeframe: '1d', asOf: end - end % day, candles: daily });
    assert.throws(() => validateKronosSnapshot(dailyEnvelope, { now: end }), /UNSUPPORTED_MARKET_OR_TIMEFRAME/);
  });

  it('rejects duplicate, gapped, open or malformed candles before inference', () => {
    for (const altered of [
      candles.map((c, i) => i === 3 ? { ...c, time: candles[2].time } : c),
      candles.map((c, i) => i === 3 ? { ...c, time: c.time + step } : c),
      candles.map((c, i) => i === 511 ? { ...c, time: end } : c),
      candles.map((c, i) => i === 2 ? { ...c, high: 1 } : c)
    ]) {
      assert.throws(() => buildSnapshot({ source: 'binance:ohlcv', exchange: 'binance', market: 'spot', symbol: 'BTC/USDT', timeframe: '5m', asOf: end, candles: altered }));
    }
  });

  it('counts paths rather than projected candles and keeps neutral separate', () => {
    const result = summarizeKronosPaths([[100, 101], [100, 99], [100, 100], [100, 102]], { referencePrice: 100, horizon: 2, requestedCount: 4 });
    assert.deepEqual(result.counts, { up: 2, down: 1, sideways: 1 });
    assert.equal(result.proportions.up, 0.5);
    assert.equal(result.trajectory.length, 2);
    assert.equal(result.valid, 4);
  });

  it('computes linear percentiles per horizon step and terminal dispersion', () => {
    const result = summarizeKronosPaths([[90, 90], [100, 100], [110, 110]], { referencePrice: 100, horizon: 2, requestedCount: 3 });
    assert.equal(result.trajectory[0].median, 100);
    assert.equal(result.trajectory[0].p10, 92);
    assert.equal(result.trajectory[0].p90, 108);
    assert.ok(Math.abs(result.dispersion - 0.16) < 1e-12);
  });

  it('tracks incomplete and invalid paths without inventing observations', () => {
    const result = summarizeKronosPaths([[101], [NaN], [100, 101]], { referencePrice: 100, horizon: 1, requestedCount: 5 });
    assert.deepEqual([result.requested, result.generated, result.valid, result.rejected], [5, 3, 1, 2]);
    assert.throws(() => summarizeKronosPaths([[NaN]], { referencePrice: 100, horizon: 1, requestedCount: 1 }), /NO_VALID_TRAJECTORIES/);
  });

  it('does not assume an entry when it was never touched', () => {
    assert.equal(classifyProjectedOutcome([{ open: 105, low: 103, high: 112, close: 108 }], plan), 'ENTRY_NOT_REACHED');
  });

  it('marks entry and exit on the same candle ambiguous', () => {
    assert.equal(classifyProjectedOutcome([bar(99, 111, 108)], plan), 'AMBIGUOUS');
  });

  it('marks target and stop on the same candle ambiguous', () => {
    assert.equal(classifyProjectedOutcome([bar(99, 101), bar(89, 111)], plan), 'AMBIGUOUS');
  });

  it('distinguishes target, stop, and neither after an entry', () => {
    assert.equal(classifyProjectedOutcome([bar(99, 101), bar(99, 111, 108)], plan), 'TARGET_FIRST');
    assert.equal(classifyProjectedOutcome([bar(99, 101), bar(89, 101, 92)], plan), 'STOP_FIRST');
    assert.equal(classifyProjectedOutcome([bar(99, 101)], plan), 'NEITHER');
  });

  it('compares direction without interpreting frequencies as probabilities', () => {
    const summary = summarizeKronosPaths([[101], [102], [103], [99], [100]], { referencePrice: 100, horizon: 1, requestedCount: 5 });
    assert.equal(compareKronosDirection('LONG', summary), 'ALIGNED');
    assert.equal(compareKronosDirection('SHORT', summary), 'DIVERGENT');
    assert.equal(compareKronosDirection('NO_TRADE', summary), 'UNAVAILABLE');
  });

  it('freezes a directional plan and changes its hash when a level changes', () => {
    const data = { direction: 'LONG', entry: 100, stop: 90, targets: [110, 120], score: 72 };
    const a = freezeKronosPlan(data, { analysisId: 'analysis', snapshotId: 'snapshot', asOf: end });
    const b = freezeKronosPlan({ ...data, stop: 91 }, { analysisId: 'analysis', snapshotId: 'snapshot', asOf: end });
    assert.equal(a.plan.entry, 100); assert.equal(a.plan.geometryValid, true); assert.notEqual(a.planHash, b.planHash);
    assert.deepEqual(a.plan.targets, [110, 120]);
    assert.ok(Object.isFrozen(a.plan)); assert.ok(Object.isFrozen(a.plan.targets));
    assert.throws(() => { a.plan.targets[0] = 999; }, TypeError);
  });

  it('does not invent a plan for NO_TRADE or malformed directional geometry', () => {
    const none = freezeKronosPlan({ direction: 'NO_TRADE', entry: 100, stop: 90, targets: [110] }, { analysisId: 'a', snapshotId: 's', asOf: end });
    assert.equal(none.plan.entry, null); assert.deepEqual(none.plan.targets, []);
    const short = freezeKronosPlan({ direction: 'SHORT', entry: 100, stop: 90, targets: [110] }, { analysisId: 'a', snapshotId: 's', asOf: end });
    assert.equal(short.plan.geometryValid, false);
    const unordered = freezeKronosPlan({ direction: 'LONG', entry: 100, stop: 90, targets: [110, 105] }, { analysisId: 'a', snapshotId: 's', asOf: end });
    assert.equal(unordered.plan.geometryValid, false);
    const missingMiddle = freezeKronosPlan({ direction: 'LONG', entry: 100, stop: 90, targets: [110, null, 120] }, { analysisId: 'a', snapshotId: 's', asOf: end });
    assert.equal(missingMiddle.plan.geometryValid, false);
    const invalidTarget = freezeKronosPlan({ direction: 'LONG', entry: 100, stop: 90, targets: [110, -1] }, { analysisId: 'a', snapshotId: 's', asOf: end });
    assert.equal(invalidTarget.plan.geometryValid, false);
  });

  it('reports close-only target distance and pre-terminal pullbacks for LONG and SHORT', () => {
    const paths = [[99, 105, 110], [101, 103, 107], [102, 99, 95]];
    const summary = summarizeKronosPaths(paths, { referencePrice: 100, horizon: 3, requestedCount: 3 });
    const long = compareClosePathsToPlan(paths, summary, { direction: 'LONG', entry: 100, stop: 90, targets: [110], geometryValid: true }, 100);
    assert.equal(long.sameDirection.count, 2); assert.equal(long.sameDirection.denominator, 3);
    assert.equal(long.pullback.count, 1); assert.equal(long.pullback.denominator, 2);
    assert.equal(long.targets[0].closeAtOrBeyond.count, 1); assert.equal(long.intrabarOutcomes, 'UNAVAILABLE_CLOSE_ONLY');
    assert.equal(long.stop.closeAtOrBeyond.count, 0);
    const short = compareClosePathsToPlan(paths, summary, { direction: 'SHORT', entry: 100, stop: 110, targets: [95], geometryValid: true }, 100);
    assert.equal(short.sameDirection.count, 1); assert.equal(short.pullback.count, 1);
    assert.equal(short.targets[0].closeAtOrBeyond.count, 1);
    assert.equal(short.stop.closeAtOrBeyond.count, 1);
    const invalid = compareClosePathsToPlan(paths, summary, { direction: 'LONG', entry: 100, stop: null, targets: [110], geometryValid: true }, 100);
    assert.equal(invalid.stop, null); assert.deepEqual(invalid.targets, []);
  });
});
