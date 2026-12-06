import test from 'node:test';
import assert from 'node:assert/strict';
import { refineSetupAwarePlan } from '../services/analysis/setupAwarePlanBuilder.js';

test('SHORT missing or nonpositive target cannot be accepted as a zero price', () => {
  for (const target of [null, undefined, '', 0, -1]) {
    const result = refineSetupAwarePlan({ signal: 'SHORT', currentPrice: 100, atr: 1,
      stages: { stage1: { trend: 'bearish' } }, directionalDecision: { setupType: 'CONTINUATION' },
      plan: { entry: 100, stopLoss: 102, takeProfit1: null, takeProfit2: target, takeProfit3: null } });
    for (const value of [result.takeProfit1, result.takeProfit2, result.takeProfit3]) {
      assert.ok(value == null || value > 0, `invalid target ${value} from ${target}`);
    }
  }
});

test('SHORT projected negative target makes the plan invalid and does not expose a negative price', () => {
  const result = refineSetupAwarePlan({ signal: 'SHORT', currentPrice: 1, atr: 2,
    stages: { stage1: { trend: 'bearish' } }, directionalDecision: { setupType: 'CONTINUATION' },
    plan: { entry: 1, stopLoss: 3, takeProfit1: null, takeProfit2: null, takeProfit3: null } });
  assert.equal(result.valid, false);
  for (const value of [result.takeProfit1, result.takeProfit2, result.takeProfit3]) assert.ok(value == null || value > 0);
});
