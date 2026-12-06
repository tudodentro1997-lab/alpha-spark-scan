import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { getPlayBillingProduct } from './playBillingCatalog.js';

// This is an unconnected preparation component, not an HTTP API or purchase
// authorization. A trusted caller MUST first verify with Google that the
// purchase is eligible and bound to the same user and product, then create the
// claim and grant the entitlement in the SAME Mongo transaction. A caller MUST
// NOT grant again when alreadyClaimed is true. The checkout remains disabled.
function error(code) { return Object.assign(new Error(code), { code }); }

export function createPlayPurchaseClaimModel(connection) {
  if (!connection || typeof connection.model !== 'function') throw error('PLAY_CLAIM_INVALID');
  if (connection.models.PlayPurchaseClaim) return connection.models.PlayPurchaseClaim;
  const schema = new mongoose.Schema({
    _id: { type: String, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
    productId: { type: String, required: true, immutable: true },
    // Encrypted Google token, available only to explicit server-side recovery.
    recoveryEnvelope: { type: mongoose.Schema.Types.Mixed, required: true, immutable: true, select: false },
    createdAt: { type: Date, default: Date.now, immutable: true },
  }, { versionKey: false, autoCreate: false, autoIndex: false });
  return connection.model('PlayPurchaseClaim', schema);
}

export async function claimPlayPurchase({ model, userId, productId, purchaseToken, session, vault } = {}) {
  if (!model?.db || typeof session?.inTransaction !== 'function' || !session.inTransaction() ||
      typeof vault?.seal !== 'function' || typeof vault?.open !== 'function' ||
      session.client !== model.db.getClient() || typeof userId !== 'string' || !/^[a-f\d]{24}$/i.test(userId) ||
      !getPlayBillingProduct(productId) || typeof purchaseToken !== 'string' || !purchaseToken || purchaseToken.length > 4096 ||
      purchaseToken === '.' || purchaseToken === '..' || /[\s\x00-\x1f\x7f]/.test(purchaseToken)) {
    throw error('PLAY_CLAIM_INVALID');
  }
  const claimId = createHash('sha256').update('andros-play-token-v1\0').update(purchaseToken).digest('hex');
  const existing = await model.findById(claimId).select('+recoveryEnvelope').session(session).lean();
  if (existing) {
    if (String(existing.userId) !== userId.toLowerCase() || existing.productId !== productId) throw error('PLAY_CLAIM_CONFLICT');
    try {
      if (vault.open({ userId: userId.toLowerCase(), productId, claimId, envelope: existing.recoveryEnvelope }) !== purchaseToken) throw error('PLAY_CLAIM_RECONCILIATION_REQUIRED');
    } catch { throw error('PLAY_CLAIM_RECONCILIATION_REQUIRED'); }
    return { claimId, alreadyClaimed: true };
  }
  try {
    const recoveryEnvelope = vault.seal({ userId: userId.toLowerCase(), productId, purchaseToken });
    await model.create([{ _id: claimId, userId, productId, recoveryEnvelope }], { session });
  } catch (cause) {
    if (cause?.code === 11000) throw error('PLAY_CLAIM_CONFLICT');
    if (cause?.code === 'PLAY_VAULT_INVALID') throw error('PLAY_CLAIM_RECONCILIATION_REQUIRED');
    throw cause;
  }
  return { claimId, alreadyClaimed: false };
}
