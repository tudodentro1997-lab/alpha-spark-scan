import assert from 'node:assert/strict';
import test from 'node:test';
import { generateControlledChartPattern } from './syntheticPatternFactory.js';
import { prepareControlledAuditInput } from './controlledInputWarmup.js';

test('controlled input has at least 35 closed daily candles plus removable stub', () => {
  const scenario = generateControlledChartPattern({ pattern: 'DOUBLE_TOP', targetTimeframe: '5m', seed: 5 });
  const input = prepareControlledAuditInput(scenario.input, { warmupDays: 60, seed: 5 });
  assert.equal(input.controlledAuditProof.openStubAppended, true);
  assert.equal(input.klines5m.at(-1).replayOpenStub, true);
  assert.ok(input.klines1d.length >= 60);
  const closedDaily = input.klines1d.slice(0, -1);
  assert.ok(closedDaily.length >= 59);
});

test('last closed pattern price survives after open stub removal', () => {
  const scenario = generateControlledChartPattern({ pattern: 'TRUE_BREAKOUT_UP', targetTimeframe: '15m', seed: 8 });
  const expected = scenario.input.klines5m.at(-1).close;
  const input = prepareControlledAuditInput(scenario.input, { warmupDays: 60, seed: 8 });
  const closed5m = input.klines5m.slice(0, -1);
  assert.equal(closed5m.at(-1).close, expected);
  assert.equal(input.ticker.lastPrice, expected);
});

test('derivatives stay disabled in controlled recognition', () => {
  const scenario = generateControlledChartPattern({ pattern: 'BULL_FLAG', targetTimeframe: '1h', seed: 9 });
  const input = prepareControlledAuditInput(scenario.input, { warmupDays: 60, seed: 9 });
  assert.equal(input.derivatives.available, false);
  assert.equal(input.derivatives.synthetic, false);
  assert.equal(input.derivatives.orderFlow.available, false);
});
