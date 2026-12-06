import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { replicaMongo } from './securityFinance20261025/mongo.mjs';
import { createPlayPurchaseClaimModel, claimPlayPurchase } from '../services/playPurchaseClaim.js';
import { createPlayPurchaseVault } from '../services/playPurchaseVault.js';

test('Play purchase claims have global ownership and transactional rollback', { timeout: 180000 }, async t => {
  const db = await replicaMongo();
  try {
    const Claim = createPlayPurchaseClaimModel(db.connection);
    await Claim.createCollection();
    const ownerA = new mongoose.Types.ObjectId();
    const ownerB = new mongoose.Types.ObjectId();
    const token = 'fixture-google-purchase-token-123456';
    const vault = createPlayPurchaseVault({ activeKeyId: 'fixture', keys: { fixture: Buffer.alloc(32, 3) } });
    const input = { model: Claim, vault, userId: String(ownerA), productId: 'nexus_credits_100', purchaseToken: token };
    async function transaction(args, afterClaim) {
      const session = await db.connection.startSession();
      try {
        let result;
        await session.withTransaction(async () => { result = await claimPlayPurchase({ ...args, session }); await afterClaim?.(); });
        return result;
      } finally { await session.endSession(); }
    }

    await t.test('requires an active transaction and valid catalog input', async () => {
      await assert.rejects(() => claimPlayPurchase(input), /PLAY_CLAIM_INVALID/);
      const session = await db.connection.startSession();
      try { await assert.rejects(() => claimPlayPurchase({ ...input, session }), /PLAY_CLAIM_INVALID/); }
      finally { await session.endSession(); }
      await assert.rejects(() => transaction({ ...input, productId: '../outside' }), /PLAY_CLAIM_INVALID/);
      await assert.rejects(() => transaction({ ...input, userId: 'bad' }), /PLAY_CLAIM_INVALID/);
      assert.equal(await Claim.countDocuments(), 0);
    });

    await t.test('creates claim, never stores raw token, and same owner can replay', async () => {
      const first = await transaction(input);
      const repeat = await transaction(input);
      assert.equal(first.claimId, repeat.claimId);
      assert.equal(first.alreadyClaimed, false);
      assert.equal(repeat.alreadyClaimed, true);
      assert.equal(first.claimId.length, 64);
      assert.equal((await Claim.countDocuments()), 1);
      const stored = await Claim.findById(first.claimId).select('+recoveryEnvelope').lean();
      assert.equal(String(stored.userId), String(ownerA));
      assert.equal(JSON.stringify(stored).includes(token), false);
      assert.equal(vault.open({ userId: String(ownerA), productId: input.productId, claimId: first.claimId, envelope: stored.recoveryEnvelope }), token);
      assert.equal((await Claim.findById(first.claimId).lean()).recoveryEnvelope, undefined);
    });

    await t.test('other account or product cannot claim the same token', async () => {
      await assert.rejects(() => transaction({ ...input, userId: String(ownerB) }), /PLAY_CLAIM_CONFLICT/);
      await assert.rejects(() => transaction({ ...input, productId: 'nexus_credits_300' }), /PLAY_CLAIM_CONFLICT/);
    });

    await t.test('aborted transaction does not leave a claim', async () => {
      const abortToken = 'fixture-google-purchase-token-abort';
      await assert.rejects(() => transaction({ ...input, purchaseToken: abortToken }, () => { throw new Error('SIMULATED_GRANT_FAILURE'); }), /SIMULATED_GRANT_FAILURE/);
      assert.equal(await Claim.countDocuments(), 1);
      assert.ok((await transaction({ ...input, purchaseToken: abortToken })).claimId);
    });

    await t.test('two owners racing for the same new token cannot both succeed', async () => {
      const concurrentToken = 'fixture-google-purchase-token-concurrent';
      const results = await Promise.allSettled([
        transaction({ ...input, purchaseToken: concurrentToken }),
        transaction({ ...input, purchaseToken: concurrentToken, userId: String(ownerB) }),
      ]);
      assert.equal(results.filter(item => item.status === 'fulfilled').length, 1);
      assert.equal(results.filter(item => item.status === 'rejected').length, 1);
      assert.equal(await Claim.countDocuments(), 3);
    });

    await t.test('concurrent repeats by the same owner never both create a claim', async () => {
      const shared = { ...input, purchaseToken: 'fixture-google-purchase-token-same-owner' };
      const results = await Promise.allSettled([transaction(shared), transaction(shared)]);
      assert.equal(results.filter(item => item.status === 'fulfilled' && !item.value.alreadyClaimed).length, 1);
      assert.equal(await Claim.countDocuments(), 4);
      assert.equal((await transaction(shared)).alreadyClaimed, true);
    });

    await t.test('missing or corrupted recovery evidence cannot be replayed as a completed claim', async () => {
      const legacy = { ...input, purchaseToken: 'fixture-legacy-token' };
      const created = await transaction(legacy);
      await Claim.collection.updateOne({ _id: created.claimId }, { $unset: { recoveryEnvelope: '' } });
      await assert.rejects(() => transaction(legacy), /PLAY_CLAIM_RECONCILIATION_REQUIRED/);
      assert.equal(await Claim.countDocuments({ _id: created.claimId }), 1);
    });
  } finally { await db.close(); }
});
