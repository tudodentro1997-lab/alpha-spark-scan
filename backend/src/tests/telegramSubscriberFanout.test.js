import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTelegramBotCommandService } from '../services/telegramBotCommandService.js';
import { createTelegramSubscriberService } from '../services/telegramSubscriberService.js';
import { telegramService, mergeTelegramRadarTargets } from '../services/telegramService.js';
import { telegramSubscriberService } from '../services/telegramSubscriberService.js';
import { telegramDestinationService } from '../services/telegramDestinationService.js';
import { notifyRadarObservation } from '../services/signalTelegramAlertService.js';
import logger from '../utils/logger.js';

function createSettingsModel() {
  const records = new Map();
  return {
    records,
    findOne({ key }) { return records.get(key) || null; },
    find({ key }) {
      const matcher = new RegExp(key.$regex);
      return [...records.values()].filter(record => matcher.test(record.key));
    },
    async findOneAndUpdate({ key }, update) {
      const record = records.get(key) || { key };
      if (update.$set) Object.assign(record, update.$set);
      records.set(key, record);
      return record;
    }
  };
}

async function withTelegramEnvironment(fn) {
  const previousToken = process.env.TELEGRAM_BOT_TOKEN;
  const previousInterval = process.env.NEXUS_TELEGRAM_DESTINATION_MIN_INTERVAL_MS;
  process.env.TELEGRAM_BOT_TOKEN = 'test-bot-token';
  process.env.NEXUS_TELEGRAM_DESTINATION_MIN_INTERVAL_MS = '250';
  try {
    return await fn();
  } finally {
    if (previousToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = previousToken;
    if (previousInterval === undefined) delete process.env.NEXUS_TELEGRAM_DESTINATION_MIN_INTERVAL_MS;
    else process.env.NEXUS_TELEGRAM_DESTINATION_MIN_INTERVAL_MS = previousInterval;
  }
}

test('two distinct /start accounts receive the same formatted Radar alert only once', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'andros-telegram-subscribers-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const model = createSettingsModel();
  const subscribers = createTelegramSubscriberService({ SettingsModel: model });
  const commandService = createTelegramBotCommandService({
    SettingsModel: model,
    subscribers,
    env: { TELEGRAM_BOT_TOKEN: 'test-bot-token', TELEGRAM_ADMIN_IDS: '' },
    telegram: { sendDirectMessage: async () => ({ delivered: true }) }
  });
  const firstId = String(Date.now()) + '01';
  const secondId = String(Date.now()) + '02';
  for (const [updateId, chatId] of [[1, firstId], [2, firstId], [3, secondId]]) {
    const result = await commandService.handleUpdate({
      update_id: updateId,
      message: { text: '/start', from: { id: Number(chatId) }, chat: { id: Number(chatId), type: 'private' } }
    });
    assert.equal(result.advance, true);
  }
  assert.equal((await subscribers.list()).length, 2);
  const destinations = (await subscribers.deliveryState()).targets;
  assert.deepEqual(destinations.map(target => target.chatId).sort(), [firstId, secondId].sort());

  const previousFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    calls.push(body);
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      text: async () => `{"ok":true,"result":{"message_id":${calls.length}}}`
    };
  };
  try {
    await withTelegramEnvironment(async () => {
      const signal = {
        deliveryIdentity: `two-account-${Date.now()}`,
        symbol: 'BTC/USDT',
        marketType: 'futures',
        exchangeSource: 'binance',
        timeframe: '15m',
        price: 65000,
        radarObservation: { direction: 'LONG', reasons: ['higher_lows'] }
      };
      const sendWithReceipt = (text, parseMode, options) =>
        telegramService.sendMessageWithReceipt(text, parseMode, { ...options, destinations });
      const options = {
        filePath: path.join(directory, 'signal-deliveries.jsonl'),
        env: { NEXUS_TELEGRAM_SIGNAL_ALERTS_ENABLED: 'true', NEXUS_TELEGRAM_RADAR_WATCH_ALERTS_ENABLED: 'true' },
        refreshTicker: async () => null,
        sendWithReceipt
      };
      const first = await notifyRadarObservation(signal, options);
      const duplicate = await notifyRadarObservation(signal, options);

      assert.equal(first.sent, true);
      assert.equal(duplicate.duplicate, true);
      assert.equal(calls.length, 2);
      assert.deepEqual(calls.map(call => String(call.chat_id)).sort(), [firstId, secondId].sort());
      assert.equal(calls[0].text, calls[1].text);
      assert.match(calls[0].text, /ANDROS — ATIVO EM OBSERVAÇÃO/);
      assert.equal(calls.every(call => call.parse_mode === 'HTML'), true);
    });
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('the configured personal chat and its subscription merge into one Radar target', () => {
  const [target] = mergeTelegramRadarTargets(
    [{ id: 'legacy-personal', chatId: '123456789', enabled: true, categories: ['radar_signals'] }],
    [{ id: 'telegram-subscriber:stable', subscriberId: 'stable', chatId: '123456789', enabled: true, categories: ['radar_signals', 'radar_reevaluations'], telegramSubscriber: true }]
  );
  assert.equal(target.id, 'legacy-personal');
  assert.equal(target.telegramSubscriber, true);
  assert.equal(target.chatId, '123456789');
});

test('active subscriptions keep Telegram available when no manual destination exists', async () => {
  const previousToken = process.env.TELEGRAM_BOT_TOKEN;
  const previousChatId = process.env.TELEGRAM_CHAT_ID;
  const originalDeliveryState = telegramSubscriberService.deliveryState;
  const originalList = telegramDestinationService.list;
  const originalWarn = logger.warn;
  process.env.TELEGRAM_BOT_TOKEN = 'test-bot-token';
  delete process.env.TELEGRAM_CHAT_ID;
  telegramDestinationService.list = async () => [];
  telegramSubscriberService.deliveryState = async () => ({ targets: [{ chatId: '123456789' }], optedOutChatIds: new Set() });
  try {
    assert.equal(await telegramService.initialize(), true);
    assert.equal(telegramService.isEnabled(), true);
    telegramSubscriberService.deliveryState = async () => ({ targets: [], optedOutChatIds: new Set() });
    assert.equal(await telegramService.initialize(), false);
    assert.equal(telegramService.isEnabled(), false);
    telegramSubscriberService.deliveryState = async () => { throw new Error('storage unavailable'); };
    telegramDestinationService.list = async () => [{ enabled: true }];
    logger.warn = () => {};
    assert.equal(await telegramService.initialize(), true);
  } finally {
    telegramSubscriberService.deliveryState = originalDeliveryState;
    telegramDestinationService.list = originalList;
    logger.warn = originalWarn;
    if (previousToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = previousToken;
    if (previousChatId === undefined) delete process.env.TELEGRAM_CHAT_ID;
    else process.env.TELEGRAM_CHAT_ID = previousChatId;
  }
});

test('group messages are spaced beyond Telegram group rate limits', async () => {
  const previousFetch = globalThis.fetch;
  const times = [];
  globalThis.fetch = async () => {
    times.push(Date.now());
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => '{"ok":true}' };
  };
  try {
    await withTelegramEnvironment(async () => {
      const chatId = `-100${Date.now()}`;
      const results = await Promise.all([
        telegramService.sendDirectMessage(chatId, 'one'),
        telegramService.sendDirectMessage(chatId, 'two')
      ]);
      assert.equal(results.every(result => result.delivered), true);
      assert.equal(times.length, 2);
      assert.ok(times[1] - times[0] >= 3000);
    });
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('a 403 deactivates only the blocked subscriber and leaves the others deliverable', async () => {
  const previousFetch = globalThis.fetch;
  const originalDeactivate = telegramSubscriberService.deactivate;
  const blocked = [];
  const calls = [];
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    calls.push(String(body.chat_id));
    if (String(body.chat_id) === '234567891') {
      return { ok: false, status: 403, headers: { get: () => null }, text: async () => '{"ok":false}' };
    }
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => '{"ok":true}' };
  };
  telegramSubscriberService.deactivate = async (chatId, options) => {
    blocked.push({ chatId: String(chatId), reason: options.reason });
    return { active: false, changed: true };
  };
  try {
    await withTelegramEnvironment(async () => {
      const receipt = await telegramService.sendMessageWithReceipt('<b>Radar</b>', 'HTML', {
        category: 'radar_signals',
        destinations: ['234567891', '345678912'].map((chatId, index) => ({
          id: `blocked-test-${Date.now()}-${index}`,
          chatId,
          enabled: true,
          categories: ['radar_signals'],
          telegramSubscriber: true
        }))
      });
      assert.equal(receipt.partial, true);
      assert.deepEqual(blocked, [{ chatId: '234567891', reason: 'BOT_BLOCKED' }]);
      assert.equal(calls.length, 2);
    });
  } finally {
    globalThis.fetch = previousFetch;
    telegramSubscriberService.deactivate = originalDeactivate;
  }
});
