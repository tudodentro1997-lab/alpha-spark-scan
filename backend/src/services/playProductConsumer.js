import { getPlayBillingProduct } from './playBillingCatalog.js';

// Disconnected transport, never an HTTP endpoint. A future trusted caller must
// first verify the purchase with Google, atomically grant it once, and check the
// durable claim/ledger. RECONCILE is deliberately not success or failure: the
// POST may have succeeded before a timeout; query Google before any retry.
const BASE = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.alphaspark.scan/purchases/products';
const invalid = () => Object.assign(new Error('PLAY_CONSUME_INVALID'), { code: 'PLAY_CONSUME_INVALID' });

export function createPlayProductConsumer({ getAccessToken, fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  if (typeof getAccessToken !== 'function' || typeof fetchImpl !== 'function' ||
      !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000) throw invalid();
  return async function consume({ productId, purchaseToken } = {}) {
    if (getPlayBillingProduct(productId)?.kind !== 'product' || typeof purchaseToken !== 'string' ||
        !purchaseToken || purchaseToken.length > 4096 || purchaseToken === '.' || purchaseToken === '..' ||
        /[\s\x00-\x1f\x7f]/.test(purchaseToken)) throw invalid();
    const controller = new AbortController();
    let timer;
    const timeout = new Promise(resolve => { timer = setTimeout(() => { controller.abort(); resolve({ status: 'RECONCILE' }); }, timeoutMs); });
    try {
      const operation = async () => {
        const accessToken = await getAccessToken({ signal: controller.signal });
        if (controller.signal.aborted || typeof accessToken !== 'string' || accessToken.length > 8192 ||
            !/^[A-Za-z0-9._~+/-]+=*$/.test(accessToken)) return { status: 'RECONCILE' };
        const url = `${BASE}/${productId}/tokens/${encodeURIComponent(purchaseToken)}:consume`;
        const response = await fetchImpl(url, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` },
          redirect: 'error', signal: controller.signal });
        // Never read/log the body: provider errors can contain purchase tokens.
        response?.body?.cancel().catch(() => {});
        return { status: response?.status === 200 || response?.status === 204 ? 'CONSUMED' : 'RECONCILE' };
      };
      return await Promise.race([operation(), timeout]);
    } catch {
      return { status: 'RECONCILE' };
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  };
}
