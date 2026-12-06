import test from 'node:test';
import assert from 'node:assert/strict';
import { protectObservationClient, observationOrderRefusal } from '../services/exchange/observationExecutionLock.js';

const methods = ['createOrder', 'createOrders', 'createMarketOrder', 'createLimitOrder',
  'createStopLossOrder', 'createTakeProfitOrder', 'privatePostOrderListOco',
  'fapiPrivatePostOrder', 'privatePostTradeOrder', 'privatePostOrderCancel', 'privatePostTradeClosePosition',
  'privatePostV5PositionTradingStop', 'closePosition', 'request', 'fetch2', 'fetch'];

for (const name of methods) {
  test(`observation blocks ${name} before a private request`, async () => {
    let calls = 0;
    const client = protectObservationClient({ [name]: async () => { calls++; return {}; } });
    await assert.rejects(() => client[name]({ isManual: true, isAdmin: true }), { code: 'OBSERVATION_ONLY' });
    assert.equal(calls, 0);
  });
}
test('read-only requests and state remain available', async () => {
  const client = protectObservationClient({ id: 'fixture', value: 7, async fetchOHLCV() { return this.value; } });
  assert.equal(client.id, 'fixture');
  assert.equal(await client.fetchOHLCV(), 7);
});
test('simultaneous attempts remain blocked regardless of options', async () => {
  let calls = 0;
  const client = protectObservationClient({ async createOrder() { calls++; } });
  const outcomes = await Promise.allSettled(Array.from({ length: 25 }, () => client.createOrder({ mode: 'REAL', scoutReady: true })));
  assert(outcomes.every(result => result.status === 'rejected' && result.reason.code === 'OBSERVATION_ONLY'));
  assert.equal(calls, 0);
});
test('server refusal cannot be activated by payload', () => {
  assert.equal(observationOrderRefusal({ isManual: true, isAdmin: true }).error, 'OBSERVATION_ONLY');
});
test('real exchange adapters create protected clients without credentials or network', async () => {
  const [{ BinanceAdapter }, { BybitAdapter }, { OkxAdapter }] = await Promise.all([
    import('../services/exchange/BinanceAdapter.js'), import('../services/exchange/BybitAdapter.js'),
    import('../services/exchange/OkxAdapter.js')
  ]);
  for (const Adapter of [BinanceAdapter, BybitAdapter, OkxAdapter]) {
    const adapter = new Adapter('', '', '');
    await assert.rejects(() => adapter.ccxt.createOrder('BTC/USDT', 'market', 'buy', 1), { code: 'OBSERVATION_ONLY' });
    await assert.rejects(() => adapter.ccxt.cancelOrder('fictional', 'BTC/USDT'), { code: 'OBSERVATION_ONLY' });
  }
});
