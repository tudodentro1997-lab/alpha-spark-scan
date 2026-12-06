import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayProductConsumer } from '../services/playProductConsumer.js';

const request = { productId: 'nexus_credits_100', purchaseToken: 'fixture/token?private' };
function setup(fetchImpl = async () => new Response(null, { status: 204 }), overrides = {}) {
  const requests = [];
  const consume = createPlayProductConsumer({ getAccessToken: async () => 'fixture-access-token',
    fetchImpl: async (url, options) => { requests.push({ url, options }); return fetchImpl(url, options); }, ...overrides });
  return { consume, requests };
}
test('sends only a catalog credit product to the fixed Google consume endpoint', async () => {
  const { consume, requests } = setup();
  assert.deepEqual(await consume(request), { status: 'CONSUMED' });
  assert.equal(requests[0].url, 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.alphaspark.scan/purchases/products/nexus_credits_100/tokens/fixture%2Ftoken%3Fprivate:consume');
  assert.equal(requests[0].options.method, 'POST');
  assert.equal(requests[0].options.redirect, 'error');
  assert.equal(requests[0].options.body, undefined);
});
test('invalid products and tokens never send requests', async () => {
  const { consume, requests } = setup();
  for (const patch of [{ productId: 'nexus_plus_monthly' }, { productId: '../other' }, { purchaseToken: '' },
    { purchaseToken: '..' }, { purchaseToken: 'with\nnewline' }, { purchaseToken: 'x'.repeat(4097) }]) {
    await assert.rejects(() => consume({ ...request, ...patch }), /PLAY_CONSUME_INVALID/);
  }
  assert.equal(requests.length, 0);
});
test('each non-success response remains ambiguous and never causes retry', async () => {
  for (const status of [202, 400, 401, 403, 404, 409, 429, 500]) {
    const { consume, requests } = setup(async () => new Response('fixture/token?private', { status }));
    assert.deepEqual(await consume(request), { status: 'RECONCILE' });
    assert.equal(requests.length, 1);
  }
});
test('late OAuth completion after timeout cannot initiate a purchase operation', async () => {
  let release;
  const { consume, requests } = setup(undefined, { timeoutMs: 20, getAccessToken: () => new Promise(resolve => { release = resolve; }) });
  assert.deepEqual(await consume(request), { status: 'RECONCILE' });
  release('fixture-access-token');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests.length, 0);
});
test('network failures and redirects are ambiguous without leaking the token', async () => {
  const { consume, requests } = setup(async () => { throw new Error(request.purchaseToken); });
  const result = await consume(request);
  assert.deepEqual(result, { status: 'RECONCILE' });
  assert.equal(JSON.stringify(result).includes(request.purchaseToken), false);
  assert.equal(requests.length, 1);
});
test('timeout returns ambiguous result even if provider never responds', async () => {
  const { consume, requests } = setup(() => new Promise(() => {}), { timeoutMs: 20 });
  assert.deepEqual(await consume(request), { status: 'RECONCILE' });
  assert.equal(requests[0].options.signal.aborted, true);
});
test('bad or unavailable OAuth credentials cause no Google request', async () => {
  for (const getAccessToken of [async () => 'bad\ntoken', async () => null, async () => { throw new Error(request.purchaseToken); }]) {
    const { consume, requests } = setup(undefined, { getAccessToken });
    assert.deepEqual(await consume(request), { status: 'RECONCILE' });
    assert.equal(requests.length, 0);
  }
});
test('configuration and timeout bounds are checked before operation', () => {
  for (const args of [{}, { getAccessToken: async () => '', timeoutMs: 0 }, { getAccessToken: async () => '', timeoutMs: 30001 }]) {
    assert.throws(() => createPlayProductConsumer(args), /PLAY_CONSUME_INVALID/);
  }
});
