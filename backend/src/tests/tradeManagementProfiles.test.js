import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFast5mManagementStrategy } from '../services/tradeManagementProfiles.js';

test('fast 5m protege lucro cedo e concentra a saida no TP1', () => {
  const strategy = buildFast5mManagementStrategy({
    tp1_weight: 0.5,
    tp2_weight: 0.3,
    tp3_weight: 0.2,
    partialAtR: 1,
    breakevenAtR: 0.7
  });

  assert.equal(strategy.tp1_weight, 0.8);
  assert.equal(strategy.tp2_weight, 0.15);
  assert.equal(strategy.tp3_weight, 0.05);
  assert.equal(strategy.partialAtR, 0.55);
  assert.equal(strategy.breakevenAtR, 0.35);
  assert.equal(strategy.maxHoldMinutes, 45);
  assert.equal(strategy.protectProfitEarly, true);
});
