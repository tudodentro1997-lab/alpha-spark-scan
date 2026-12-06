import { createHmac, timingSafeEqual } from 'node:crypto';

// Preparatory, disconnected component. These assessments are NOT authorization
// to grant credits, acknowledge purchases or change a subscription. The caller
// must obtain the response directly from Google's authenticated server API and
// still enforce a globally unique token claim and transactional fulfillment.

const hexAccountId = /^[0-9a-f]{64}$/;
const userObjectId = /^[0-9a-f]{24}$/;
const timestamp = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/;

export function playAccountId(userId, secret) {
  // Stable server-derived pseudonym; never send the secret or the user ID to
  // Google. Old keys must be retained for verification after key rotation.
  if (typeof userId !== 'string' || !userObjectId.test(userId) ||
      !Buffer.isBuffer(secret) || secret.length < 32) {
    throw new TypeError('INVALID_PLAY_ACCOUNT_BINDING');
  }
  return createHmac('sha256', secret).update('andros-play-account-v1\0').update(userId).digest('hex');
}

function matchingAccount(actual, expected) {
  if (typeof actual !== 'string' || typeof expected !== 'string' ||
      !hexAccountId.test(actual) || !hexAccountId.test(expected)) return false;
  return timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'));
}

function validClock(now) {
  return now instanceof Date && Number.isFinite(now.getTime());
}

function timeMillis(value) {
  if (typeof value !== 'string' || !timestamp.test(value)) return NaN;
  return Date.parse(value);
}

function invalid(reason) { return { eligibleForFurtherValidation: false, reason }; }
function valid(needsAcknowledgement) {
  return { eligibleForFurtherValidation: true, needsAcknowledgement };
}

export function assessPlayProductEvidence(response, expectedAccountId, expectedProductId, now = new Date()) {
  if (!validClock(now) || !response || typeof response !== 'object' || Array.isArray(response) ||
      typeof expectedProductId !== 'string' || !/^[a-z0-9_]{1,100}$/.test(expectedProductId)) return invalid('INVALID_EVIDENCE');
  // Google may omit productId in this response; the caller must use the same
  // server-allowed product ID in the authenticated products.get request URL.
  if (response.productId !== undefined && response.productId !== expectedProductId) return invalid('PRODUCT_RECONCILIATION_REQUIRED');
  if (!matchingAccount(response.obfuscatedExternalAccountId, expectedAccountId)) return invalid('ACCOUNT_BINDING_MISMATCH');
  if (response.purchaseState !== 0) return invalid('NOT_PURCHASED');
  // A consumed token needs durable reconciliation; never grant it again here.
  if (response.consumptionState !== 0) return invalid('CONSUMPTION_RECONCILIATION_REQUIRED');
  const quantity = response.quantity === undefined ? 1 : response.quantity;
  if (quantity !== 1) return invalid('UNSUPPORTED_QUANTITY');
  if (response.refundableQuantity !== undefined && response.refundableQuantity !== 1) return invalid('REFUND_RECONCILIATION_REQUIRED');
  if (response.acknowledgementState !== 0 && response.acknowledgementState !== 1) return invalid('INVALID_ACKNOWLEDGEMENT_STATE');
  // API provides milliseconds as an integer encoded as a string.
  const rawTime = response.purchaseTimeMillis;
  if (typeof rawTime !== 'string' || !/^[0-9]{1,16}$/.test(rawTime)) return invalid('INVALID_PURCHASE_TIME');
  const millis = Number(rawTime);
  if (!Number.isSafeInteger(millis) || millis <= 0 || millis > now.getTime()) return invalid('INVALID_PURCHASE_TIME');
  return valid(response.acknowledgementState === 0);
}

export function assessPlaySubscriptionEvidence(response, expectedAccountId, expectedProductId, now = new Date()) {
  if (!validClock(now) || !response || typeof response !== 'object' || Array.isArray(response) ||
      typeof expectedProductId !== 'string' || !/^[a-z0-9_]{1,100}$/.test(expectedProductId)) return invalid('INVALID_EVIDENCE');
  if (!matchingAccount(response.externalAccountIdentifiers?.obfuscatedExternalAccountId, expectedAccountId)) return invalid('ACCOUNT_BINDING_MISMATCH');
  // Cancellation, grace, pause and pending are deliberately held for lifecycle
  // reconciliation rather than guessed from a stale or incomplete response.
  if (response.subscriptionState !== 'SUBSCRIPTION_STATE_ACTIVE') return invalid('SUBSCRIPTION_RECONCILIATION_REQUIRED');
  if (response.linkedPurchaseToken) return invalid('LINKED_TOKEN_RECONCILIATION_REQUIRED');
  if (!Array.isArray(response.lineItems) || response.lineItems.length !== 1 ||
      response.lineItems[0]?.productId !== expectedProductId) return invalid('PRODUCT_RECONCILIATION_REQUIRED');
  const start = timeMillis(response.startTime);
  const end = timeMillis(response.lineItems[0].expiryTime);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > now.getTime() || end <= now.getTime() || end <= start) return invalid('INVALID_SUBSCRIPTION_PERIOD');
  if (!['ACKNOWLEDGEMENT_STATE_PENDING', 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED'].includes(response.acknowledgementState)) return invalid('INVALID_ACKNOWLEDGEMENT_STATE');
  return valid(response.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING');
}
