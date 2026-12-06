import { assessPlayProductEvidence, assessPlaySubscriptionEvidence, playAccountId } from './playBillingEvidence.js';
import { GoogleAuth } from 'google-auth-library';
import { getPlayBillingProduct } from './playBillingCatalog.js';

// Preparatory server-side reader. This module does not grant benefits, create a
// token claim, consume or acknowledge purchases, or expose an HTTP endpoint.
// `getAccessToken` must come from a trusted server-side OAuth provider. Never
// use an access token supplied by a client as a Google credential.
const BASE = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.alphaspark.scan/purchases';
const MAX_BODY_BYTES = 65536;
const GOOGLE_PLAY_SCOPE = 'https://www.googleapis.com/auth/androidpublisher';

// Uses Google Application Default Credentials, resolved only by the server.
// The underlying library manages token refresh; no key is stored in the app.
export function createGooglePlayOAuthProvider({ GoogleAuthClass = GoogleAuth } = {}) {
  const auth = new GoogleAuthClass({ scopes: [GOOGLE_PLAY_SCOPE] });
  return () => auth.getAccessToken();
}

function failure(code) {
  return Object.assign(new Error(code), { code });
}

async function readJson(response) {
  if (!response?.ok || !response.body) throw failure('PLAY_VERIFICATION_UNAVAILABLE');
  const declared = response.headers?.get('content-length');
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > MAX_BODY_BYTES)) throw failure('PLAY_VERIFICATION_UNAVAILABLE');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) throw failure('PLAY_VERIFICATION_UNAVAILABLE');
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    const value = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw failure('PLAY_VERIFICATION_UNAVAILABLE');
    return value;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export function createPlayPurchaseVerifier({ getAccessToken, fetchImpl = fetch, now = () => new Date(), timeoutMs = 8000 } = {}) {
  if (typeof getAccessToken !== 'function' || typeof fetchImpl !== 'function' || typeof now !== 'function' ||
      !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000) throw failure('PLAY_INVALID_CONFIGURATION');

  return async function verifyPlayPurchase({ userId, secret, productId, purchaseToken } = {}) {
    const kind = getPlayBillingProduct(productId)?.kind;
    if (!kind || typeof purchaseToken !== 'string' || !purchaseToken || purchaseToken === '.' || purchaseToken === '..' ||
        purchaseToken.length > 4096 || /[\s\x00-\x1f\x7f]/.test(purchaseToken)) {
      throw failure('PLAY_INVALID_REQUEST');
    }
    let expectedAccountId;
    try { expectedAccountId = playAccountId(userId, secret); }
    catch { throw failure('PLAY_INVALID_REQUEST'); }

    const controller = new AbortController();
    let timer;
    const timeout = new Promise((_resolve, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(failure('PLAY_VERIFICATION_UNAVAILABLE')); }, timeoutMs);
    });
    try {
      const operation = async () => {
        const accessToken = await getAccessToken({ signal: controller.signal });
        if (controller.signal.aborted || typeof accessToken !== 'string' || !/^[A-Za-z0-9._~+/-]+=*$/.test(accessToken) || accessToken.length > 8192) {
          throw failure('PLAY_VERIFICATION_UNAVAILABLE');
        }
        const encodedToken = encodeURIComponent(purchaseToken);
        const url = kind === 'product'
          ? `${BASE}/products/${productId}/tokens/${encodedToken}`
          : `${BASE}/subscriptionsv2/tokens/${encodedToken}`;
        const response = await fetchImpl(url, { method: 'GET', headers: { Authorization: `Bearer ${accessToken}` },
          redirect: 'error', signal: controller.signal });
        const evidence = await readJson(response);
        return kind === 'product'
          ? assessPlayProductEvidence(evidence, expectedAccountId, productId, now())
          : assessPlaySubscriptionEvidence(evidence, expectedAccountId, productId, now());
      };
      return await Promise.race([operation(), timeout]);
    } catch {
      // Provider errors often include the purchase token in their URL or body.
      // Do not expose or log the original exception at this boundary.
      throw failure('PLAY_VERIFICATION_UNAVAILABLE');
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  };
}
