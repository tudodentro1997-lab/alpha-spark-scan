import test from 'node:test';
import assert from 'node:assert/strict';
import { managementStrategyFor, partialWeightsFor } from '../backtest/replayManagementPolicy.js';

test('shared replay policy preserves existing named partial models exactly', () => {
  assert.deepEqual(partialWeightsFor('principal'), { tp1_weight: .5, tp2_weight: .25, tp3_weight: .25 });
  assert.deepEqual(partialWeightsFor('conservador'), { tp1_weight: .7, tp2_weight: .2, tp3_weight: .1 });
  assert.deepEqual(partialWeightsFor('agressivo'), { tp1_weight: .33, tp2_weight: .33, tp3_weight: .34 });
  assert.equal(partialWeightsFor('unknown'), null);
});
test('named model precedes setup defaults; runner fractions are not renormalized', () => {
  assert.deepEqual(managementStrategyFor('CONTINUATION', 'SCOUT', 'principal'), partialWeightsFor('principal'));
  assert.deepEqual(managementStrategyFor('CONTINUATION', 'SCOUT'), { tp1_weight: .3, tp2_weight: .25, tp3_weight: .2 });
  assert.deepEqual(managementStrategyFor('REVERSAL', 'FULL'), { tp1_weight: .5, tp2_weight: .25, tp3_weight: .15 });
  assert.deepEqual(managementStrategyFor('OTHER', 'FULL'), { tp1_weight: .5, tp2_weight: .3, tp3_weight: .2 });
});
