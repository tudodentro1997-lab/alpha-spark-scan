import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { disposableMongo } from './securityPrelaunch20261025/mongo.mjs';
import { createRadarProgressiveOutbox } from '../services/radarProgressiveOutbox.js';
import { createProgressiveRadarSender } from '../services/telegramService.js';

let db, sequence = 0;
before(async () => { db = await disposableMongo(); });
after(async () => { if (db) await db.close(); });
function lab() {
  const connection = db.connection.useDb(`andros-progressive-outbox-test-${process.pid}-${++sequence}`);
  return { connection, outbox: createRadarProgressiveOutbox(connection, { enabled: true }) };
}
const base = { eventId: 'signal:30:tracking', destinationId: 'test-destination-1', message: 'Reavaliacao', now: 1000 };

test('disabled or unavailable database fails closed', () => {
  assert.throws(() => createRadarProgressiveOutbox(null), /DISABLED/);
  assert.throws(() => createRadarProgressiveOutbox(null, { enabled: true }), /DATABASE_UNAVAILABLE/);
});

test('concurrent duplicate events insert once and differing message is rejected', async () => {
  const { outbox } = lab(); await outbox.ensureIndexes();
  const results = await Promise.all(Array.from({ length: 4 }, () => outbox.queue(base)));
  assert.equal(results.filter(result => result.inserted).length, 1);
  await assert.rejects(outbox.queue({ ...base, message: 'changed' }), /IMMUTABLE_CONFLICT/);
  assert.equal((await outbox.list()).length, 1);
});

test('partial delivery keeps a confirmed destination separate from an uncertain one', async () => {
  const { outbox } = lab();
  await outbox.queue(base); await outbox.queue({ ...base, destinationId: 'test-destination-2' });
  const calls = [];
  const result = await outbox.dispatch({ now: 2000, sender: async item => {
    calls.push(item); if (item.destinationId.endsWith('-1')) throw new Error('transport lost');
    return { delivered: true, messageId: 12 };
  } });
  assert.deepEqual(new Set(result.map(item => item.status)), new Set(['UNCERTAIN', 'CONFIRMED']));
  assert.ok(calls.every(item => item.avoidAmbiguousRetry === true));
  assert.equal((await outbox.dispatch({ now: 3000, sender: async () => { throw new Error('unexpected resend'); } })).length, 0);
  assert.equal((await outbox.queue(base)).state, 'UNCERTAIN');
});

test('interrupted send recovers as uncertain after reconstruction, without retry', async () => {
  const { connection, outbox } = lab(); await outbox.queue(base);
  const collection = connection.db.collection('radar_progressive_notification_outbox_v1');
  await collection.updateOne({ eventId: base.eventId }, { $set: { state: 'SENDING', token: 'old', startedAt: 1000 } });
  const rebuilt = createRadarProgressiveOutbox(connection, { enabled: true });
  assert.equal(await rebuilt.recoverInterrupted({ now: 5000, olderThanMs: 1000 }), 1);
  assert.equal((await rebuilt.list())[0].state, 'UNCERTAIN');
  assert.equal((await rebuilt.dispatch({ now: 5001, sender: async () => { throw new Error('unexpected'); } })).length, 0);
});

test('concurrent workers claim each destination at most once', async () => {
  const { connection, outbox } = lab();
  for (const id of ['target-a', 'target-b', 'target-c']) await outbox.queue({ ...base, destinationId: id });
  const second = createRadarProgressiveOutbox(connection, { enabled: true }), sent = [];
  const sender = async item => { sent.push(item.destinationId); await new Promise(resolve => setTimeout(resolve, 5)); return { delivered: true, messageId: 17 }; };
  const results = await Promise.all([outbox.dispatch({ now: 2000, sender }), second.dispatch({ now: 2000, sender })]);
  assert.equal(sent.length, 3); assert.equal(new Set(sent).size, 3);
  assert.equal(results.flat().filter(item => item.status === 'CONFIRMED').length, 3);
});

test('timeout and unconfirmed receipt remain uncertain; definitive failure is separate', async () => {
  const { outbox } = lab();
  for (const id of ['timeout', 'unconfirmed', 'failed']) await outbox.queue({ ...base, destinationId: id });
  const result = await outbox.dispatch({ now: 2000, timeoutMs: 10, sender: async item => {
    if (item.destinationId === 'timeout') return new Promise(() => {});
    if (item.destinationId === 'unconfirmed') return { delivered: true };
    return { delivered: false, definitive: true };
  } });
  assert.equal(result.find(item => item.destinationId === 'timeout').status, 'UNCERTAIN');
  assert.equal(result.find(item => item.destinationId === 'unconfirmed').status, 'UNCERTAIN');
  assert.equal(result.find(item => item.destinationId === 'failed').status, 'FAILED');
});

test('corrupted stored message is never sent and does not block another event', async () => {
  const { connection, outbox } = lab();
  await outbox.queue(base); await outbox.queue({ ...base, destinationId: 'test-destination-2' });
  await connection.db.collection('radar_progressive_notification_outbox_v1').updateOne({ destinationId: base.destinationId }, { $set: { message: 'corrupt' } });
  let calls = 0;
  const result = await outbox.dispatch({ now: 2000, sender: async () => { calls++; return { delivered: true, messageId: 12 }; } });
  assert.equal(calls, 1); assert.ok(result.some(item => item.status === 'FAILED'));
  assert.ok(result.some(item => item.status === 'CONFIRMED'));
});

test('tampering with destination identity cannot redirect a queued message', async () => {
  const { connection, outbox } = lab(); await outbox.queue(base);
  await connection.db.collection('radar_progressive_notification_outbox_v1').updateOne({ destinationId: base.destinationId },
    { $set: { destinationId: 'different-destination' } });
  let calls = 0;
  const result = await outbox.dispatch({ now: 2000, sender: async () => { calls++; return { delivered: true, messageId: 12 }; } });
  assert.equal(calls, 0); assert.equal(result[0].status, 'FAILED');
  await assert.rejects(outbox.queue(base), /IMMUTABLE_CONFLICT/);
});

test('invalid identifiers, oversized messages, limits and recovery arguments fail closed', async () => {
  const { outbox } = lab();
  for (const value of ['', '../admin', '$where']) await assert.rejects(outbox.queue({ ...base, destinationId: value }), /INVALID_INPUT/);
  await assert.rejects(outbox.queue({ ...base, message: 'x'.repeat(4001) }), /INVALID_INPUT/);
  await assert.rejects(outbox.dispatch({ now: 2000, limit: 21, sender: async () => ({}) }), /INVALID_DISPATCH/);
  await assert.rejects(outbox.recoverInterrupted({ now: 2000, olderThanMs: 0 }), /INVALID_RECOVERY/);
  await assert.rejects(outbox.list({ limit: 501 }), /INVALID_LIMIT/);
});

test('outbox connects to the existing Telegram sender with partial simulated delivery', async () => {
  const { connection, outbox } = lab();
  await outbox.queue(base); await outbox.queue({ ...base, destinationId: 'test-destination-2' });
  const targets = ['1', '2'].map(id => ({ id: `test-destination-${id}`, chatId: `23456789${id}`,
    enabled: true, categories: ['radar_reevaluations'] }));
  const sender = createProgressiveRadarSender({ listTargets: async () => targets });
  const oldFetch = globalThis.fetch, oldToken = process.env.TELEGRAM_BOT_TOKEN, calls = [];
  process.env.TELEGRAM_BOT_TOKEN = 'test-token';
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body); calls.push(body);
    if (body.chat_id === '234567891') throw new Error('network lost');
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ ok: true, result: { message_id: 99 } }) };
  };
  try {
    const result = await outbox.dispatch({ now: 2000, sender });
    assert.equal(calls.length, 2); assert.equal(calls[0].text, calls[1].text);
    assert.deepEqual(new Set(result.map(item => item.status)), new Set(['CONFIRMED', 'UNCERTAIN']));
    const rebuilt = createRadarProgressiveOutbox(connection, { enabled: true });
    assert.equal((await rebuilt.dispatch({ now: 3000, sender })).length, 0);
  } finally { globalThis.fetch = oldFetch; if (oldToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN; else process.env.TELEGRAM_BOT_TOKEN = oldToken; }
});

test('disabled and ambiguous destinations are never sent', async () => {
  const item = { destinationId: 'target-1', message: 'Teste', idempotencyKey: 'a'.repeat(64), avoidAmbiguousRetry: true };
  let sends = 0;
  const disabled = createProgressiveRadarSender({ listTargets: async () => [{ id: 'target-1', enabled: false, categories: ['radar_reevaluations'] }],
    send: async () => { sends++; } });
  assert.equal((await disabled(item)).reason, 'DESTINATION_NOT_ELIGIBLE');
  const ambiguous = createProgressiveRadarSender({ listTargets: async () => Array.from({ length: 2 }, () => ({ id: 'target-1', enabled: true,
    categories: ['radar_reevaluations'] })), send: async () => { sends++; } });
  assert.equal((await ambiguous(item)).reason, 'DESTINATION_ID_AMBIGUOUS'); assert.equal(sends, 0);
  await assert.rejects(ambiguous({ ...item, avoidAmbiguousRetry: false }), /INVALID_INPUT/);
});

test('unconfigured Telegram is a definitive non-delivery and is reported without secrets', async () => {
  const item = { destinationId: 'target-1', message: 'Teste', idempotencyKey: 'a'.repeat(64), avoidAmbiguousRetry: true };
  const sender = createProgressiveRadarSender({ listTargets: async () => [{ id: 'target-1', enabled: true, categories: ['radar_reevaluations'] }],
    send: async () => ({ delivered: false, reason: 'TELEGRAM_NOT_CONFIGURED' }) });
  assert.deepEqual(await sender(item), { delivered: false, definitive: true, reason: 'TELEGRAM_NOT_CONFIGURED' });
});
