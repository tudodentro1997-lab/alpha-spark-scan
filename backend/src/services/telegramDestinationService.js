import fs from 'fs';
import path from 'path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'url';
import { Settings } from '../models/Settings.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const DELIVERY_HISTORY_PATH = path.join(DATA_DIR, 'telegram_delivery_history.jsonl');
const DESTINATION_PREFIX = 'telegram_destination:';
const MANAGED_KEY = 'telegram_destinations_managed_v1';
const MAX_DESTINATIONS = 25;
const MAX_HISTORY_RECORDS = 10_000;
const CATEGORIES = ['radar_signals', 'radar_reevaluations', 'trade_updates', 'system'];

let destinationCache = null;
const deliveredKeyCache = new Map();

function recordKey(id) {
  return `${DESTINATION_PREFIX}${id}`;
}

function plainRecord(setting) {
  const value = setting?.value;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return {
    id: String(value.id || setting.key.slice(DESTINATION_PREFIX.length)),
    name: String(value.name || 'Destino Telegram'),
    chatId: String(value.chatId || ''),
    enabled: value.enabled === true,
    categories: Array.isArray(value.categories) ? value.categories.filter(category => CATEGORIES.includes(category)) : [],
    createdAt: value.createdAt || setting.updatedAt || null,
    updatedAt: value.updatedAt || setting.updatedAt || null,
    legacy: value.legacy === true
  };
}

function validateChatId(value) {
  const chatId = String(value ?? '').trim();
  if (/^-?\d{5,20}$/.test(chatId)) return chatId;
  if (/^@[A-Za-z0-9_]{5,32}$/.test(chatId)) return chatId;
  throw new Error('CHAT_ID_INVALID');
}

function normalizeCategories(value) {
  if (!Array.isArray(value) || value.some(category => !CATEGORIES.includes(category))) {
    throw new Error('ALERT_CATEGORIES_INVALID');
  }
  return [...new Set(value)];
}

async function findOne(Model, filter) {
  let query = Model.findOne(filter);
  if (query && typeof query.lean === 'function') query = query.lean();
  return query;
}

async function findMany(Model, filter) {
  let query = Model.find(filter);
  if (query && typeof query.lean === 'function') query = query.lean();
  return query;
}

function legacyDestination(env = process.env) {
  const chatId = String(env.TELEGRAM_CHAT_ID || '').trim();
  if (!chatId) return null;
  try {
    return {
      id: 'legacy-env',
      name: 'Destino principal (configuração antiga)',
      chatId: validateChatId(chatId),
      enabled: true,
      categories: [...CATEGORIES],
      createdAt: null,
      updatedAt: null,
      legacy: true
    };
  } catch {
    return null;
  }
}

function readHistoryFile(filePath = DELIVERY_HISTORY_PATH) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).filter(Boolean).slice(-MAX_HISTORY_RECORDS);
    return lines.flatMap(line => {
      try {
        const value = JSON.parse(line);
        return value && typeof value === 'object' ? [value] : [];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

function successfulKey(destinationId, deliveryKey) {
  return `${destinationId}\u0000${deliveryKey}`;
}

function loadDeliveredKeys(filePath = DELIVERY_HISTORY_PATH) {
  if (deliveredKeyCache.has(filePath)) return deliveredKeyCache.get(filePath);
  const keys = new Set(readHistoryFile(filePath)
    .filter(event => event.status === 'SENT' && event.deliveryKey)
    .map(event => successfulKey(event.destinationId, event.deliveryKey)));
  deliveredKeyCache.set(filePath, keys);
  return keys;
}

export function createTelegramDestinationService({ SettingsModel = Settings, historyPath = DELIVERY_HISTORY_PATH } = {}) {
  let cached = null;
  let expiresAt = 0;
  let managedMode = null;

  async function getManagedState() {
    return findOne(SettingsModel, { key: MANAGED_KEY });
  }

  async function getStoredDestinations() {
    const rows = await findMany(SettingsModel, { key: { $regex: `^${DESTINATION_PREFIX}` } });
    return (Array.isArray(rows) ? rows : []).map(plainRecord).filter(Boolean);
  }

  async function list({ force = false } = {}) {
    if (!force && cached && Date.now() < expiresAt) return cached.map(item => ({ ...item, categories: [...item.categories] }));
    try {
      const [managed, stored] = await Promise.all([getManagedState(), getStoredDestinations()]);
      const isManaged = managed?.value === true;
      managedMode = isManaged;
      const destinations = stored.length || isManaged ? stored : [legacyDestination()].filter(Boolean);
      cached = destinations;
      expiresAt = Date.now() + 1000;
      destinationCache = destinations;
      return destinations.map(item => ({ ...item, categories: [...item.categories] }));
    } catch (error) {
      if (cached) return cached.map(item => ({ ...item, categories: [...item.categories] }));
      const fallback = [legacyDestination()].filter(Boolean);
      destinationCache = fallback;
      return fallback;
    }
  }

  async function deliveryTargets({ force = false } = {}) {
    return (await list({ force })).filter(destination => destination.enabled);
  }

  function hasEnabledTargets() {
    const source = cached || destinationCache;
    return Boolean(source?.some(destination => destination.enabled));
  }

  function isManagedMode() {
    return managedMode === true;
  }

  async function activateManagedMode() {
    const managed = await getManagedState();
    if (managed?.value === true) {
      managedMode = true;
      return;
    }
    if (!managed) {
      const legacy = legacyDestination();
      if (legacy) {
        const now = new Date();
        const value = { ...legacy, id: 'legacy', createdAt: now, updatedAt: now };
        try {
          await SettingsModel.findOneAndUpdate(
            { key: recordKey('legacy') },
            { $setOnInsert: { value, updatedAt: now } },
            { upsert: true, new: true }
          );
        } catch (error) {
          if (error?.code !== 11000) throw error;
        }
      }
    }
    await SettingsModel.findOneAndUpdate(
      { key: MANAGED_KEY },
      { $set: { value: true, updatedAt: new Date() } },
      { upsert: true, new: true }
    );
    managedMode = true;
    cached = null;
    expiresAt = 0;
  }

  async function saveRecord(record) {
    const now = new Date();
    const value = { ...record, updatedAt: now };
    await SettingsModel.findOneAndUpdate(
      { key: recordKey(value.id) },
      { $set: { value, updatedAt: now } },
      { upsert: true, new: true }
    );
    cached = null;
    expiresAt = 0;
    destinationCache = null;
    return value;
  }

  async function assertUniqueChatId(chatId, exceptId = null) {
    const destinations = await getStoredDestinations();
    const duplicate = destinations.find(item => item.id !== exceptId && item.chatId.toLowerCase() === chatId.toLowerCase());
    if (duplicate) throw new Error('CHAT_ID_ALREADY_REGISTERED');
  }

  async function create(input = {}) {
    const current = await getStoredDestinations();
    if (current.length >= MAX_DESTINATIONS) throw new Error('DESTINATION_LIMIT_REACHED');
    if (Object.hasOwn(input, 'enabled') && typeof input.enabled !== 'boolean') throw new Error('DESTINATION_ENABLED_INVALID');
    const chatId = validateChatId(input.chatId);
    const categories = normalizeCategories(input.categories);
    const name = String(input.name || '').trim();
    if (!name || name.length > 60) throw new Error('DESTINATION_NAME_INVALID');
    await assertUniqueChatId(chatId);
    await activateManagedMode();
    const now = new Date();
    const value = await saveRecord({
      id: randomUUID(), name, chatId, categories,
      enabled: input.enabled ?? true,
      legacy: false,
      createdAt: now
    });
    return plainRecord({ key: recordKey(value.id), value });
  }

  async function update(id, input = {}) {
    const normalizedId = id === 'legacy-env' ? 'legacy' : String(id || '');
    const rows = await getStoredDestinations();
    let current = rows.find(item => item.id === normalizedId);
    if (!current && id === 'legacy-env') current = legacyDestination();
    if (!current) return null;
    await activateManagedMode();

    const next = { ...current, id: normalizedId };
    if (Object.hasOwn(input, 'name')) {
      const name = String(input.name || '').trim();
      if (!name || name.length > 60) throw new Error('DESTINATION_NAME_INVALID');
      next.name = name;
    }
    if (Object.hasOwn(input, 'chatId')) {
      next.chatId = validateChatId(input.chatId);
      await assertUniqueChatId(next.chatId, normalizedId);
    }
    if (Object.hasOwn(input, 'enabled')) {
      if (typeof input.enabled !== 'boolean') throw new Error('DESTINATION_ENABLED_INVALID');
      next.enabled = input.enabled;
    }
    if (Object.hasOwn(input, 'categories')) next.categories = normalizeCategories(input.categories);
    next.legacy = current.legacy === true;
    next.createdAt = current.createdAt || new Date();
    const saved = await saveRecord(next);
    return plainRecord({ key: recordKey(saved.id), value: saved });
  }

  async function remove(id) {
    const normalizedId = id === 'legacy-env' ? 'legacy' : String(id || '');
    const rows = await getStoredDestinations();
    const exists = rows.some(item => item.id === normalizedId) || id === 'legacy-env' && Boolean(legacyDestination());
    if (!exists) return false;
    await activateManagedMode();
    await SettingsModel.deleteOne({ key: recordKey(normalizedId) });
    cached = null;
    expiresAt = 0;
    destinationCache = null;
    return true;
  }

  function appendHistory(event) {
    const safeEvent = {
      at: Number(event.at) || Date.now(),
      destinationId: String(event.destinationId || ''),
      destinationName: String(event.destinationName || '').slice(0, 60),
      deliveryKey: event.deliveryKey ? String(event.deliveryKey).slice(0, 240) : null,
      category: CATEGORIES.includes(event.category) ? event.category : 'system',
      phase: String(event.phase || 'MESSAGE').slice(0, 60),
      status: ['SENT', 'FAILED', 'SKIPPED', 'UNCERTAIN'].includes(event.status) ? event.status : 'FAILED',
      reason: String(event.reason || '').slice(0, 80) || null,
      messageId: event.messageId == null || event.messageId === ''
        ? null
        : Number.isFinite(Number(event.messageId)) ? Number(event.messageId) : null,
      ...(Number.isSafeInteger(event.messageSentAt) && event.messageSentAt > 0 ? { messageSentAt: event.messageSentAt } : {}),
      attempts: Number.isFinite(Number(event.attempts)) ? Number(event.attempts) : 0
    };
    try {
      if (!fs.existsSync(path.dirname(historyPath))) fs.mkdirSync(path.dirname(historyPath), { recursive: true });
      fs.appendFileSync(historyPath, `${JSON.stringify(safeEvent)}\n`, 'utf8');
      if (safeEvent.status === 'SENT' && safeEvent.deliveryKey) {
        loadDeliveredKeys(historyPath).add(successfulKey(safeEvent.destinationId, safeEvent.deliveryKey));
      }
      const stat = fs.statSync(historyPath);
      if (stat.size > 8 * 1024 * 1024) {
        const tail = readHistoryFile(historyPath).slice(-5000);
        fs.writeFileSync(historyPath, tail.map(item => JSON.stringify(item)).join('\n') + '\n', 'utf8');
        deliveredKeyCache.delete(historyPath);
      }
      return true;
    } catch {
      return false;
    }
  }

  function wasDelivered(destinationId, deliveryKey) {
    if (!deliveryKey) return false;
    return loadDeliveredKeys(historyPath).has(successfulKey(destinationId, deliveryKey));
  }

  function history({ destinationId, limit = 100 } = {}) {
    const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
    return readHistoryFile(historyPath)
      .filter(event => !destinationId || event.destinationId === String(destinationId))
      .slice(-safeLimit)
      .reverse();
  }

  return {
    list,
    deliveryTargets,
    hasEnabledTargets,
    isManagedMode,
    create,
    update,
    remove,
    appendHistory,
    wasDelivered,
    history,
    get historyPath() { return historyPath; }
  };
}

export const telegramDestinationService = createTelegramDestinationService();
export const telegramAlertCategories = CATEGORIES;
export const telegramDeliveryHistoryPath = DELIVERY_HISTORY_PATH;
