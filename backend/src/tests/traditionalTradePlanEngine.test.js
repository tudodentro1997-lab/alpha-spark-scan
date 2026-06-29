import test from 'node:test';
import assert from 'node:assert/strict';

import { buildTraditionalTradePlan } from '../services/analysis/traditionalTradePlanEngine.js';

test('buildTraditionalTradePlan creates valid stock LONG plan from structure', () => {
  const plan = buildTraditionalTradePlan({
    marketType: 'stock',
    symbol: 'AAPL',
    direction: 'LONG',
    price: 100,
    supportResistance: [95, 100, 108]
  });

  assert.equal(plan.valid, true);
  assert.equal(plan.entry, 100);
  assert.ok(plan.stopLoss < plan.entry);
  assert.ok(plan.takeProfit1 > plan.entry);
  assert.ok(plan.netRiskReward >= 1.2);
  assert.equal(plan.targetSource, 'structure');
});

test('buildTraditionalTradePlan creates valid forex SHORT plan with JPY precision', () => {
  const plan = buildTraditionalTradePlan({
    marketType: 'forex',
    symbol: 'USDJPY=X',
    direction: 'SHORT',
    price: 158.1254,
    supportResistance: [155.0, 156.0, 159.4]
  });

  assert.equal(plan.valid, true);
  assert.equal(String(plan.entry).split('.')[1]?.length <= 3, true);
  assert.ok(plan.stopLoss > plan.entry);
  assert.ok(plan.takeProfit1 < plan.entry);
});

test('buildTraditionalTradePlan blocks traditional plan when target is too close after costs', () => {
  const plan = buildTraditionalTradePlan({
    marketType: 'commodity',
    symbol: 'GOLD',
    direction: 'LONG',
    price: 2300,
    supportResistance: [2296, 2300, 2302]
  });

  assert.equal(plan.valid, false);
  assert.ok(plan.blockers.includes('TRADITIONAL_TARGET_TOO_CLOSE_AFTER_COSTS') || plan.blockers.includes('TRADITIONAL_NET_RR_TOO_LOW'));
});
