import { randomUUID } from 'node:crypto';
import logger from '../utils/logger.js';
import { Settings } from '../models/Settings.js';
import { telegramService } from './telegramService.js';
import { telegramSubscriberService } from './telegramSubscriberService.js';

const OFFSET_KEY = 'telegram_command_update_offset_v1';
const LEASE_KEY = 'telegram_command_poll_lease_v1';
const LONG_POLL_SECONDS = 20;
const LEASE_MS = 60_000;
const COMMAND_MENU_RETRY_MS = 60_000;
const PUBLIC_COMMANDS = [
  { command: 'start', description: 'Ativar alertas do Radar Nexus' },
  { command: 'stop', description: 'Parar alertas do Radar Nexus' },
  { command: 'status', description: 'Ver status dos alertas' }
];
const ADMIN_COMMANDS = [
  { command: 'chatid', description: 'Identificar o Chat ID deste destino' }
];

export function parseTelegramAdminIds(value = '') {
  return new Set(String(value).split(',').map(item => item.trim()).filter(item => /^\d{4,20}$/.test(item)));
}

function escapeHtml(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function chatKind(chat = {}) {
  if (chat.type === 'private') return 'Conversa privada';
  if (chat.type === 'group') return 'Grupo';
  if (chat.type === 'supergroup') return 'Supergrupo';
  return 'Chat Telegram';
}

function getBotCommand(message) {
  const match = String(message?.text || '').trim().match(/^\/([A-Za-z0-9_]+)(?:@[A-Za-z0-9_]+)?(?:\s|$)/);
  return match?.[1]?.toLowerCase() || null;
}

async function readSetting(SettingsModel, key) {
  let query = SettingsModel.findOne({ key });
  if (query && typeof query.lean === 'function') query = query.lean();
  return query;
}

export function createTelegramBotCommandService({
  SettingsModel = Settings,
  telegram = telegramService,
  subscribers = telegramSubscriberService,
  fetchImpl = (...args) => fetch(...args),
  env = process.env,
  setTimeoutImpl = setTimeout,
  clearTimeoutImpl = clearTimeout,
  loggerImpl = logger,
  ownerId = randomUUID()
} = {}) {
  let running = false;
  let loopPromise = null;
  let timer = null;
  let offset = null;
  let commandMenuRegistered = false;
  let nextCommandMenuAttemptAt = 0;
  const adminCooldowns = new Map();

  async function registerCommands() {
    if (commandMenuRegistered) return { registered: true, alreadyPresent: true };
    const token = env.TELEGRAM_BOT_TOKEN;
    if (!token) return { registered: false, reason: 'BOT_TOKEN_NOT_CONFIGURED' };
    const now = Date.now();
    if (now < nextCommandMenuAttemptAt) return { registered: false, reason: 'RETRY_BACKOFF' };
    nextCommandMenuAttemptAt = now + COMMAND_MENU_RETRY_MS;

    const baseUrl = `https://api.telegram.org/bot${token}`;
    try {
      const currentResponse = await fetchImpl(`${baseUrl}/getMyCommands`, {
        method: 'GET',
        signal: AbortSignal.timeout(10_000)
      });
      const currentPayload = await currentResponse.json().catch(() => null);
      if (!currentResponse.ok || currentPayload?.ok !== true || !Array.isArray(currentPayload.result)) {
        loggerImpl.warn(`[TELEGRAM-COMMAND] Menu indisponível ao consultar comandos (HTTP ${currentResponse.status || 'N/D'}); lista existente preservada.`);
        return { registered: false, reason: 'COMMAND_MENU_READ_FAILED' };
      }

      const commands = currentPayload.result.filter(command =>
        typeof command?.command === 'string' && typeof command?.description === 'string'
      );
      const requiredCommands = [
        ...PUBLIC_COMMANDS,
        ...(parseTelegramAdminIds(env.TELEGRAM_ADMIN_IDS).size ? ADMIN_COMMANDS : [])
      ];
      const existingNames = new Set(commands.map(command => command.command.toLowerCase()));
      const missingCommands = requiredCommands.filter(command => !existingNames.has(command.command));
      if (!missingCommands.length) {
        commandMenuRegistered = true;
        return { registered: true, alreadyPresent: true };
      }
      if (commands.length + missingCommands.length > 100) {
        loggerImpl.warn('[TELEGRAM-COMMAND] Menu sem espaço para os comandos de assinatura; lista existente preservada.');
        return { registered: false, reason: 'COMMAND_MENU_LIMIT_REACHED' };
      }

      const updateResponse = await fetchImpl(`${baseUrl}/setMyCommands`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commands: [...commands, ...missingCommands]
        }),
        signal: AbortSignal.timeout(10_000)
      });
      const updatePayload = await updateResponse.json().catch(() => null);
      if (!updateResponse.ok || updatePayload?.ok !== true || updatePayload?.result !== true) {
        loggerImpl.warn(`[TELEGRAM-COMMAND] Não foi possível atualizar o menu de comandos (HTTP ${updateResponse.status || 'N/D'}).`);
        return { registered: false, reason: 'COMMAND_MENU_WRITE_FAILED' };
      }

      commandMenuRegistered = true;
      loggerImpl.info('[TELEGRAM-COMMAND] Menu atualizado com os comandos disponíveis.');
      return { registered: true, alreadyPresent: false };
    } catch {
      loggerImpl.warn('[TELEGRAM-COMMAND] Registro do menu falhou por indisponibilidade de rede.');
      return { registered: false, reason: 'COMMAND_MENU_NETWORK_UNAVAILABLE' };
    }
  }

  async function acquireLease(now = Date.now()) {
    try {
      const result = await SettingsModel.findOneAndUpdate(
        {
          key: LEASE_KEY,
          $or: [
            { 'value.expiresAt': { $lte: now } },
            { 'value.ownerId': ownerId }
          ]
        },
        { $set: { value: { ownerId, expiresAt: now + LEASE_MS }, updatedAt: new Date(now) } },
        { upsert: true, new: true }
      );
      return result?.value?.ownerId === ownerId;
    } catch (error) {
      if (error?.code === 11000) return false;
      throw error;
    }
  }

  async function releaseLease(now = Date.now()) {
    await SettingsModel.updateOne(
      { key: LEASE_KEY, 'value.ownerId': ownerId },
      { $set: { 'value.expiresAt': now, updatedAt: new Date(now) } }
    ).catch(() => null);
  }

  async function readOffset() {
    if (offset !== null) return offset;
    const setting = await readSetting(SettingsModel, OFFSET_KEY);
    const saved = Number(setting?.value);
    offset = Number.isSafeInteger(saved) && saved >= 0 ? saved : 0;
    return offset;
  }

  async function saveOffset(nextOffset) {
    const safeOffset = Math.max(0, Math.floor(Number(nextOffset) || 0));
    await SettingsModel.findOneAndUpdate(
      { key: OFFSET_KEY },
      { $set: { value: safeOffset, updatedAt: new Date() } },
      { upsert: true, new: true }
    );
    offset = safeOffset;
  }

  async function handleUpdate(update) {
    const message = update?.message;
    if (!message) return { handled: false, advance: true };
    const command = getBotCommand(message);
    if (!['chatid', 'start', 'stop', 'status'].includes(command)) return { handled: false, advance: true };

    const chat = message.chat || {};
    const chatId = String(chat.id ?? '');
    if (!chatId) return { handled: true, authorized: false, advance: true };

    if (command === 'chatid') {
      const adminIds = parseTelegramAdminIds(env.TELEGRAM_ADMIN_IDS);
      const senderId = String(message.from?.id || '');
      if (!senderId || !adminIds.has(senderId)) {
        return { handled: true, authorized: false, advance: true };
      }

      const cooldownKey = `${senderId}:${chatId}`;
      const lastUsed = adminCooldowns.get(cooldownKey) || 0;
      if (Date.now() - lastUsed < 3000) return { handled: true, authorized: true, advance: true, throttled: true };

      const title = chat.title || chat.username || chat.first_name || '';
      const titleLine = title ? `\nNome: ${escapeHtml(title).slice(0, 120)}` : '';
      const reply = `<b>Identificação do destino</b>\nChat ID: <code>${escapeHtml(chat.id)}</code>\nTipo: ${chatKind(chat)}${titleLine}`;
      const receipt = await telegram.sendDirectMessage(chat.id, reply);
      if (receipt?.delivered === true && Number.isSafeInteger(Number(update.update_id))) {
        adminCooldowns.set(cooldownKey, Date.now());
        await saveOffset(Number(update.update_id) + 1);
      }
      return { handled: true, authorized: true, advance: receipt?.delivered === true, receipt };
    }

    const replyAndAdvance = async text => {
      const receipt = await telegram.sendDirectMessage(chat.id, text);
      if (receipt?.delivered === true && Number.isSafeInteger(Number(update.update_id))) {
        await saveOffset(Number(update.update_id) + 1);
      }
      return { handled: true, authorized: true, advance: receipt?.delivered === true, receipt };
    };

    if (chat.type !== 'private') {
      return replyAndAdvance('Para receber alertas, abra a conversa privada com @LinkAndrosbot e use /start.');
    }

    if (command === 'start') {
      const subscription = await subscribers.activate(chatId);
      telegram.enableChatForRadarAlerts?.(chatId);
      await telegram.refreshSubscriberAvailability?.();
      const reply = subscription.changed
        ? '✅ <b>Alertas do Radar Nexus ativados.</b>\nVocê receberá sinais e reavaliações por aqui. Use /stop para cancelar ou /status para consultar.'
        : '✅ <b>Seus alertas do Radar Nexus já estão ativos.</b> Use /stop para cancelar ou /status para consultar.';
      return replyAndAdvance(reply);
    }

    if (command === 'stop') {
      const wasReceiving = await telegram.isChatReceivingRadarAlerts(chatId);
      telegram.suppressChatFromRadarAlerts?.(chatId);
      const result = await subscribers.deactivate(chatId, {
        reason: 'USER_STOPPED',
        createIfMissing: wasReceiving
      });
      await telegram.refreshSubscriberAvailability?.();
      const reply = wasReceiving || result.changed
        ? '🔕 <b>Alertas desativados.</b> Você não receberá novos sinais do Radar Nexus. Use /start para reativar.'
        : 'ℹ️ <b>Alertas já estavam desativados.</b> Use /start para se inscrever.';
      return replyAndAdvance(reply);
    }

    const receiving = await telegram.isChatReceivingRadarAlerts(chatId);
    return replyAndAdvance(receiving
      ? '🟢 <b>Status: ativo.</b> Esta conversa recebe alertas do Radar Nexus. Use /stop para cancelar.'
      : '⚪ <b>Status: inativo.</b> Esta conversa não recebe alertas do Radar Nexus. Use /start para se inscrever.');
  }

  async function runOnce() {
    const token = env.TELEGRAM_BOT_TOKEN;
    if (!token) return { skipped: true, reason: 'BOT_TOKEN_NOT_CONFIGURED' };
    if (!await acquireLease()) return { skipped: true, reason: 'POLL_LEASE_HELD' };

    try {
      const currentOffset = await readOffset();
      const url = `https://api.telegram.org/bot${token}/getUpdates`;
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offset: currentOffset, timeout: LONG_POLL_SECONDS, allowed_updates: ['message'] }),
        signal: AbortSignal.timeout((LONG_POLL_SECONDS + 10) * 1000)
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || payload?.ok !== true || !Array.isArray(payload.result)) {
        if (response.status === 409) {
          loggerImpl.warn('[TELEGRAM-COMMAND] Polling conflita com webhook ou outro consumidor de getUpdates; nenhum webhook foi alterado.');
          return { ok: false, reason: 'TELEGRAM_POLLING_CONFLICT' };
        }
        loggerImpl.warn(`[TELEGRAM-COMMAND] Polling indisponível (HTTP ${response.status || 'N/D'}); nova tentativa agendada.`);
        return { ok: false, reason: 'TELEGRAM_POLLING_FAILED' };
      }

      let handled = 0;
      let replyFailed = false;
      for (const update of payload.result) {
        const outcome = await handleUpdate(update);
        if (!outcome.advance) {
          replyFailed = true;
          break;
        }
        if (Number.isSafeInteger(Number(update.update_id)) && outcome.advance) {
          await saveOffset(Number(update.update_id) + 1);
        }
        if (outcome.handled) handled += 1;
      }
      return replyFailed
        ? { ok: false, reason: 'TELEGRAM_COMMAND_REPLY_FAILED', updates: payload.result.length, handled }
        : { ok: true, updates: payload.result.length, handled };
    } catch {
      loggerImpl.warn('[TELEGRAM-COMMAND] Polling falhou por indisponibilidade de rede ou armazenamento.');
      return { ok: false, reason: 'TELEGRAM_POLLING_FAILED' };
    } finally {
      await releaseLease();
    }
  }

  async function loop() {
    if (!running) return;
    await registerCommands();
    if (!running) return;
    const result = await runOnce();
    if (!running) return;
    const delay = result?.reason === 'POLL_LEASE_HELD' ? 5000
      : result?.ok === false ? 5000 : 0;
    timer = setTimeoutImpl(() => {
      loopPromise = loop();
    }, delay);
  }

  function start() {
    if (running) return true;
    if (!env.TELEGRAM_BOT_TOKEN) {
      loggerImpl.warn('[TELEGRAM-COMMAND] Comandos desativados: TELEGRAM_BOT_TOKEN não está configurado.');
      return false;
    }
    if (!parseTelegramAdminIds(env.TELEGRAM_ADMIN_IDS).size) {
      loggerImpl.warn('[TELEGRAM-COMMAND] TELEGRAM_ADMIN_IDS ausente; /chatid ficará restrito e sem resposta, mas /start, /stop e /status continuam ativos.');
    }
    running = true;
    loopPromise = loop();
    return true;
  }

  async function stop() {
    running = false;
    if (timer) clearTimeoutImpl(timer);
    timer = null;
    await loopPromise?.catch(() => null);
    await releaseLease();
  }

  return { start, stop, runOnce, handleUpdate, readOffset, registerCommands, get running() { return running; } };
}

export const telegramBotCommandService = createTelegramBotCommandService();
