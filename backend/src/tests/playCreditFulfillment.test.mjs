import test from 'node:test';
import assert from 'node:assert/strict';
import { replicaMongo } from './securityFinance20261025/mongo.mjs';
import { harness } from './securityPrelaunch20261025/harness.mjs';
import { createPlayPurchaseClaimModel } from '../services/playPurchaseClaim.js';
import { createPlayCreditFulfillment } from '../services/playCreditFulfillment.js';
import { createPlayPurchaseVault } from '../services/playPurchaseVault.js';

test('Play credit fulfillment is atomic and globally idempotent in disposable MongoDB', { timeout: 180000 }, async t => {
  const db = await replicaMongo();
  try {
    const rt = await harness(db.connection);
    const { User } = await rt.ns('backend/src/models/User.js');
    const { UserCredit } = await rt.ns('backend/src/models/UserCredit.js');
    const { CreditTransaction } = await rt.ns('backend/src/models/CreditTransaction.js');
    const Claim = createPlayPurchaseClaimModel(db.connection);
    for (const model of [User, UserCredit, CreditTransaction, Claim]) { await model.createCollection(); await model.createIndexes(); }
    let sequence = 0;
    async function person(withWallet = true) {
      sequence++;
      const user = await User.create({ uid: `play-fixture-${sequence}`, email: `play-fixture-${sequence}@example.invalid` });
      if (withWallet) await UserCredit.create({ userId: user._id, purchasedCredits: 0 });
      return String(user._id);
    }
    const a = await person();
    const b = await person();
    const noWallet = await person(false);
    const secret = Buffer.alloc(32, 1);
    let verified = { eligibleForFurtherValidation: true, needsAcknowledgement: true };
    let verifyError;
    let calls = 0;
    let defaultClaimId;
    let observedSecret;
    const verify = async input => { calls++; observedSecret = input.secret; if (verifyError) throw verifyError; return verified; };
    const vault = createPlayPurchaseVault({ activeKeyId: 'fixture', keys: { fixture: Buffer.alloc(32, 3) } });
    const fulfill = createPlayCreditFulfillment({ connection: db.connection, User, UserCredit, CreditTransaction, Claim, verify, vault, bindingSecret: secret });
    const request = (overrides = {}) => ({ userId: a, productId: 'nexus_credits_100', purchaseToken: 'fixture-purchase-token-default', ...overrides });
    const balance = async userId => (await UserCredit.findOne({ userId }))?.purchasedCredits;

    await t.test('successful purchase and repeated delivery grant exactly once', async () => {
      const first = await fulfill(request({ secret: Buffer.alloc(32, 9) }));
      assert.ok(observedSecret.equals(secret));
      defaultClaimId = first.claimId;
      const again = await fulfill(request());
      assert.equal(first.amount, 100); assert.equal(first.replayed, false); assert.equal(again.replayed, true);
      assert.equal(await balance(a), 100);
      assert.equal(await CreditTransaction.countDocuments({ userId: a, type: 'purchase' }), 1);
      const claim = await Claim.findById(first.claimId).select('+recoveryEnvelope').lean();
      assert.equal(vault.open({ userId: a, productId: 'nexus_credits_100', claimId: first.claimId, envelope: claim.recoveryEnvelope }), request().purchaseToken);
      assert.equal(calls, 2);
    });
    await t.test('same token cannot grant another user or product', async () => {
      await assert.rejects(() => fulfill(request({ userId: b })), /PLAY_CLAIM_CONFLICT/);
      await assert.rejects(() => fulfill(request({ productId: 'nexus_credits_300' })), /PLAY_CLAIM_CONFLICT/);
      assert.equal(await balance(b), 0);
    });
    await t.test('pending or unverified purchase never modifies balances or claims', async () => {
      verified = { eligibleForFurtherValidation: false, reason: 'NOT_PURCHASED' };
      await assert.rejects(() => fulfill(request({ purchaseToken: 'fixture-token-pending' })), /PLAY_PURCHASE_NOT_ELIGIBLE/);
      assert.equal(await Claim.countDocuments(), 1);
      assert.equal(await balance(a), 100);
      verified = { eligibleForFurtherValidation: true, needsAcknowledgement: true };
    });
    await t.test('missing wallet rolls back claim and permits safe retry after wallet setup', async () => {
      const purchaseToken = 'fixture-token-wallet-missing';
      await assert.rejects(() => fulfill(request({ userId: noWallet, purchaseToken })), /PLAY_WALLET_UNAVAILABLE/);
      assert.equal(await Claim.countDocuments(), 1);
      await UserCredit.create({ userId: noWallet, purchasedCredits: 0 });
      const result = await fulfill(request({ userId: noWallet, purchaseToken }));
      assert.equal(result.replayed, false); assert.equal(await balance(noWallet), 100);
    });
    await t.test('Google verification failure performs no transaction', async () => {
      const claimCount = await Claim.countDocuments();
      verifyError = new Error('PLAY_VERIFICATION_UNAVAILABLE');
      try { await assert.rejects(() => fulfill(request({ purchaseToken: 'fixture-token-provider-error' })), /PLAY_VERIFICATION_UNAVAILABLE/); }
      finally { verifyError = undefined; }
      assert.equal(await Claim.countDocuments(), claimCount);
      assert.equal(await balance(a), 100);
    });
    await t.test('concurrent deliveries never grant the same purchase twice', async () => {
      const purchaseToken = 'fixture-token-concurrent';
      const results = await Promise.allSettled([fulfill(request({ purchaseToken })), fulfill(request({ purchaseToken }))]);
      assert.ok(results.some(result => result.status === 'fulfilled'));
      assert.equal(await balance(a), 200);
      assert.equal(await CreditTransaction.countDocuments({ userId: a, type: 'purchase' }), 2);
    });
    await t.test('competing accounts cannot both receive the same purchase', async () => {
      const firstUser = await person();
      const secondUser = await person();
      const purchaseToken = 'fixture-token-competing-accounts';
      const outcomes = await Promise.allSettled([
        fulfill(request({ userId: firstUser, purchaseToken })),
        fulfill(request({ userId: secondUser, purchaseToken })),
      ]);
      assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 1);
      assert.equal((await balance(firstUser)) + (await balance(secondUser)), 100);
      assert.equal(await CreditTransaction.countDocuments({ userId: { $in: [firstUser, secondUser] }, type: 'purchase' }), 1);
    });
    await t.test('ledger write failure rolls back both claim and wallet credit', async () => {
      const owner = await person();
      const original = CreditTransaction.create;
      const claims = await Claim.countDocuments();
      CreditTransaction.create = async () => { throw new Error('SIMULATED_LEDGER_FAILURE'); };
      try { await assert.rejects(() => fulfill(request({ userId: owner, purchaseToken: 'fixture-token-ledger-failure' })), /PLAY_STORAGE_UNAVAILABLE/); }
      finally { CreditTransaction.create = original; }
      assert.equal(await balance(owner), 0);
      assert.equal(await Claim.countDocuments(), claims);
      assert.equal(await CreditTransaction.countDocuments({ userId: owner, type: 'purchase' }), 0);
    });
    await t.test('missing recovery key prevents startup rather than accepting unverifiable payments', async () => {
      assert.throws(() => createPlayCreditFulfillment({ connection: db.connection, User, UserCredit, CreditTransaction, Claim, verify, bindingSecret: secret }), /PLAY_INVALID_CONFIGURATION/);
    });
    await t.test('unsupported subscriptions and unknown products are rejected before verification', async () => {
      const before = calls;
      await assert.rejects(() => fulfill(request({ productId: 'nexus_plus_monthly' })), /PLAY_INVALID_CREDIT_PRODUCT/);
      await assert.rejects(() => fulfill(request({ productId: 'not-a-product' })), /PLAY_INVALID_CREDIT_PRODUCT/);
      assert.equal(calls, before);
    });
    await t.test('already acknowledged purchase without matching claim requires reconciliation', async () => {
      verified = { eligibleForFurtherValidation: true, needsAcknowledgement: false };
      await assert.rejects(() => fulfill(request({ purchaseToken: 'fixture-token-acknowledged' })), /PLAY_RECONCILIATION_REQUIRED/);
      assert.equal(await balance(a), 200);
      verified = { eligibleForFurtherValidation: true, needsAcknowledgement: true };
    });
    await t.test('a payment for a missing user creates neither wallet nor claim', async () => {
      const missing = 'aaaaaaaaaaaaaaaaaaaaaaaa';
      const claims = await Claim.countDocuments();
      await assert.rejects(() => fulfill(request({ userId: missing, purchaseToken: 'fixture-token-no-user' })), /PLAY_USER_NOT_FOUND/);
      assert.equal(await Claim.countDocuments(), claims);
      assert.equal(await UserCredit.countDocuments({ userId: missing }), 0);
    });
    await t.test('corrupt or overflowing balance fails closed', async () => {
      await UserCredit.updateOne({ userId: b }, { $set: { purchasedCredits: Number.MAX_SAFE_INTEGER } });
      const claims = await Claim.countDocuments();
      await assert.rejects(() => fulfill(request({ userId: b, purchaseToken: 'fixture-token-overflow' })), /PLAY_RECONCILIATION_REQUIRED/);
      assert.equal(await Claim.countDocuments(), claims);
      assert.equal(await balance(b), Number.MAX_SAFE_INTEGER);
    });
    await t.test('replay with missing ledger does not silently grant again', async () => {
      await CreditTransaction.deleteOne({ userId: a, type: 'purchase', referenceId: `play:${defaultClaimId}` });
      await assert.rejects(() => fulfill(request()), /PLAY_RECONCILIATION_REQUIRED/);
      assert.equal(await balance(a), 200);
    });
  } finally { await db.close(); }
});
