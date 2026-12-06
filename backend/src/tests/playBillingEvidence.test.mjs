import test from 'node:test';
import assert from 'node:assert/strict';
import { assessPlayProductEvidence, assessPlaySubscriptionEvidence, playAccountId } from '../services/playBillingEvidence.js';

const now = new Date('2026-11-30T12:00:00.000Z');
const account = playAccountId('aaaaaaaaaaaaaaaaaaaaaaaa', Buffer.alloc(32, 1));
const otherAccount = playAccountId('bbbbbbbbbbbbbbbbbbbbbbbb', Buffer.alloc(32, 1));
const product = () => ({ obfuscatedExternalAccountId: account, purchaseState: 0, consumptionState: 0,
  acknowledgementState: 0, purchaseTimeMillis: String(now.getTime() - 1000) });
const subscription = () => ({ externalAccountIdentifiers: { obfuscatedExternalAccountId: account },
  subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE', acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
  startTime: '2026-11-01T00:00:00Z', lineItems: [{ productId: 'nexus_plus_monthly', expiryTime: '2026-12-01T00:00:00Z' }] });
const assessment = value => value.eligibleForFurtherValidation;

test('binding is stable, distinct between accounts and keys, and contains no user ID', () => {
  assert.equal(playAccountId('aaaaaaaaaaaaaaaaaaaaaaaa', Buffer.alloc(32, 1)), account);
  assert.notEqual(otherAccount, account);
  assert.notEqual(playAccountId('aaaaaaaaaaaaaaaaaaaaaaaa', Buffer.alloc(32, 2)), account);
  assert.equal(account.length, 64);
  assert.equal(account.includes('aaaaaaaaaaaaaaaaaaaaaaaa'), false);
});
test('binding rejects invalid users and weak or absent secrets', () => {
  assert.throws(() => playAccountId('invalid', Buffer.alloc(32)), /INVALID_PLAY_ACCOUNT_BINDING/);
  assert.throws(() => playAccountId('aaaaaaaaaaaaaaaaaaaaaaaa', Buffer.alloc(31)), /INVALID_PLAY_ACCOUNT_BINDING/);
  assert.throws(() => playAccountId('aaaaaaaaaaaaaaaaaaaaaaaa', 'fake-secret'), /INVALID_PLAY_ACCOUNT_BINDING/);
});
const assessProduct = (evidence, expected = account, clock = now) => assessPlayProductEvidence(evidence, expected, 'nexus_credits_100', clock);

test('purchased and unconsumed credits pass only preliminary review', () => {
  assert.deepEqual(assessProduct(product()), { eligibleForFurtherValidation: true, needsAcknowledgement: true });
});
test('other account and missing Google account binding are rejected', () => {
  assert.equal(assessment(assessProduct(product(), otherAccount)), false);
  assert.equal(assessment(assessProduct({ ...product(), obfuscatedExternalAccountId: undefined })), false);
});
test('pending or cancelled products are rejected', () => {
  for (const purchaseState of [1, 2, null, '0']) assert.equal(assessment(assessProduct({ ...product(), purchaseState })), false);
});
test('consumed or missing consumption state requires reconciliation', () => {
  for (const consumptionState of [1, null, undefined]) assert.equal(assessProduct({ ...product(), consumptionState }).reason, 'CONSUMPTION_RECONCILIATION_REQUIRED');
});
test('multi-quantity and refunded quantities are rejected', () => {
  assert.equal(assessment(assessProduct({ ...product(), quantity: 2 })), false);
  assert.equal(assessment(assessProduct({ ...product(), refundableQuantity: 0 })), false);
});
test('invalid acknowledgement and invalid or future timestamps fail closed', () => {
  for (const patch of [{ acknowledgementState: 4 }, { purchaseTimeMillis: 'invalid' }, { purchaseTimeMillis: String(now.getTime() + 1) }, { purchaseTimeMillis: '0' }]) {
    assert.equal(assessment(assessProduct({ ...product(), ...patch })), false);
  }
});
test('acknowledged products are still only preliminary evidence', () => {
  assert.deepEqual(assessProduct({ ...product(), acknowledgementState: 1 }), { eligibleForFurtherValidation: true, needsAcknowledgement: false });
});
test('product ID mismatch is rejected and the expected product must be explicit', () => {
  assert.equal(assessProduct({ ...product(), productId: 'nexus_credits_1500' }).reason, 'PRODUCT_RECONCILIATION_REQUIRED');
  assert.equal(assessment(assessPlayProductEvidence(product(), account, undefined, now)), false);
});
test('active subscription matching account and product passes preliminary review', () => {
  assert.deepEqual(assessPlaySubscriptionEvidence(subscription(), account, 'nexus_plus_monthly', now), { eligibleForFurtherValidation: true, needsAcknowledgement: true });
});
test('subscription with another account or absent binding fails', () => {
  assert.equal(assessment(assessPlaySubscriptionEvidence(subscription(), otherAccount, 'nexus_plus_monthly', now)), false);
  assert.equal(assessment(assessPlaySubscriptionEvidence({ ...subscription(), externalAccountIdentifiers: null }, account, 'nexus_plus_monthly', now)), false);
});
test('pending, paused, canceled and grace subscription states require reconciliation', () => {
  for (const subscriptionState of ['SUBSCRIPTION_STATE_PENDING', 'SUBSCRIPTION_STATE_PAUSED', 'SUBSCRIPTION_STATE_CANCELED', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD']) {
    assert.equal(assessPlaySubscriptionEvidence({ ...subscription(), subscriptionState }, account, 'nexus_plus_monthly', now).reason, 'SUBSCRIPTION_RECONCILIATION_REQUIRED');
  }
});
test('linked purchase tokens require ownership and lifecycle reconciliation', () => {
  assert.equal(assessPlaySubscriptionEvidence({ ...subscription(), linkedPurchaseToken: 'test-link' }, account, 'nexus_plus_monthly', now).reason, 'LINKED_TOKEN_RECONCILIATION_REQUIRED');
});
test('subscription with missing, multiple, or mismatched products is rejected', () => {
  for (const lineItems of [[], [{ productId: 'nexus_pro_monthly' }], [{ productId: 'nexus_plus_monthly' }, { productId: 'nexus_plus_monthly' }]]) {
    assert.equal(assessment(assessPlaySubscriptionEvidence({ ...subscription(), lineItems }, account, 'nexus_plus_monthly', now)), false);
  }
});
test('expired, future, malformed or absent subscription dates are rejected', () => {
  for (const patch of [{ startTime: 'bad' }, { startTime: '2026-12-01T00:00:00Z' }, { lineItems: [{ productId: 'nexus_plus_monthly', expiryTime: '2026-11-30T12:00:00Z' }] }, { lineItems: [{ productId: 'nexus_plus_monthly' }] }]) {
    assert.equal(assessment(assessPlaySubscriptionEvidence({ ...subscription(), ...patch }, account, 'nexus_plus_monthly', now)), false);
  }
});
test('invalid acknowledgements and invalid inputs cannot pass', () => {
  assert.equal(assessment(assessPlaySubscriptionEvidence({ ...subscription(), acknowledgementState: 'OTHER' }, account, 'nexus_plus_monthly', now)), false);
  assert.equal(assessment(assessPlaySubscriptionEvidence(null, account, 'nexus_plus_monthly', now)), false);
  assert.equal(assessment(assessProduct(product(), account, new Date('bad'))), false);
});
