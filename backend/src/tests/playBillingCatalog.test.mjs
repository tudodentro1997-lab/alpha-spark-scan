import test from 'node:test';
import assert from 'node:assert/strict';
import { getPlayBillingProduct } from '../services/playBillingCatalog.js';

test('credit packs map to the agreed amount and no price is invented', () => {
  for (const amount of [100, 300, 500, 1500]) {
    assert.deepEqual(getPlayBillingProduct(`nexus_credits_${amount}`), { kind: 'product', credits: amount });
  }
});

test('monthly subscriptions identify the existing plans', () => {
  assert.deepEqual(getPlayBillingProduct('nexus_plus_monthly'), { kind: 'subscription', plan: 'plus' });
  assert.deepEqual(getPlayBillingProduct('nexus_pro_monthly'), { kind: 'subscription', plan: 'pro' });
});

test('unknown or prototype properties cannot become products', () => {
  for (const value of [null, undefined, '__proto__', 'constructor', '../nexus_credits_100']) {
    assert.equal(getPlayBillingProduct(value), null);
  }
});

test('returned benefit data cannot be changed by the caller', () => {
  const product = getPlayBillingProduct('nexus_credits_100');
  assert.ok(Object.isFrozen(product));
  assert.throws(() => { product.credits = 1500; }, TypeError);
  assert.equal(getPlayBillingProduct('nexus_credits_100').credits, 100);
});
