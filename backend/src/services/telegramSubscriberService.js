import { randomUUID } from 'node:crypto';
import { Settings } from '../models/Settings.js';

const SUBSCRIBER_PREFIX = 'telegram_subscriber:';
const RADAR_CATEGORIES = ['radar_signals', 'radar_reevaluations'];

function normalizeChatId(value) {
  const chatId = String(value ?? '').trim();
  if (!/^[1-9]\d{0,19}$/.test(chatId)) throw new Error('TELEGRAM_PRIVATE_CHAT_ID_INVALID');
  return chatId;
}

function keyFor(chatId) {
  return `${SUBSCRIBER_PREFIX}${chatId}`;
}

async function findOne(SettingsModel, filter) {
  let query = SettingsModel.findOne(filter);
  if (query && typeof query.lean === 'function') query = query.lean();
  return query;
}

async function findMany(SettingsModel, filter) {
  let query = SettingsModel.find(filter);
  if (query && typeof query.lean === 'function') query = query.lean();
  return query;
}

function normalizeRecord(setting) {
  const value = setting?.value;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  let chatId;
  try {
    chatId = normalizeChatId(value.chatId || setting.key.slice(SUBSCRIBER_PREFIX.length));
  } catch {
    return null;
  }
  return {
    subscriberId: String(value.subscriberId || ''),
    chatId,
    active: value.active === true,
    subscribedAt: value.subscribedAt || null,
    updatedAt: value.updatedAt || setting.updatedAt || null,
    inactiveReason: ['USER_STOPPED', 'BOT_BLOCKED'].includes(value.inactiveReason) ? value.inactiveReason : null
  };
}

export function createTelegramSubscriberService({ SettingsModel = Settings } = {}) {
  async function getRecord(chatId) {
    const normalizedChatId = normalizeChatId(chatId);
    const setting = await findOne(SettingsModel, { key: keyFor(normalizedChatId) });
    return setting ? { setting, record: normalizeRecord(setting) } : { setting: null, record: null };
  }

  async function list() {
    const rows = await findMany(SettingsModel, { key: { $regex: `^${SUBSCRIBER_PREFIX}` } });
    return (Array.isArray(rows) ? rows : []).map(normalizeRecord).filter(Boolean);
  }

  async function activate(chatId) {
    const normalizedChatId = normalizeChatId(chatId);
    const { record } = await getRecord(normalizedChatId);
    if (record?.active) return { ...record, changed: false };

    const now = new Date();
    const subscriberId = record?.subscriberId || randomUUID();
    const value = {
      subscriberId,
      chatId: normalizedChatId,
      active: true,
      subscribedAt: now,
      updatedAt: now,
      inactiveReason: null
    };

    try {
      await SettingsModel.findOneAndUpdate(
        { key: keyFor(normalizedChatId) },
        { $set: { value, updatedAt: now } },
        { upsert: true, new: true }
      );
    } catch (error) {
      if (error?.code !== 11000) throw error;
      const latest = await getRecord(normalizedChatId);
      if (latest.record?.active) return { ...latest.record, changed: false };
      await SettingsModel.findOneAndUpdate(
        { key: keyFor(normalizedChatId) },
        { $set: { value, updatedAt: now } },
        { new: true }
      );
    }

    return { ...value, changed: true };
  }

  async function deactivate(chatId, { reason = 'USER_STOPPED', createIfMissing = false } = {}) {
    const normalizedChatId = normalizeChatId(chatId);
    const { record } = await getRecord(normalizedChatId);
    if (!record && !createIfMissing) return { active: false, changed: false, exists: false };
    if (record && !record.active && record.inactiveReason === reason) {
      return { ...record, changed: false };
    }

    const now = new Date();
    const value = {
      subscriberId: record?.subscriberId || randomUUID(),
      chatId: normalizedChatId,
      active: false,
      subscribedAt: record?.subscribedAt || null,
      updatedAt: now,
      inactiveReason: ['USER_STOPPED', 'BOT_BLOCKED'].includes(reason) ? reason : 'USER_STOPPED'
    };
    await SettingsModel.findOneAndUpdate(
      { key: keyFor(normalizedChatId) },
      { $set: { value, updatedAt: now } },
      { upsert: createIfMissing, new: true }
    );
    return { ...value, changed: true };
  }

  async function status(chatId) {
    const { record } = await getRecord(chatId);
    return {
      exists: Boolean(record),
      active: record?.active === true,
      inactiveReason: record?.inactiveReason || null
    };
  }

  async function deliveryState() {
    const subscribers = await list();
    const optedOutChatIds = new Set(subscribers.filter(item => !item.active).map(item => item.chatId));
    const targets = subscribers.filter(item => item.active).map(item => ({
      id: `telegram-subscriber:${item.subscriberId}`,
      name: 'Assinante Telegram',
      chatId: item.chatId,
      enabled: true,
      categories: [...RADAR_CATEGORIES],
      telegramSubscriber: true,
      subscriberId: item.subscriberId
    }));
    return { targets, optedOutChatIds };
  }

  return { activate, deactivate, status, list, deliveryState };
}

export const telegramSubscriberService = createTelegramSubscriberService();
