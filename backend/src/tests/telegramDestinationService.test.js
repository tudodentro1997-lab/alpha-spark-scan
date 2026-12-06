import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTelegramDestinationService } from '../services/telegramDestinationService.js';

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
      const existing = records.get(key);
      const record = existing || { key };
      if (!existing && update.$setOnInsert) Object.assign(record, update.$setOnInsert);
      if (update.$set) Object.assign(record, update.$set);
      records.set(key, record);
      return record;
    },
    async deleteOne({ key }) {
      const deletedCount = records.delete(key) ? 1 : 0;
      return { deletedCount };
    }
  };
}

test('destinations preserve the legacy chat while supporting validated CRUD and category filters', async () => {
  const previousChatId = process.env.TELEGRAM_CHAT_ID;
  process.env.TELEGRAM_CHAT_ID = '-1001234567890';
  const model = createSettingsModel();
  const service = createTelegramDestinationService({ SettingsModel: model });
  try {
    const added = await service.create({
      name: 'Grupo Radar Spot',
      chatId: '-1002345678901',
      categories: ['radar_signals', 'radar_reevaluations']
    });
    assert.equal(added.enabled, true);
    assert.deepEqual(added.categories, ['radar_signals', 'radar_reevaluations']);

    const all = await service.list({ force: true });
    assert.deepEqual(all.map(item => item.id).sort(), ['legacy', added.id].sort());
    assert.equal(service.isManagedMode(), true);
    assert.equal(all.find(item => item.id === 'legacy').chatId, '-1001234567890');
    assert.deepEqual((await service.deliveryTargets()).map(item => item.id).sort(), ['legacy', added.id].sort());
    await new Promise(resolve => setTimeout(resolve, 1050));
    assert.equal(service.hasEnabledTargets(), true);

    await assert.rejects(
      service.create({ name: 'Duplicado', chatId: '-1002345678901', categories: [] }),
      /CHAT_ID_ALREADY_REGISTERED/
    );
    await assert.rejects(
      service.create({ name: 'Inválido', chatId: 'not-a-chat', categories: [] }),
      /CHAT_ID_INVALID/
    );
    await assert.rejects(
      service.create({ name: 'Flag inválida', chatId: '-1002345678999', categories: [], enabled: 'false' }),
      /DESTINATION_ENABLED_INVALID/
    );

    const updated = await service.update(added.id, { enabled: false, categories: ['system'] });
    assert.equal(updated.enabled, false);
    assert.deepEqual(updated.categories, ['system']);
    assert.deepEqual(await service.deliveryTargets(), [await service.list().then(items => items.find(item => item.id === 'legacy'))]);

    assert.equal(await service.remove(added.id), true);
    assert.equal((await service.list({ force: true })).some(item => item.id === added.id), false);
  } finally {
    if (previousChatId === undefined) delete process.env.TELEGRAM_CHAT_ID;
    else process.env.TELEGRAM_CHAT_ID = previousChatId;
  }
});

test('delivery history is bounded to safe metadata and successful keys suppress duplicates', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'andros-telegram-history-'));
  const historyPath = path.join(directory, 'deliveries.jsonl');
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const service = createTelegramDestinationService({ SettingsModel: createSettingsModel(), historyPath });
  service.appendHistory({
    destinationId: 'group-1', destinationName: 'Radar Spot', deliveryKey: 'signal-123',
    category: 'radar_signals', phase: 'RADAR_WATCH', status: 'SENT', messageId: 45, messageSentAt: 1760000000000, attempts: 1,
    text: 'must not be retained'
  });

  assert.equal(service.wasDelivered('group-1', 'signal-123'), true);
  assert.equal(service.wasDelivered('group-2', 'signal-123'), false);
  const [event] = service.history({ destinationId: 'group-1' });
  assert.equal(event.messageId, 45);
  assert.equal(event.messageSentAt, 1760000000000);
  assert.equal(Object.hasOwn(event, 'text'), false);
  service.appendHistory({ destinationId: 'group-2', messageSentAt: '1760000000000', status: 'SENT' });
  assert.equal(Object.hasOwn(service.history({ destinationId: 'group-2' })[0], 'messageSentAt'), false);
});
