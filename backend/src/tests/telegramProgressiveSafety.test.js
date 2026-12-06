import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { telegramService } from '../services/telegramService.js';
import { createTelegramDestinationService } from '../services/telegramDestinationService.js';

const target = id => ({ id: `test-${id}`, chatId: String(id), enabled: true, categories: ['radar_reevaluations'] });
const response = (status, body) => ({ status, ok: status >= 200 && status < 300,
  headers: { get: () => null }, text: async () => JSON.stringify(body) });
async function withMockFetch(mock, run) {
  const previousFetch = globalThis.fetch, previousToken = process.env.TELEGRAM_BOT_TOKEN;
  globalThis.fetch = mock; process.env.TELEGRAM_BOT_TOKEN = 'test-token';
  try { return await run(); } finally { globalThis.fetch = previousFetch;
    if (previousToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN; else process.env.TELEGRAM_BOT_TOKEN = previousToken; }
}

test('ambiguous network failure is not retried and does not block another destination', async () => {
  const calls = [];
  await withMockFetch(async (_url, options) => {
    const id = JSON.parse(options.body).chat_id; calls.push(id);
    if (id === '234567891') throw new Error('connection lost');
    return response(200, { ok: true, result: { message_id: 42 } });
  }, async () => {
    const result = await telegramService.sendMessageWithReceipt('Teste', 'HTML', { category: 'radar_reevaluations',
      avoidAmbiguousRetry: true, destinations: [target(234567891), target(234567892)] });
    assert.equal(result.partial, true); assert.equal(result.uncertain, true); assert.equal(calls.length, 2);
    assert.equal(result.destinations[0].reason, 'TELEGRAM_DELIVERY_UNCERTAIN');
    assert.equal(result.destinations[0].uncertain, true); assert.equal(result.destinations[1].delivered, true);
  });
});

test('server error and malformed success are uncertain and never retried in conservative mode', async () => {
  for (const [id, reply] of [[234567893, response(503, { ok: false })], [234567894, response(200, {})],
    [234567899, response(200, { ok: true, result: {} })]]) {
    let calls = 0;
    await withMockFetch(async () => { calls++; return reply; }, async () => {
      const result = await telegramService.sendMessageWithReceipt('Teste', 'HTML', { category: 'radar_reevaluations',
        avoidAmbiguousRetry: true, destinations: [target(id)] });
      assert.equal(calls, 1); assert.equal(result.uncertain, true); assert.equal(result.destinations[0].attempts, 1);
    });
  }
});

test('explicit 429 can retry and definitive 403 remains a failure', async () => {
  let calls = 0;
  await withMockFetch(async () => ++calls === 1 ? response(429, { ok: false, parameters: { retry_after: 0 } })
    : response(200, { ok: true, result: { message_id: 43 } }), async () => {
    const result = await telegramService.sendMessageWithReceipt('Teste', 'HTML', { category: 'radar_reevaluations',
      avoidAmbiguousRetry: true, destinations: [target(234567895)] });
    assert.equal(calls, 2); assert.equal(result.delivered, true); assert.equal(result.uncertain, false);
  });
  await withMockFetch(async () => response(403, { ok: false }), async () => {
    const result = await telegramService.sendMessageWithReceipt('Teste', 'HTML', { category: 'radar_reevaluations',
      avoidAmbiguousRetry: true, destinations: [target(234567896)] });
    assert.equal(result.delivered, false); assert.equal(result.uncertain, false); assert.equal(result.destinations[0].reason, 'TELEGRAM_HTTP_403');
  });
});

test('uncertain destination history is retained and not considered confirmed', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'andros-progressive-telegram-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const service = createTelegramDestinationService({ SettingsModel: {}, historyPath: path.join(directory, 'history.jsonl') });
  assert.equal(service.appendHistory({ destinationId: 'test', deliveryKey: 'event', category: 'radar_reevaluations',
    status: 'UNCERTAIN', reason: 'TELEGRAM_DELIVERY_UNCERTAIN' }), true);
  assert.equal(service.history()[0].status, 'UNCERTAIN'); assert.equal(service.wasDelivered('test', 'event'), false);
});

test('existing callers retain their retry behavior when the conservative option is absent', async () => {
  let calls = 0;
  await withMockFetch(async () => {
    if (++calls === 1) throw new Error('temporary network failure');
    return response(200, { ok: true, result: { message_id: 44 } });
  }, async () => {
    const result = await telegramService.sendMessageWithReceipt('Teste', 'HTML', { category: 'radar_reevaluations',
      destinations: [target(234567897)] });
    assert.equal(calls, 2); assert.equal(result.delivered, true); assert.equal(result.uncertain, undefined);
  });
});

test('a malformed explicit response does not leak server data into the receipt', async () => {
  await withMockFetch(async () => response(400, { description: 'secret-like external text' }), async () => {
    const result = await telegramService.sendMessageWithReceipt('Teste', 'HTML', { category: 'radar_reevaluations',
      avoidAmbiguousRetry: true, destinations: [target(234567898)] });
    assert.equal(result.uncertain, false); assert.equal(result.destinations[0].reason, 'TELEGRAM_HTTP_400');
    assert.equal(JSON.stringify(result).includes('secret-like'), false);
  });
});
