import test from 'node:test';
import assert from 'node:assert/strict';
import { createGooglePlayOAuthProvider, createPlayPurchaseVerifier } from '../services/playPurchaseVerifier.js';
import { playAccountId } from '../services/playBillingEvidence.js';

const userId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const secret = Buffer.alloc(32, 1);
const accountId = playAccountId(userId, secret);
const now = new Date('2026-11-30T12:00:00.000Z');
const purchaseToken = 'purchase-token-fixture-123456';
const productEvidence = () => ({ obfuscatedExternalAccountId: accountId, purchaseState: 0,
  consumptionState: 0, acknowledgementState: 0, purchaseTimeMillis: String(now.getTime() - 1000) });
const subscriptionEvidence = () => ({ externalAccountIdentifiers: { obfuscatedExternalAccountId: accountId },
  subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE', acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
  startTime: '2026-11-01T00:00:00Z', lineItems: [{ productId: 'nexus_plus_monthly', expiryTime: '2026-12-01T00:00:00Z' }] });
const jsonResponse = (payload, status = 200) => new Response(JSON.stringify(payload), { status });
function setup({ response = jsonResponse(productEvidence()), token = 'fixture-access-token', fetcher } = {}) {
  const requests = [];
  const verifier = createPlayPurchaseVerifier({
    getAccessToken: async () => token,
    fetchImpl: fetcher || (async (url, options) => { requests.push({ url, options }); return response; }),
    now: () => now,
  });
  return { verifier, requests };
}
const creditsRequest = () => ({ userId, secret, productId: 'nexus_credits_100', purchaseToken });

test('Google OAuth provider requests the Android Publisher scope and reuses its client', async () => {
  const instances = [];
  class FakeGoogleAuth {
    constructor(options) { this.options = options; this.calls = 0; instances.push(this); }
    async getAccessToken() { this.calls++; return 'fixture-access-token'; }
  }
  const getAccessToken = createGooglePlayOAuthProvider({ GoogleAuthClass: FakeGoogleAuth });
  assert.equal(await getAccessToken(), 'fixture-access-token');
  assert.equal(await getAccessToken(), 'fixture-access-token');
  assert.equal(instances.length, 1);
  assert.deepEqual(instances[0].options.scopes, ['https://www.googleapis.com/auth/androidpublisher']);
  assert.equal(instances[0].calls, 2);
});

test('verifies an allowed product only against the fixed Google API and returns no credentials', async () => {
  const { verifier, requests } = setup();
  const result = await verifier(creditsRequest());
  assert.deepEqual(result, { eligibleForFurtherValidation: true, needsAcknowledgement: true });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.alphaspark.scan/purchases/products/nexus_credits_100/tokens/${purchaseToken}`);
  assert.equal(requests[0].options.method, 'GET');
  assert.equal(requests[0].options.redirect, 'error');
  assert.equal(requests[0].options.headers.Authorization, 'Bearer fixture-access-token');
  assert.equal(JSON.stringify(result).includes(purchaseToken), false);
});

test('checks subscriptions with the v2 endpoint and expected product', async () => {
  const { verifier, requests } = setup({ response: jsonResponse(subscriptionEvidence()) });
  const result = await verifier({ ...creditsRequest(), productId: 'nexus_plus_monthly' });
  assert.equal(result.eligibleForFurtherValidation, true);
  assert.match(requests[0].url, /\/purchases\/subscriptionsv2\/tokens\//);
});

test('unknown product, invalid identity and invalid tokens never request Google', async () => {
  const { verifier, requests } = setup();
  for (const patch of [{ productId: '../unknown' }, { userId: 'bad' }, { secret: Buffer.alloc(3) },
    { purchaseToken: '' }, { purchaseToken: '..' }, { purchaseToken: 'a\ncontrol' }, { purchaseToken: 'x'.repeat(4097) }]) {
    await assert.rejects(() => verifier({ ...creditsRequest(), ...patch }), /PLAY_/);
  }
  assert.equal(requests.length, 0);
});

test('escapes token path separators while retaining fixed API origin', async () => {
  const { verifier, requests } = setup();
  await verifier({ ...creditsRequest(), purchaseToken: 'token-with/path-and?characters' });
  assert.match(requests[0].url, /tokens\/token-with%2Fpath-and%3Fcharacters$/);
});

test('rejects account mismatch, pending purchase and mismatched product', async () => {
  for (const evidence of [{ ...productEvidence(), obfuscatedExternalAccountId: 'b'.repeat(64) },
    { ...productEvidence(), purchaseState: 2 }, { ...productEvidence(), productId: 'nexus_credits_1500' }]) {
    const { verifier } = setup({ response: jsonResponse(evidence) });
    assert.equal((await verifier(creditsRequest())).eligibleForFurtherValidation, false);
  }
});

test('fails closed on Google errors without exposing URL, tokens or response', async () => {
  for (const status of [401, 403, 404, 429, 500]) {
    const { verifier } = setup({ response: jsonResponse({ error: purchaseToken }, status) });
    await assert.rejects(() => verifier(creditsRequest()), error =>
      error.code === 'PLAY_VERIFICATION_UNAVAILABLE' && !String(error).includes(purchaseToken));
  }
});

test('does not send a request when authorization is unavailable', async () => {
  for (const token of [null, '', 'bad\ntoken']) {
    const { verifier, requests } = setup({ token });
    await assert.rejects(() => verifier(creditsRequest()), /PLAY_VERIFICATION_UNAVAILABLE/);
    assert.equal(requests.length, 0);
  }
});

test('sanitizes provider and network exceptions', async () => {
  const { verifier } = setup({ fetcher: async () => { throw new Error(purchaseToken); } });
  await assert.rejects(() => verifier(creditsRequest()), error =>
    error.code === 'PLAY_VERIFICATION_UNAVAILABLE' && !String(error).includes(purchaseToken));
});

test('rejects invalid, oversized and non-object Google responses', async () => {
  for (const response of [new Response('{bad', { status: 200 }), jsonResponse('not-an-object'),
    new Response('x'.repeat(65537), { status: 200 })]) {
    const { verifier } = setup({ response });
    await assert.rejects(() => verifier(creditsRequest()), /PLAY_VERIFICATION_UNAVAILABLE/);
  }
});

test('aborts when Google does not respond within the configured deadline', async () => {
  const verifier = createPlayPurchaseVerifier({ getAccessToken: async () => 'fixture-access-token', timeoutMs: 10,
    fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('timeout')))), now: () => now });
  await assert.rejects(() => verifier(creditsRequest()), /PLAY_VERIFICATION_UNAVAILABLE/);
});

test('an OAuth result arriving after the timeout cannot initiate a request', async () => {
  let finishToken;
  let requests = 0;
  const verifier = createPlayPurchaseVerifier({ getAccessToken: () => new Promise(resolve => { finishToken = resolve; }),
    timeoutMs: 10, fetchImpl: async () => { requests++; return jsonResponse(productEvidence()); }, now: () => now });
  await assert.rejects(() => verifier(creditsRequest()), /PLAY_VERIFICATION_UNAVAILABLE/);
  finishToken('fixture-access-token');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests, 0);
});
