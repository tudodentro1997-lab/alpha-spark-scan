import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { buildBinanceReadonlyRequest } from '../../scripts/lib/binanceReadonlyRequest.mjs';

test('read-only account signature uses integral milliseconds even with clock midpoint offset', () => {
  const request = buildBinanceReadonlyRequest({ endpoint: '/api/v3/account', apiKey: 'fixture-key', secret: 'fixture-secret', timestamp: 1700000000000.5 });
  const url = new URL(request.url);
  assert.equal(url.searchParams.get('timestamp'), '1700000000001');
  const signature = url.searchParams.get('signature');
  url.searchParams.delete('signature');
  assert.equal(signature, crypto.createHmac('sha256', 'fixture-secret').update(url.searchParams.toString()).digest('hex'));
  assert.equal(request.options.method, 'GET');
  assert.equal(request.options.redirect, 'error');
  assert.equal(url.hostname, 'api.binance.com');
});

test('read-only adapter denies orders, withdrawals, alternate hosts and malformed endpoints', () => {
  for (const endpoint of ['/api/v3/order', '/api/v3/order/test', '/sapi/v1/capital/withdraw/apply', 'https://example.com/api/v3/account', '/api/v3/account/../order']) {
    assert.throws(() => buildBinanceReadonlyRequest({ endpoint }), /ENDPOINT_DENIED/);
  }
});

test('public clock never transmits credentials; signed reads reject incomplete input', () => {
  assert.deepEqual(buildBinanceReadonlyRequest({ endpoint: '/api/v3/time', apiKey: 'fixture' }).options.headers, {});
  for (const timestamp of [undefined, NaN, Infinity, -1]) {
    assert.throws(() => buildBinanceReadonlyRequest({ endpoint: '/api/v3/account', apiKey: 'fixture', secret: 'fixture', timestamp }), /INVALID_SIGNING_INPUT/);
  }
});
