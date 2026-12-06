import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createKronosController } from '../services/quant/kronosController.js';

const id = '11111111-1111-1111-1111-111111111111';
const request = { symbol: 'BTCUSDT', market: 'spot', exchange: 'binance', timeframe: '15m' };
const response = () => ({ headers: {}, code: 200, setHeader(k, v) { this.headers[k] = v; }, status(code) { this.code = code; return this; }, json(value) { this.body = value; return this; } });
const controller = (options = {}) => createKronosController({ enabled: () => true, adminCheck: u => u.admin === true,
  normalizeSymbol: () => 'BTC/USDT', jobs: { enqueue: (owner, payload) => ({ id, owner, ...payload }), get: (owner, key) => owner === 'a' && key === id ? { id } : null }, ...options });

test('requires an authenticated owner', () => {
  const res = response(); controller().create({ body: request }, res); assert.equal(res.code, 401);
});
test('disabled mode cannot submit work', () => {
  const res = response(); controller({ enabled: () => false }).create({ user: { uid: 'a' }, body: request }, res); assert.equal(res.code, 503);
});
test('cannot select research, override id, or request arbitrary fields', () => {
  for (const extra of [{ mode: 'RESEARCH' }, { userId: 'b' }, { url: 'http://localhost' }]) {
    const res = response(); controller().create({ user: { uid: 'a' }, body: { ...request, ...extra } }, res); assert.equal(res.code, 400);
  }
});
test('futures requires admin', () => {
  const res = response(); controller().create({ user: { uid: 'a' }, body: { ...request, market: 'futures' } }, res); assert.equal(res.code, 403);
});
test('uses authenticated owner and normalized symbol', () => {
  const res = response(); controller().create({ user: { uid: 'a' }, body: request }, res);
  assert.equal(res.code, 202); assert.equal(res.body.data.owner, 'a'); assert.equal(res.body.data.symbol, 'BTC/USDT'); assert.equal(res.headers['Cache-Control'], 'private, no-store');
});
test('accepts only an opaque view context and never a client-provided plan', () => {
  const ok = response(); controller().create({ user: { uid: 'a' }, body: { ...request, viewContextId: 'a'.repeat(32) } }, ok);
  assert.equal(ok.code, 202); assert.equal(ok.body.data.viewContextId, 'a'.repeat(32));
  for (const extra of [{ viewContextId: '../other' }, { plan: { direction: 'LONG', entry: 1 } }]) {
    const res = response(); controller().create({ user: { uid: 'a' }, body: { ...request, ...extra } }, res); assert.equal(res.code, 400);
  }
});
test('preserves explicit futures settlement identity rather than substituting another contract', () => {
  const res = response();
  controller().create({ user: { uid: 'a', admin: true }, body: { ...request, symbol: 'BTC/USDT:BTC', market: 'futures' } }, res);
  assert.equal(res.code, 202); assert.equal(res.body.data.symbol, 'BTC/USDT:BTC');
});
test('rejects ambiguous or contradictory settlement notation', () => {
  for (const body of [{ ...request, symbol: 'BTCUSDT:BTC', market: 'futures' }, { ...request, symbol: 'BTC/USDT:USDT' }]) {
    const res = response(); controller().create({ user: { uid: 'a', admin: true }, body }, res); assert.equal(res.code, 400);
  }
});
test('other users cannot read a job even when they know its id', () => {
  const res = response(); controller().get({ user: { uid: 'b' }, params: { id } }, res); assert.equal(res.code, 404);
});
test('queue overload returns bounded error without internals', () => {
  const res = response(); controller({ jobs: { enqueue() { throw new Error('QUEUE_FULL'); } } }).create({ user: { uid: 'a' }, body: request }, res); assert.equal(res.code, 429); assert.equal(res.body.error, 'QUEUE_FULL');
});
