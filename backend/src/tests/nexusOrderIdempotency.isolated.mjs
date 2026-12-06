import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DurableOrderCoordinator, executionScopeKey, signalExecutionIdentity, stableClientOrderId, lookupOrderByClientId } from '../services/execution/durableOrderCoordinator.js';
import { createMockReservationStore } from './nexusExecutionStore.mock.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const output = path.join(root, 'audit_results/nexus_idempotency_2026_10_05/coordination');
const results = [];
const scope = executionScopeKey();
const request = { symbol: 'BTC/USDT:USDT', side: 'buy', amount: 1 };
const args = extra => ({ scope, kind: 'ENTRY', identity: 'fixture-signal', request, lookup: async () => null, ...extra });
async function check(name, run) {
  try { await run(); results.push({ name, status: 'PASS' }); }
  catch (error) { results.push({ name, status: 'FAIL', error: error.stack }); }
}
await check('ISO and numeric timestamps identify the same decision', () => {
  const iso = '2026-10-01T10:00:00.000Z';
  assert.equal(signalExecutionIdentity({ timestamp: iso }), signalExecutionIdentity({ timestamp: Date.parse(iso) }));
  assert.notEqual(signalExecutionIdentity({ timestamp: iso }), signalExecutionIdentity({ timestamp: '2026-10-01T10:01:00.000Z' }));
});
await check('automatic signal without identity fails closed', () => assert.throws(() => signalExecutionIdentity({ timestamp: 'invalid' }), /IDENTITY_REQUIRED/));
await check('explicit manual requests get a new bounded identifier', () => {
  assert.notEqual(signalExecutionIdentity({}, true), signalExecutionIdentity({}, true));
  assert.match(stableClientOrderId(scope, 'ENTRY', 'fixture'), /^NX[a-f0-9]{30}$/);
});
await check('exchange mode market user and account have distinct scopes', () => {
  const variants = [{}, { exchange: 'bybit' }, { mode: 'TEST' }, { marketType: 'spot' }, { executionScope: 'PERSONAL_REAL', userId: 'synthetic-user' }, { executionScope: 'PERSONAL_REAL', exchangeAccountId: 'synthetic-account' }];
  assert.equal(new Set(variants.map(executionScopeKey)).size, variants.length);
});
await check('two admins using one global exchange account share its guard', () => assert.equal(executionScopeKey({ userId: 'admin-A' }), executionScopeKey({ userId: 'admin-B' })));
await check('entry stop TP and exit have distinct stable IDs', () => assert.equal(new Set(['ENTRY', 'STOP', 'TP', 'EXIT'].map(kind => stableClientOrderId(scope, kind, 'fixture'))).size, 4));
await check('Mongo unavailable prevents submission', async () => {
  const store = createMockReservationStore(); store.failCreate = true; let sends = 0;
  await assert.rejects(new DurableOrderCoordinator(store).submit(args({ send: async () => { sends++; } })), /OFFLINE/);
  assert.equal(sends, 0);
});
await check('trade intent failure prevents exchange mutation', async () => {
  let sends = 0; const coordinator = new DurableOrderCoordinator(createMockReservationStore());
  await assert.rejects(coordinator.submit(args({ beforeSend: async () => { throw new Error('TRADE_SAVE_FAILED'); }, send: async () => { sends++; } })), /TRADE_SAVE_FAILED/);
  assert.equal(sends, 0);
});
await check('reservation transition failure prevents submission', async () => {
  const store = createMockReservationStore(); store.failUpdate = true; let sends = 0;
  await assert.rejects(new DurableOrderCoordinator(store).submit(args({ send: async () => { sends++; } })), /WRITE_FAILED/);
  assert.equal(sends, 0);
});
await check('twenty independent coordinators submit a shared intent once', async () => {
  const store = createMockReservationStore(); let sends = 0;
  await Promise.all(Array.from({ length: 20 }, () => new DurableOrderCoordinator(store).submit(args({ send: async () => { sends++; return { success: true, orderId: 'fixture-order' }; } }))));
  assert.equal(sends, 1);
});
await check('timeout after acceptance queries the same client ID', async () => {
  const coordinator = new DurableOrderCoordinator(createMockReservationStore()); let acceptedId, sends = 0;
  const result = await coordinator.submit(args({ send: async id => { sends++; acceptedId = id; throw new Error('TIMEOUT'); },
    lookup: async id => { assert.equal(id, acceptedId); return { id: 'fixture-order', clientOrderId: id, status: 'closed', filled: 1, average: 100 }; } }));
  assert.equal(result.success, true); assert.equal(result.recovered, true); assert.equal(sends, 1);
});
await check('missing order never authorizes retry even after restart', async () => {
  const store = createMockReservationStore(); let sends = 0;
  for (let attempt = 0; attempt < 5; attempt++) {
    const result = await new DurableOrderCoordinator(store).submit(args({ send: async () => { sends++; throw new Error('TIMEOUT'); } }));
    assert.equal(result.error, 'EXECUTION_STATUS_UNKNOWN');
  }
  assert.equal(sends, 1);
});
await check('restart recovers an acknowledged order without resending', async () => {
  const store = createMockReservationStore(); let sends = 0;
  const send = async () => { sends++; return { success: true, orderId: 'fixture-order' }; };
  await new DurableOrderCoordinator(store).submit(args({ send }));
  const recovered = await new DurableOrderCoordinator(store).submit(args({ send, lookup: async id => ({ id: 'fixture-order', clientOrderId: id, status: 'closed', filled: 0.25 }) }));
  assert.equal(sends, 1); assert.equal(recovered.filled, 0.25);
});
await check('receipt persistence failure preserves accepted response and never resends', async () => {
  const store = createMockReservationStore(); store.failAck = true; let sends = 0;
  const send = async () => { sends++; return { success: true, orderId: 'fixture-order' }; };
  const result = await new DurableOrderCoordinator(store).submit(args({ send }));
  assert.equal(result.success, true); assert.equal(result.receiptPersisted, false);
  await new DurableOrderCoordinator(store).submit(args({ send })); assert.equal(sends, 1);
});
await check('changed quantity under the same identity is blocked', async () => {
  const coordinator = new DurableOrderCoordinator(createMockReservationStore()); let sends = 0;
  const send = async () => { sends++; return { success: true, orderId: 'fixture-order' }; };
  await coordinator.submit(args({ send }));
  assert.equal((await coordinator.submit(args({ send, request: { ...request, amount: 2 } }))).error, 'EXECUTION_INTENT_MISMATCH'); assert.equal(sends, 1);
});
for (const amount of [0, -1, Infinity, NaN, '1']) await check(`invalid amount ${String(amount)} rejected before IO`, async () => {
  const store = createMockReservationStore(); await assert.rejects(new DurableOrderCoordinator(store).submit(args({ request: { ...request, amount }, send: async () => assert.fail('send') })), /INVALID_ORDER_INTENT/); assert.equal(store.records.size, 0);
});
await check('malformed side and nonfinite stop rejected', async () => {
  const coordinator = new DurableOrderCoordinator(createMockReservationStore());
  for (const malformed of [{ ...request, side: 'BUY' }, { ...request, price: NaN }]) await assert.rejects(coordinator.submit(args({ request: malformed })), /INVALID_ORDER_INTENT/);
});
await check('zero and partial fills are not converted to requested quantity', async () => {
  for (const filled of [0, 0.3]) {
    const result = await new DurableOrderCoordinator(createMockReservationStore()).submit(args({ send: async () => ({ success: true, orderId: 'fixture-order', filled, raw: { id: 'fixture-order', filled } }) }));
    assert.equal(result.filled, filled);
  }
});
await check('wrong client ID in query cannot recover an order', async () => {
  const result = await new DurableOrderCoordinator(createMockReservationStore()).submit(args({ send: async () => { throw new Error('TIMEOUT'); }, lookup: async () => ({ id: 'other-order', clientOrderId: 'other-id' }) }));
  assert.equal(result.success, false);
});
await check('lookup 429 or authentication failure stays unknown', async () => {
  for (const message of ['429', '401']) {
    const result = await new DurableOrderCoordinator(createMockReservationStore()).submit(args({ send: async () => ({ success: false }), lookup: async () => { throw new Error(message); } }));
    assert.equal(result.ambiguous, true);
  }
});
await check('only one process acquires the account claim', async () => {
  const store = createMockReservationStore(); const locks = await Promise.all(Array.from({ length: 10 }, () => new DurableOrderCoordinator(store).acquire(scope, 'entry-account')));
  assert.equal(locks.filter(Boolean).length, 1);
});
await check('wrong owner cannot release a claim', async () => {
  const coordinator = new DurableOrderCoordinator(createMockReservationStore()); const lock = await coordinator.acquire(scope, 'entry-account');
  assert.equal(await coordinator.release({ ...lock, owner: 'wrong' }), false); assert.equal(await coordinator.acquire(scope, 'entry-account'), null);
  assert.equal(await coordinator.release(lock), true); assert(await coordinator.acquire(scope, 'entry-account'));
});
await check('restart never expires a held claim into another entry', async () => {
  const store = createMockReservationStore(); await new DurableOrderCoordinator(store).acquire(scope, 'entry-account');
  assert.equal(await new DurableOrderCoordinator(store).acquire(scope, 'entry-account'), null);
});
await check('unsettled position lane cannot authorize account release', async () => {
  const coordinator = new DurableOrderCoordinator(createMockReservationStore());
  assert.equal(await coordinator.isLaneAvailable(scope, 'position:synthetic-trade'), true);
  const lock = await coordinator.acquire(scope, 'position:synthetic-trade');
  assert.equal(await coordinator.isLaneAvailable(scope, 'position:synthetic-trade'), false);
  await coordinator.park(lock); assert.equal(await coordinator.isLaneAvailable(scope, 'position:synthetic-trade'), false);
  const recovered = await coordinator.acquire(scope, 'position:synthetic-trade');
  await coordinator.release(recovered); assert.equal(await coordinator.isLaneAvailable(scope, 'position:synthetic-trade'), true);
});
await check('separate account and action lanes do not interfere', async () => {
  const coordinator = new DurableOrderCoordinator(createMockReservationStore());
  assert(await coordinator.acquire(scope, 'entry-account')); assert(await coordinator.acquire(scope, 'position:synthetic-trade'));
  assert(await coordinator.acquire(executionScopeKey({ exchangeAccountId: 'other' }), 'entry-account'));
});
await check('ledger stores no request bodies or arbitrary secrets', async () => {
  const store = createMockReservationStore(); await new DurableOrderCoordinator(store).submit(args({ request: { ...request, token: 'SYNTHETIC_SECRET' }, send: async () => ({ success: true, orderId: 'fixture-order', privateData: 'SYNTHETIC_SECRET' }) }));
  assert(!JSON.stringify([...store.records.values()]).includes('SYNTHETIC_SECRET'));
});
await check('Binance conditional lookup uses the algo namespace', async () => {
  let parameters;
  const order = await lookupOrderByClientId({ id: 'binance', fetchOrder: async (id, symbol, params) => { assert.equal(id, undefined); assert.equal(symbol, request.symbol); parameters = params; return { id: 'algo-order', info: { clientAlgoId: 'fixture-client' } }; } }, request.symbol, 'fixture-client', 'STOP');
  assert.equal(parameters.trigger, true); assert.equal(order.id, 'algo-order');
});
await check('Bybit consults closed history if realtime cache is empty', async () => {
  let history = 0;
  const order = await lookupOrderByClientId({ id: 'bybit', fetchOrders: async (_symbol, _since, limit, params) => { assert.equal(limit, 1); assert.equal(params.orderLinkId, 'fixture-client'); return []; }, fetchClosedOrders: async () => { history++; return [{ id: 'bybit-order', info: { orderLinkId: 'fixture-client' } }]; } }, request.symbol, 'fixture-client');
  assert.equal(history, 1); assert.equal(order.id, 'bybit-order');
});
await check('unsupported exchange does not fabricate reconciliation', async () => assert.rejects(lookupOrderByClientId({ id: 'fictional' }, request.symbol, 'fixture-client'), /UNSUPPORTED/));
await check('malformed provider array remains unknown', async () => assert.rejects(lookupOrderByClientId({ id: 'bybit', fetchOrders: async () => null }, request.symbol, 'fixture-client'), /INVALID_ORDER_LOOKUP/));

fs.mkdirSync(output, { recursive: true });
const hash = file => createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({ generatedAt: new Date().toISOString(), nodeVersion: process.version,
  sourceHash: hash('backend/src/services/execution/durableOrderCoordinator.js'), harnessHash: hash('backend/src/tests/nexusOrderIdempotency.isolated.mjs'), results }, null, 2));
fs.writeFileSync(path.join(output, 'results.csv'), 'name,status\n' + results.map(row => `"${row.name.replaceAll('"', '""')}",${row.status}`).join('\n') + '\n');
for (const row of results) console.log(`${row.status} ${row.name}${row.error ? '\n' + row.error : ''}`);
const failed = results.filter(row => row.status === 'FAIL').length;
console.log(`TOTAL=${results.length} PASS=${results.length - failed} FAIL=${failed}`); process.exitCode = failed ? 1 : 0;
