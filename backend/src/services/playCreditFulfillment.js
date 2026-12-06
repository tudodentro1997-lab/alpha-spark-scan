import { claimPlayPurchase } from './playPurchaseClaim.js';
import { getPlayBillingProduct } from './playBillingCatalog.js';

// Isolated preparation component. It is not mounted on a route and MUST NOT be
// enabled until the verifier is wired to Google, the Android flow is complete,
// and consume/acknowledgement, refund and recovery are implemented and tested.
// In particular, a committed credit is not proof that Google consumed a token.
const SAFE_STORAGE_ERRORS = new Set([
  'PLAY_USER_NOT_FOUND', 'PLAY_WALLET_UNAVAILABLE', 'PLAY_RECONCILIATION_REQUIRED',
  'PLAY_WALLET_CONFLICT', 'PLAY_CLAIM_INVALID', 'PLAY_CLAIM_CONFLICT', 'PLAY_CLAIM_RECONCILIATION_REQUIRED',
]);
function failure(code) { return Object.assign(new Error(code), { code }); }

export function createPlayCreditFulfillment({ connection, User, UserCredit, CreditTransaction, Claim, verify, vault, bindingSecret } = {}) {
  const models = [User, UserCredit, CreditTransaction, Claim];
  if (!connection || typeof connection.startSession !== 'function' || typeof verify !== 'function' ||
      typeof vault?.seal !== 'function' || typeof vault?.open !== 'function' ||
      !Buffer.isBuffer(bindingSecret) || bindingSecret.length < 32 ||
      models.some(model => !model?.db || model.db.getClient() !== connection.getClient())) {
    throw failure('PLAY_INVALID_CONFIGURATION');
  }
  // The binding key is configured by the server, never accepted from a request.
  const serverBindingSecret = Buffer.from(bindingSecret);

  return async function fulfillPlayCredits(input = {}) {
    const { userId, productId, purchaseToken } = input;
    const product = getPlayBillingProduct(productId);
    const amount = product?.kind === 'product' ? product.credits : null;
    if (!amount) throw failure('PLAY_INVALID_CREDIT_PRODUCT');
    if (typeof userId !== 'string' || !/^[a-f\d]{24}$/i.test(userId) ||
        typeof purchaseToken !== 'string' || !purchaseToken || purchaseToken.length > 4096 ||
        purchaseToken === '.' || purchaseToken === '..' || /[\s\x00-\x1f\x7f]/.test(purchaseToken)) {
      throw failure('PLAY_INVALID_REQUEST');
    }
    // This must be the server-owned verifier, never a client-supplied result.
    let evidence;
    try { evidence = await verify({ userId, productId, purchaseToken, secret: serverBindingSecret }); }
    catch { throw failure('PLAY_VERIFICATION_UNAVAILABLE'); }
    if (evidence?.eligibleForFurtherValidation !== true || typeof evidence.needsAcknowledgement !== 'boolean') {
      throw failure('PLAY_PURCHASE_NOT_ELIGIBLE');
    }
    let session;
    try {
      session = await connection.startSession();
      let result;
      await session.withTransaction(async () => {
        const user = await User.findById(userId).session(session).lean();
        if (!user) throw failure('PLAY_USER_NOT_FOUND');
        const wallet = await UserCredit.findOne({ userId }).session(session).lean();
        if (!wallet) throw failure('PLAY_WALLET_UNAVAILABLE');
        if (!Number.isSafeInteger(wallet.purchasedCredits) || wallet.purchasedCredits < 0 ||
            wallet.purchasedCredits > Number.MAX_SAFE_INTEGER - amount) throw failure('PLAY_RECONCILIATION_REQUIRED');

        const claim = await claimPlayPurchase({ model: Claim, userId, productId, purchaseToken, session, vault });
        const referenceId = `play:${claim.claimId}`;
        const ledger = await CreditTransaction.findOne({ type: 'purchase', referenceId }).session(session).lean();
        if (claim.alreadyClaimed) {
          if (!ledger || String(ledger.userId) !== userId.toLowerCase() || ledger.amount !== amount ||
              ledger.featureUsed !== `play:${productId}`) throw failure('PLAY_RECONCILIATION_REQUIRED');
          result = { claimId: claim.claimId, amount, replayed: true, needsAcknowledgement: evidence.needsAcknowledgement };
          return;
        }
        // A previously acknowledged token without our claim may have already
        // delivered a benefit elsewhere; do not guess or grant it again.
        if (ledger || !evidence.needsAcknowledgement) throw failure('PLAY_RECONCILIATION_REQUIRED');
        const update = await UserCredit.updateOne({ _id: wallet._id, userId, purchasedCredits: wallet.purchasedCredits },
          { $inc: { purchasedCredits: amount } }, { session });
        if (update.matchedCount !== 1) throw failure('PLAY_WALLET_CONFLICT');
        await CreditTransaction.create([{ userId, type: 'purchase', amount,
          featureUsed: `play:${productId}`, referenceId }], { session });
        result = { claimId: claim.claimId, amount, replayed: false, needsAcknowledgement: true };
      }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary', maxCommitTimeMS: 5000 });
      return result;
    } catch (cause) {
      if (SAFE_STORAGE_ERRORS.has(cause?.code)) throw failure(cause.code);
      if (cause?.code === 11000) throw failure('PLAY_RECONCILIATION_REQUIRED');
      // Do not expose database details or provider tokens to future callers.
      throw failure('PLAY_STORAGE_UNAVAILABLE');
    } finally {
      if (session) await session.endSession().catch(() => {});
    }
  };
}
