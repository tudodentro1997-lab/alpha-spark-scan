import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyEntryTiming } from '../services/analysis/entryTimingEngine.js';
import { buildFinalExecutionDecision, buildTradePlanContract } from '../services/analysis/executionDecision.js';
import { calcADX, calcVWAP } from '../services/analysis/indicators.js';

for (const signal of ['LONG', 'SHORT']) {
  const input = { signal, currentPrice: signal === 'LONG' ? 102 : 98, plannedEntry: 100, stopLoss: signal === 'LONG' ? 80 : 120, atr: 10,
    stages: { stage1: { trend: signal === 'LONG' ? 'bullish' : 'bearish', phase: 'impulse' }, earlyMove: { direction: signal, score: 65 } },
    directionalDecision: { signal, setupType: 'CONTINUATION' }, executionQuality: { timingScore: 85, riskRewardScore: 80, metrics: { entryZoneDistancePct: .02, orderBlockDistancePct: .02 } } };
  test(`F01 ${signal}: invalid distances cannot create proximity`, () => {
    const before = classifyEntryTiming(input);
    assert.equal(before.action, 'WAIT_PULLBACK');
    for (const value of [null, undefined, '', '  ', NaN, Infinity, -1, false, true, [], {}]) {
      const after = classifyEntryTiming({ ...input, executionQuality: { ...input.executionQuality, metrics: { ...input.executionQuality.metrics, fvgDistancePct: value } } });
      assert.deepEqual(after, before, `Invalid distance ${String(value)}`);
    }
    for (const value of [0, '0', '0.000']) {
      const atZone = classifyEntryTiming({ ...input, executionQuality: { ...input.executionQuality, metrics: { fvgDistancePct: value } } });
      assert.equal(atZone.metrics.operationalDistance, 0);
    }
    const empty = classifyEntryTiming({ ...input, plannedEntry: null, executionQuality: { ...input.executionQuality, metrics: {} } });
    assert.equal(empty.metrics.nearOperationalZone, false);
  });
}
test('F08 invalid plan prevails over scout intention', () => {
  const result = buildFinalExecutionDecision({ directionalDecision: { signal: 'LONG' }, reducedToScoutOnly: true,
    dataQuality: { executionAllowed: true },
    tradePlan: { planExecutionApproved: false, blockers: ['PLAN_EXECUTION_NOT_APPROVED'] }, score: 99, requiredMinScore: 85 });
  assert.equal(result.status, 'BLOCKED'); assert.equal(result.isExecutable, false);
});
test('F09 primary and ordered targets must all respect geometry', () => {
  for (const signal of ['LONG', 'SHORT']) {
    const sign = signal === 'LONG' ? 1 : -1;
    const build = extra => buildTradePlanContract({ signal, plan: { entry: 100, stopLoss: 100 - sign * 5, hasStructuralTP: true, ...extra } });
    assert.equal(build({ takeProfit1: 100 - sign, takeProfit2: 100 + sign * 10 }).planExecutionApproved, false);
    assert.equal(build({ takeProfit2: 100 + sign * 10 }).planExecutionApproved, false);
    assert.equal(build({ takeProfit1: 100 + sign * 10, takeProfit2: 100 + sign * 5 }).planExecutionApproved, false);
    assert.equal(build({ takeProfit1: 100 + sign * 5, takeProfit2: 100 + sign * 10 }).planExecutionApproved, true);
  }
});
test('F02 ADX Wilder includes each transition and aligns first value at 27', () => {
  const rows = Array.from({ length: 42 }, (_, i) => { const close = 100 + i * .09 + Math.sin(i * .33) * 2;
    const open = close - .08 + Math.cos(i * .43) * .05; return { open, high: Math.max(open, close) + .6, low: Math.min(open, close) - .6, close, volume: 1000 }; });
  assert.ok(Math.abs(calcADX(rows).value - 25.836450780738545) < 1e-10);
  assert.equal(calcADX(rows.slice(0, 27)), null);
  assert.ok(Number.isFinite(calcADX(rows.slice(0, 28)).value));
  assert.equal(calcADX(rows.map(r => ({ ...r, volume: NaN }))), null);
  assert.equal(calcADX(Array.from({ length: 42 }, () => ({ open: 100, high: 100, low: 100, close: 100, volume: 0 }))).value, 0);
});
test('F07 first session candle never inherits previous UTC volume', () => {
  const midnight = Date.parse('2026-09-01T00:00:00Z');
  for (const duration of [300000, 900000, 3600000]) {
    const rows = Array.from({ length: 24 }, (_, i) => ({ open: 100, high: 101, low: 99, close: 100, volume: 1000, time: midnight - (24 - i) * duration }));
    rows.push({ open: 150, high: 151, low: 149, close: 150, volume: 1000, time: midnight });
    assert.equal(calcVWAP(rows).vwap, 150);
    assert.equal(calcVWAP([{ ...rows.at(-1), volume: 0 }]), null);
    assert.equal(calcVWAP([rows.at(-1)]).vwap, 150);
  }
});
