import test from 'node:test';
import assert from 'node:assert/strict';
import { createTelegramSubscriberService } from '../services/telegramSubscriberService.js';

function createSettingsModel() {
  const records = new Map();
  return {
    records,
    findOne({ key }) { return records.get(key) || null; },
    find({ key }) {
      const matcher = new RegExp(key.$regex);
      return [...records.values()].filter(record => matcher.test(record.key));
    },
    async findOneAndUpdate({ key }, update, options = {}) {
      const existing = records.get(key);
      if (!existing && options.upsert === false) return null;
      const record = existing || { key };
      if (update.$set) Object.assign(record, update.$set);
      records.set(key, record);
      return record;
    }
  };
}

test('subscriber records are persistent, idempotent per chat, and independently deactivated', async () => {
  const model = createSettingsModel();
  const service = createTelegramSubscriberService({ SettingsModel: model });
  const first = await service.activate('123456789');
  const repeated = await service.activate('123456789');
  const second = await service.activate('987654321');

  assert.equal(first.changed, true);
  assert.equal(repeated.changed, false);
  assert.equal(repeated.subscriberId, first.subscriberId);
  assert.notEqual(second.subscriberId, first.subscriberId);
  assert.equal(model.records.size, 2);
  assert.equal((await service.deliveryState()).targets.length, 2);

  await service.deactivate('123456789', { reason: 'USER_STOPPED' });
  const state = await service.deliveryState();
  assert.deepEqual(state.targets.map(target => target.chatId), ['987654321']);
  assert.deepEqual([...state.optedOutChatIds], ['123456789']);

  await service.deactivate('987654321', { reason: 'BOT_BLOCKED' });
  assert.equal((await service.deliveryState()).targets.length, 0);
  const reactivated = await service.activate('987654321');
  assert.equal(reactivated.active, true);
  assert.equal(reactivated.subscriberId, second.subscriberId);
});

test('subscriber service rejects group IDs and malformed private chat IDs', async () => {
  const service = createTelegramSubscriberService({ SettingsModel: createSettingsModel() });
  await assert.rejects(service.activate('-1001234567890'), /TELEGRAM_PRIVATE_CHAT_ID_INVALID/);
  await assert.rejects(service.activate('abc123'), /TELEGRAM_PRIVATE_CHAT_ID_INVALID/);
});
