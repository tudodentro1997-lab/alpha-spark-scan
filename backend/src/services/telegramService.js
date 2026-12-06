/**
 * ═══════════════════════════════════════════════════════
 *   TELEGRAM NOTIFICATION SERVICE — NEXUS
 *   API Gratuita. Zero custo.
 *   Setup: criar bot no @BotFather e adicionar ao .env:
 *     TELEGRAM_BOT_TOKEN=xxxx
 *     TELEGRAM_CHAT_ID=xxxx
 * ═══════════════════════════════════════════════════════
 */

import logger from '../utils/logger.js';
import { telegramDestinationService } from './telegramDestinationService.js';
import { telegramSubscriberService } from './telegramSubscriberService.js';

// ── Getters Dinâmicos para suportar reconfiguração em runtime ────────────
const getBotToken = () => process.env.TELEGRAM_BOT_TOKEN;
const getChatId = () => process.env.TELEGRAM_CHAT_ID;

// ── Verifica se o Telegram está configurado ────────────
function isEnabled() {
  const managedMode = telegramDestinationService.isManagedMode();
  return Boolean(getBotToken() && (telegramDestinationService.hasEnabledTargets() || hasActiveSubscriberTargets || (getChatId() && !managedMode)));
}

// ── Fila e Controle de Rate Limit (HTTP 429 Blindagem) ────────
const messageQueue = [];
let isProcessingQueue = false;
const TELEGRAM_GLOBAL_MIN_INTERVAL_MS = 40;
const TELEGRAM_CHAT_MIN_INTERVAL_MS = 1100;
const TELEGRAM_GROUP_MIN_INTERVAL_MS = 3100;
const RADAR_CATEGORIES = ['radar_signals', 'radar_reevaluations'];
let hasActiveSubscriberTargets = false;
let subscriberReadFailureLogged = false;
const locallySuppressedChatIds = new Set();
let cachedSubscriberDeliveryState = { targets: [], optedOutChatIds: new Set() };
let nextGlobalSendAt = 0;
let globalRetryAfterUntil = 0;
let globalSendQueue = Promise.resolve();
const chatSendQueues = new Map();
const chatLastSentAt = new Map();

async function waitForTelegramGlobalSlot() {
  const reservation = globalSendQueue.then(async () => {
    while (true) {
      const now = Date.now();
      const allowedAt = Math.max(nextGlobalSendAt, globalRetryAfterUntil);
      if (allowedAt <= now) break;
      await new Promise(resolve => setTimeout(resolve, allowedAt - now));
    }
    nextGlobalSendAt = Date.now() + TELEGRAM_GLOBAL_MIN_INTERVAL_MS;
  });
  globalSendQueue = reservation.catch(() => null);
  await reservation;
}

function applyGlobalRetryAfter(waitMs) {
  globalRetryAfterUntil = Math.max(globalRetryAfterUntil, Date.now() + Math.max(0, waitMs));
}

function rememberSendAt(cache, key, ttlMs) {
  const sentAt = Date.now();
  cache.set(key, sentAt);
  const timer = setTimeout(() => {
    if (cache.get(key) === sentAt) cache.delete(key);
  }, ttlMs);
  timer.unref?.();
}

async function waitForTelegramChatSlot(chatId) {
  const key = String(chatId || '').trim();
  if (!key) return;
  const previous = chatSendQueues.get(key) || Promise.resolve();
  const current = previous.catch(() => null).then(async () => {
    const minimumInterval = key.startsWith('-') ? TELEGRAM_GROUP_MIN_INTERVAL_MS : TELEGRAM_CHAT_MIN_INTERVAL_MS;
    const waitMs = Math.max(0, minimumInterval - (Date.now() - (chatLastSentAt.get(key) || 0)));
    if (waitMs) await new Promise(resolve => setTimeout(resolve, waitMs));
    rememberSendAt(chatLastSentAt, key, minimumInterval);
  });
  chatSendQueues.set(key, current);
  try {
    await current;
  } finally {
    if (chatSendQueues.get(key) === current) chatSendQueues.delete(key);
  }
}

function resolveQueuedTask(task, receipt) {
  try {
    task?.resolveReceipt?.(receipt);
  } catch {
    // A notification receipt is observability only; never break the queue.
  }
}

function parseTelegramPayload(raw) {
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return null;
  }
}

function telegramSentAt(payload) {
  const seconds = payload?.result?.date;
  return Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 8640000000000 ? seconds * 1000 : null;
}

function redactTelegramToken(value, botToken) {
  const message = String(value ?? '');
  return botToken ? message.replaceAll(botToken, '[REDACTED]') : message;
}

function recordLegacyDelivery(task, receipt) {
  if (!task?.destinationId || isTestRuntime()) return;
  telegramDestinationService.appendHistory({
    destinationId: task.destinationId,
    destinationName: task.destinationName,
    deliveryKey: task.deliveryKey,
    category: task.category,
    phase: task.phase,
    status: receipt.delivered ? 'SENT' : receipt.uncertain ? 'UNCERTAIN' : 'FAILED',
    reason: receipt.reason,
    messageId: receipt.messageId,
    messageSentAt: receipt.messageSentAt,
    attempts: receipt.attempts
  });
}

async function processQueue() {
  if (isProcessingQueue || messageQueue.length === 0) return;
  isProcessingQueue = true;

  while (messageQueue.length > 0) {
    const task = messageQueue[0];
    let success = false;
    let attempts = 0;
    const maxAttempts = 5;
    let delay = 1500; // Recuo exponencial base de 1.5s

    while (!success && attempts < maxAttempts) {
      if (!task.botToken || !task.chatId) {
        const dropped = messageQueue.shift();
        resolveQueuedTask(dropped, { delivered: false, reason: 'TELEGRAM_NOT_CONFIGURED', attempts });
        break;
      }
      try {
        await waitForTelegramGlobalSlot();
        let res;
        const chatId = task.chatId;
        const baseUrl = `https://api.telegram.org/bot${task.botToken}`;
        if (task.type === 'document') {
          const formData = new FormData();
          formData.append('chat_id', chatId);
          const blob = new Blob([task.document], { type: 'image/svg+xml' });
          formData.append('document', blob, task.filename || 'replay.svg');
          if (task.caption) {
            formData.append('caption', task.caption);
            formData.append('parse_mode', task.parseMode || 'HTML');
          }
          res = await fetch(`${baseUrl}/sendDocument`, {
            method: 'POST',
            body: formData,
          });
        } else {
          res = await fetch(`${baseUrl}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: task.text,
              parse_mode: task.parseMode,
              disable_web_page_preview: true,
            }),
          });
        }

        if (res.ok) {
          let payload = null;
          try {
            payload = parseTelegramPayload(await res.text());
          } catch {
            payload = null;
          }
          if (payload?.ok !== true) {
            logger.warn('[TELEGRAM] Resposta HTTP sem confirmacao valida da API; notificacao nao confirmada.');
            const failed = messageQueue.shift();
            recordLegacyDelivery(failed, { delivered: false, reason: 'TELEGRAM_UNCONFIRMED_RESPONSE', attempts: attempts + 1 });
            resolveQueuedTask(failed, { delivered: false, reason: 'TELEGRAM_UNCONFIRMED_RESPONSE', attempts: attempts + 1 });
            break;
          }
          success = true;
          const delivered = messageQueue.shift(); // Remove somente após confirmação da API
          const sentAt = telegramSentAt(payload);
          const successReceipt = {
            delivered: true,
            messageId: payload?.result?.message_id ?? null,
            ...(sentAt === null ? {} : { messageSentAt: sentAt }),
            attempts: attempts + 1
          };
          recordLegacyDelivery(delivered, successReceipt);
          resolveQueuedTask(delivered, successReceipt);
          // Intervalo de segurança intradiário para manter chamadas sob controle (máx 6.6 msgs/seg)
          await new Promise(resolve => setTimeout(resolve, 150));
        } else if (res.status === 429) {
          attempts++;
          const payload = parseTelegramPayload(await res.text().catch(() => ''));
          const retrySeconds = Number(payload?.parameters?.retry_after ?? res.headers?.get?.('retry-after'));
          const waitTime = Number.isFinite(retrySeconds)
            ? Math.min(60_000, Math.max(0, retrySeconds * 1000)) + 500
            : delay;
          applyGlobalRetryAfter(waitTime);
          logger.warn(`[TELEGRAM] Rate limit ativo (HTTP 429). Aguardando ${waitTime}ms antes da tentativa ${attempts}/${maxAttempts}...`);
          await new Promise(resolve => setTimeout(resolve, waitTime));
          delay *= 2;
        } else {
          // Erros fatais (ex: canal incorreto ou bot desativado) -> descarta para evitar loop
          const err = redactTelegramToken(await res.text(), task.botToken);
          logger.error(`[TELEGRAM] Erro fatal de entrega (HTTP ${res.status}): ${err}`);
          const failed = messageQueue.shift();
          recordLegacyDelivery(failed, { delivered: false, reason: `TELEGRAM_HTTP_${res.status}`, attempts: attempts + 1 });
          resolveQueuedTask(failed, { delivered: false, reason: `TELEGRAM_HTTP_${res.status}`, attempts: attempts + 1 });
          break;
        }
      } catch (e) {
        attempts++;
        logger.warn(`[TELEGRAM] Instabilidade de rede (Tentativa ${attempts}/${maxAttempts}): ${redactTelegramToken(e?.message || e, task.botToken)}`);
        if (attempts >= maxAttempts) {
          const failed = messageQueue.shift(); // Remover para evitar gargalo total da fila se internet cair por muito tempo
          recordLegacyDelivery(failed, { delivered: false, reason: 'TELEGRAM_NETWORK_UNAVAILABLE', attempts });
          resolveQueuedTask(failed, { delivered: false, reason: 'TELEGRAM_NETWORK_UNAVAILABLE', attempts });
        } else {
          await new Promise(resolve => setTimeout(resolve, delay));
          delay *= 2;
        }
      }
    }

    if (!success && attempts >= maxAttempts && messageQueue[0] === task) {
      const failed = messageQueue.shift();
      recordLegacyDelivery(failed, { delivered: false, reason: 'TELEGRAM_RETRY_LIMIT', attempts });
      resolveQueuedTask(failed, { delivered: false, reason: 'TELEGRAM_RETRY_LIMIT', attempts });
    }
  }

  isProcessingQueue = false;
}

// ── Envio base enriquecido com Fila Assíncrona ──────────
const targetQueues = new Map();
const targetLastSentAt = new Map();
const TARGET_CONCURRENCY = 5;

function isTestRuntime() {
  return process.env.NODE_ENV === 'test' || process.env.NODE_TEST_CONTEXT !== undefined ||
    process.argv.includes('--test') || process.execArgv.includes('--test');
}

function minimumTargetIntervalMs() {
  const configured = Number(process.env.NEXUS_TELEGRAM_DESTINATION_MIN_INTERVAL_MS);
  return Number.isFinite(configured) ? Math.max(250, Math.min(60_000, configured)) : 3000;
}

function legacyDestination() {
  if (!getChatId()) return null;
  return {
    id: 'legacy-env',
    name: 'Destino principal (configuração antiga)',
    chatId: getChatId(),
    enabled: true,
    categories: ['radar_signals', 'radar_reevaluations', 'trade_updates', 'system']
  };
}

function hasAvailableSubscriberTargets(state) {
  const excluded = new Set([
    ...[...(state?.optedOutChatIds || [])].map(chatId => String(chatId).trim().toLowerCase()),
    ...locallySuppressedChatIds
  ]);
  return (state?.targets || []).some(target => {
    const chatId = String(target.chatId || '').trim().toLowerCase();
    return chatId && !excluded.has(chatId);
  });
}

async function readSubscriberDeliveryState() {
  try {
    const state = await telegramSubscriberService.deliveryState();
    cachedSubscriberDeliveryState = state;
    subscriberReadFailureLogged = false;
    return state;
  } catch {
    if (!subscriberReadFailureLogged) {
      logger.warn('[TELEGRAM] Inscrições indisponíveis; destinos já configurados continuarão recebendo alertas.');
      subscriberReadFailureLogged = true;
    }
    return cachedSubscriberDeliveryState;
  }
}

async function resolveTargets(options = {}) {
  if (Array.isArray(options.destinations)) return options.destinations;
  if (options.destination) return [options.destination];
  if (isTestRuntime()) return [legacyDestination()].filter(Boolean);
  if (RADAR_CATEGORIES.includes(options.category)) {
    const [configured, subscriberState] = await Promise.all([
      telegramDestinationService.deliveryTargets(),
      readSubscriberDeliveryState()
    ]);
    const optedOutChatIds = new Set([
      ...[...subscriberState.optedOutChatIds].map(chatId => String(chatId).trim().toLowerCase()),
      ...locallySuppressedChatIds
    ]);
    const subscriberTargets = subscriberState.targets.filter(target =>
      !optedOutChatIds.has(String(target.chatId || '').trim().toLowerCase())
    );
    hasActiveSubscriberTargets = subscriberTargets.length > 0;
    const eligibleConfigured = configured.filter(destination =>
      destination.enabled !== false &&
      (destination.categories?.includes(options.category) || destination.categories?.includes('all')) &&
      !optedOutChatIds.has(String(destination.chatId || '').trim().toLowerCase())
    );
    return mergeTelegramRadarTargets(eligibleConfigured, subscriberTargets);
  }
  return telegramDestinationService.deliveryTargets();
}

export function mergeTelegramRadarTargets(configuredTargets = [], subscriberTargets = []) {
  const merged = [];
  const byChatId = new Map();
  for (const target of [...configuredTargets, ...subscriberTargets]) {
    const key = String(target?.chatId || '').trim().toLowerCase();
    if (!key) continue;
    const existingIndex = byChatId.get(key);
    if (existingIndex === undefined) {
      byChatId.set(key, merged.length);
      merged.push({ ...target });
    } else if (target.telegramSubscriber === true) {
      merged[existingIndex] = {
        ...merged[existingIndex],
        telegramSubscriber: true,
        subscriberId: target.subscriberId
      };
    }
  }
  return merged;
}

function appendDestinationHistory(destination, task, receipt) {
  if (isTestRuntime()) return;
  telegramDestinationService.appendHistory({
    destinationId: destination.id,
    destinationName: destination.name,
    deliveryKey: task.deliveryKey,
    category: task.category,
    phase: task.phase,
    status: receipt.delivered ? 'SENT' : 'FAILED',
    reason: receipt.reason,
    messageId: receipt.messageId,
    messageSentAt: receipt.messageSentAt,
    attempts: receipt.attempts
  });
}

async function sendTelegramRequest(task, destination, botToken) {
  let attempts = 0;
  let delay = 500;
  const maxAttempts = 5;
  while (attempts < maxAttempts) {
    attempts += 1;
    try {
      await waitForTelegramChatSlot(destination.chatId);
      await waitForTelegramGlobalSlot();
      const baseUrl = `https://api.telegram.org/bot${botToken}`;
      let response;
      if (task.type === 'document') {
        const formData = new FormData();
        formData.append('chat_id', destination.chatId);
        formData.append('document', new Blob([task.document], { type: 'image/svg+xml' }), task.filename || 'replay.svg');
        if (task.caption) {
          formData.append('caption', task.caption);
          formData.append('parse_mode', task.parseMode || 'HTML');
        }
        response = await fetch(`${baseUrl}/sendDocument`, {
          method: 'POST', body: formData, signal: AbortSignal.timeout(10_000)
        });
      } else {
        response = await fetch(`${baseUrl}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: destination.chatId, text: task.text, parse_mode: task.parseMode, disable_web_page_preview: true }),
          signal: AbortSignal.timeout(10_000)
        });
      }
      const raw = await response.text().catch(() => '');
      const payload = parseTelegramPayload(raw);
      if (response.ok && payload?.ok === true) {
        if (task.avoidAmbiguousRetry === true && (!Number.isSafeInteger(payload?.result?.message_id) || payload.result.message_id <= 0)) {
          return { delivered: false, uncertain: true, reason: 'TELEGRAM_DELIVERY_UNCERTAIN', attempts };
        }
        const sentAt = telegramSentAt(payload);
        return { delivered: true, messageId: payload?.result?.message_id ?? null,
          ...(sentAt === null ? {} : { messageSentAt: sentAt }), attempts };
      }
      if (task.avoidAmbiguousRetry === true && (response.status >= 500 || response.ok)) {
        return { delivered: false, uncertain: true, reason: 'TELEGRAM_DELIVERY_UNCERTAIN', attempts };
      }
      if (response.status === 429 || response.status >= 500) {
        const retryAfter = Number(payload?.parameters?.retry_after ?? response.headers?.get?.('retry-after'));
        const waitMs = response.status === 429 && Number.isFinite(retryAfter)
          ? Math.min(60_000, Math.max(0, retryAfter * 1000))
          : delay;
        if (response.status === 429) applyGlobalRetryAfter(waitMs);
        if (attempts >= maxAttempts) {
          return { delivered: false, reason: response.status === 429 ? 'TELEGRAM_RETRY_LIMIT' : `TELEGRAM_HTTP_${response.status}`, attempts };
        }
        await new Promise(resolve => setTimeout(resolve, waitMs));
        delay = Math.min(8000, delay * 2);
        continue;
      }
      logger.warn(`[TELEGRAM] Entrega recusada para destino ${destination.id} (HTTP ${response.status || 'N/D'}).`);
      return { delivered: false, reason: response.status ? `TELEGRAM_HTTP_${response.status}` : 'TELEGRAM_UNCONFIRMED_RESPONSE', attempts };
    } catch (error) {
      if (task.avoidAmbiguousRetry === true) {
        return { delivered: false, uncertain: true, reason: 'TELEGRAM_DELIVERY_UNCERTAIN', attempts };
      }
      if (attempts >= maxAttempts) {
        logger.warn(`[TELEGRAM] Falha de rede no destino ${destination.id}: ${redactTelegramToken(error?.message || error, botToken)}`);
        return { delivered: false, reason: 'TELEGRAM_NETWORK_UNAVAILABLE', attempts };
      }
      await new Promise(resolve => setTimeout(resolve, delay));
      delay = Math.min(8000, delay * 2);
    }
  }
  return { delivered: false, reason: 'TELEGRAM_RETRY_LIMIT', attempts };
}

async function enqueueForDestination(task, destination, botToken) {
  const queueKey = String(destination.id || destination.chatId);
  const previous = targetQueues.get(queueKey) || Promise.resolve();
  const current = previous.catch(() => null).then(async () => {
    if (task.deliveryKey && telegramDestinationService.wasDelivered(destination.id, task.deliveryKey)) {
      return { delivered: true, duplicate: true, destinationId: destination.id, attempts: 0 };
    }
    const waitMs = Math.max(0, minimumTargetIntervalMs() - (Date.now() - (targetLastSentAt.get(queueKey) || 0)));
    if (waitMs) await new Promise(resolve => setTimeout(resolve, waitMs));
    rememberSendAt(targetLastSentAt, queueKey, minimumTargetIntervalMs());
    const receipt = await sendTelegramRequest(task, destination, botToken);
    rememberSendAt(targetLastSentAt, queueKey, minimumTargetIntervalMs());
    if (destination.telegramSubscriber === true && receipt.reason === 'TELEGRAM_HTTP_403') {
      suppressChatFromRadarAlerts(destination.chatId);
      try {
        await telegramSubscriberService.deactivate(destination.chatId, { reason: 'BOT_BLOCKED' });
      } catch {
        logger.warn('[TELEGRAM] Não foi possível desativar uma inscrição recusada pelo Telegram.');
      }
    }
    appendDestinationHistory(destination, task, receipt);
    return { ...receipt, destinationId: destination.id };
  });
  targetQueues.set(queueKey, current);
  try {
    return await current;
  } finally {
    if (targetQueues.get(queueKey) === current) targetQueues.delete(queueKey);
  }
}

async function dispatchToDestinations(task, destinations, botToken) {
  const selected = destinations.filter(destination => task.forceDestination || (destination.enabled !== false &&
    (destination.categories?.includes(task.category) || destination.categories?.includes('all'))));
  if (!selected.length) return { delivered: false, reason: 'NO_DESTINATIONS_FOR_CATEGORY', attempts: 0, destinations: [] };
  const results = new Array(selected.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(TARGET_CONCURRENCY, selected.length) }, async () => {
    while (cursor < selected.length) {
      const index = cursor++;
      try {
        results[index] = await enqueueForDestination(task, selected[index], botToken);
      } catch {
        results[index] = { delivered: false, reason: 'TELEGRAM_DESTINATION_FAILURE', attempts: 0, destinationId: selected[index].id };
        appendDestinationHistory(selected[index], task, results[index]);
      }
    }
  });
  await Promise.all(workers);
  const failedCount = results.filter(result => !result?.delivered).length;
  return {
    delivered: failedCount === 0,
    partial: failedCount > 0 && failedCount < results.length,
    ...(task.avoidAmbiguousRetry === true ? { uncertain: results.some(result => result?.uncertain === true) } : {}),
    reason: failedCount ? (failedCount < results.length ? 'PARTIAL_DELIVERY' : results[0]?.reason || 'TELEGRAM_DELIVERY_FAILED') : null,
    attempts: Math.max(0, ...results.map(result => Number(result?.attempts) || 0)),
    destinations: results
  };
}

async function sendTaskWithReceipt(task, options = {}) {
  const botToken = getBotToken();
  if (!botToken) return { delivered: false, reason: 'TELEGRAM_NOT_CONFIGURED', attempts: 0 };
  const destinations = await resolveTargets(options);
  if (!destinations.length) return { delivered: false, reason: 'TELEGRAM_NOT_CONFIGURED', attempts: 0 };
  const normalizedTask = {
    ...task,
    category: options.category || 'system',
    phase: options.phase || 'MESSAGE',
    deliveryKey: options.idempotencyKey || null,
    avoidAmbiguousRetry: options.avoidAmbiguousRetry === true
  };
  if (normalizedTask.deliveryKey) {
    const alreadyDelivered = destinations.some(destination => telegramDestinationService.wasDelivered(destination.id, normalizedTask.deliveryKey));
    if (alreadyDelivered && destinations.every(destination => telegramDestinationService.wasDelivered(destination.id, normalizedTask.deliveryKey))) {
      return { delivered: true, duplicate: true, reason: 'DUPLICATE_DELIVERY', attempts: 0, destinations: [] };
    }
  }
  if (destinations.length === 1 && destinations[0].id === 'legacy-env' && !RADAR_CATEGORIES.includes(normalizedTask.category)) {
    return new Promise(resolveReceipt => {
      messageQueue.push({ ...normalizedTask, resolveReceipt, botToken, chatId: destinations[0].chatId,
        destinationId: destinations[0].id, destinationName: destinations[0].name });
      processQueue().catch(error => {
        logger.error(`[TELEGRAM] Erro crítico na fila: ${redactTelegramToken(error?.message || error, botToken)}`);
        resolveReceipt({ delivered: false, reason: 'TELEGRAM_QUEUE_ERROR', attempts: 0 });
      });
    });
  }
  return dispatchToDestinations(normalizedTask, destinations, botToken);
}

async function sendMessage(text, parseMode = 'HTML', options = {}) {
  const botToken = getBotToken();
  if (!botToken) return;
  const destinations = await resolveTargets(options);
  if (!destinations.length) return;
  const task = { text, parseMode, category: options.category || 'system', phase: options.phase || 'MESSAGE', deliveryKey: options.idempotencyKey || null };
  if (destinations.length === 1 && destinations[0].id === 'legacy-env' && !RADAR_CATEGORIES.includes(task.category)) {
    messageQueue.push({ ...task, botToken, chatId: destinations[0].chatId,
      destinationId: destinations[0].id, destinationName: destinations[0].name });
    processQueue().catch(error => logger.error(`[TELEGRAM] Erro crítico na fila: ${redactTelegramToken(error?.message || error, botToken)}`));
    return;
  }
  return dispatchToDestinations(task, destinations, botToken);
}

async function sendMessageWithReceipt(text, parseMode = 'HTML', options = {}) {
  return sendTaskWithReceipt({ text, parseMode }, options);
}

export function createProgressiveRadarSender({ listTargets = () => resolveTargets({ category: 'radar_reevaluations' }),
  send = sendMessageWithReceipt } = {}) {
  return async ({ destinationId, message, idempotencyKey, avoidAmbiguousRetry } = {}) => {
    if (typeof destinationId !== 'string' || !destinationId || destinationId.length > 160 || typeof message !== 'string' ||
        !message || message.length > 4000 || typeof idempotencyKey !== 'string' || !/^[a-f0-9]{64}$/.test(idempotencyKey) ||
        avoidAmbiguousRetry !== true) throw new Error('PROGRESSIVE_TELEGRAM_INVALID_INPUT');
    const targets = await listTargets();
    if (!Array.isArray(targets)) throw new Error('PROGRESSIVE_TELEGRAM_TARGETS_UNAVAILABLE');
    const matches = targets.filter(item => item?.id === destinationId && item.enabled !== false &&
      (item.categories?.includes('radar_reevaluations') || item.categories?.includes('all')));
    if (!matches.length) return { delivered: false, definitive: true, reason: 'DESTINATION_NOT_ELIGIBLE' };
    if (matches.length !== 1) return { delivered: false, uncertain: true, reason: 'DESTINATION_ID_AMBIGUOUS' };
    const [destination] = matches;
    const result = await send(message, 'HTML', { destination, category: 'radar_reevaluations', phase: 'PROGRESSIVE_REEVALUATION',
      idempotencyKey, avoidAmbiguousRetry: true });
    if (result?.reason === 'TELEGRAM_NOT_CONFIGURED') return { delivered: false, definitive: true, reason: 'TELEGRAM_NOT_CONFIGURED' };
    const receipt = result?.destinations?.find(item => item.destinationId === destinationId);
    if (receipt?.delivered === true && Number.isSafeInteger(receipt.messageId) && receipt.messageId > 0) {
      return { delivered: true, messageId: receipt.messageId, messageSentAt: receipt.messageSentAt ?? null };
    }
    if (receipt?.uncertain === true) return { delivered: false, uncertain: true };
    if (/^TELEGRAM_HTTP_(400|401|403|404)$/.test(receipt?.reason || '') || receipt?.reason === 'TELEGRAM_RETRY_LIMIT') {
      return { delivered: false, definitive: true, reason: receipt.reason };
    }
    return { delivered: false, uncertain: true };
  };
}

const sendProgressiveRadarMessage = createProgressiveRadarSender();

async function sendDocumentWithReceipt(document, filename, caption = '', parseMode = 'HTML', options = {}) {
  return sendTaskWithReceipt({ type: 'document', document, filename, caption, parseMode }, options);
}

async function sendDocument(document, filename, caption = '', parseMode = 'HTML', options = {}) {
  return sendDocumentWithReceipt(document, filename, caption, parseMode, options);
}

async function sendMessageToDestination(text, destination, options = {}) {
  if (!getBotToken()) return { delivered: false, reason: 'TELEGRAM_NOT_CONFIGURED', attempts: 0 };
  return dispatchToDestinations({
    text, parseMode: 'HTML', category: options.category || 'system',
    phase: options.phase || 'DESTINATION_TEST', forceDestination: true
  }, [destination], getBotToken());
}

async function sendDirectMessage(chatId, text, parseMode = 'HTML') {
  const token = getBotToken();
  if (!token || !chatId) return { delivered: false, reason: 'TELEGRAM_NOT_CONFIGURED', attempts: 0 };
  return sendTelegramRequest({ text, parseMode }, { id: 'bot-command', chatId: String(chatId) }, token);
}

async function initialize() {
  if (!getBotToken()) return false;
  const [targets, subscriberState] = await Promise.all([
    telegramDestinationService.list({ force: true }),
    readSubscriberDeliveryState()
  ]);
  hasActiveSubscriberTargets = hasAvailableSubscriberTargets(subscriberState);
  return Boolean(targets.some(destination => destination.enabled) || hasActiveSubscriberTargets);
}

async function refreshSubscriberAvailability() {
  const subscriberState = await readSubscriberDeliveryState();
  hasActiveSubscriberTargets = hasAvailableSubscriberTargets(subscriberState);
  return hasActiveSubscriberTargets;
}

function suppressChatFromRadarAlerts(chatId) {
  const normalizedChatId = String(chatId ?? '').trim().toLowerCase();
  if (normalizedChatId) {
    locallySuppressedChatIds.add(normalizedChatId);
    hasActiveSubscriberTargets = hasAvailableSubscriberTargets(cachedSubscriberDeliveryState);
  }
}

function enableChatForRadarAlerts(chatId) {
  const normalizedChatId = String(chatId ?? '').trim().toLowerCase();
  if (normalizedChatId) {
    locallySuppressedChatIds.delete(normalizedChatId);
    hasActiveSubscriberTargets = hasAvailableSubscriberTargets(cachedSubscriberDeliveryState);
  }
}

async function isChatReceivingRadarAlerts(chatId) {
  if (!getBotToken()) return false;
  const normalizedChatId = String(chatId ?? '').trim().toLowerCase();
  if (!normalizedChatId) return false;
  for (const category of RADAR_CATEGORIES) {
    const targets = await resolveTargets({ category });
    if (targets.some(target => String(target.chatId || '').trim().toLowerCase() === normalizedChatId)) return true;
  }
  return false;
}

// ── Notificações de Trade ──────────────────────────────

/**
 * Trade aberto pelo NEXUS
 */
export async function notifyTradeOpen({ symbol, type, entry, stopLoss, takeProfit, score, mode, visualReplaySvg }) {
  const emoji = type === 'LONG' ? '🟢' : '🔴';
  const modeTag = mode === 'TEST' ? ' <i>[SIMULAÇÃO]</i>' : '';

  const captionText = `${emoji} <b>NEXUS — Trade Aberto${modeTag}</b>\n\n` +
    `📌 <b>${symbol}</b> — ${type}\n` +
    `💰 Entrada: <code>${parseFloat(entry).toFixed(4)}</code>\n` +
    `🛡️ Stop Loss: <code>${parseFloat(stopLoss).toFixed(4)}</code>\n` +
    `🎯 Take Profit: <code>${parseFloat(takeProfit).toFixed(4)}</code>\n` +
    `⭐ Score: <b>${score}/100</b>\n` +
    `🕐 ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`;

  if (visualReplaySvg) {
    await sendDocument(visualReplaySvg, 'replay.svg', captionText, 'HTML', { category: 'trade_updates', phase: 'TRADE_OPEN' });
  } else {
    await sendMessage(captionText, 'HTML', { category: 'trade_updates', phase: 'TRADE_OPEN' });
  }
}

/**
 * Trade fechado
 */
export async function notifyTradeClose({ symbol, type, pnl, pnlReliable, pnlSource, entryPrice, closePrice, mode }) {
  const pnlValue = parseFloat(pnl);
  const confirmed = pnlReliable === true && Number.isFinite(pnlValue);
  const gross = pnlSource === 'BINANCE_EXIT_FILL_GROSS' && Number.isFinite(pnlValue);
  const emoji = confirmed ? (pnlValue >= 0 ? '✅' : '❌') : 'ℹ️';
  const pnlText = pnlValue >= 0 ? `+$${pnlValue.toFixed(2)}` : `-$${Math.abs(pnlValue).toFixed(2)}`;
  const result = confirmed ? `PnL: <b>${pnlText}</b>`
    : gross ? `PnL bruto da saída: <b>${pnlText}</b> (líquido não confirmado)` : 'PnL não confirmado';
  const exitPrice = Number(closePrice) > 0 && Number.isFinite(Number(closePrice)) ? Number(closePrice).toFixed(4) : 'não confirmado';
  const modeTag = mode === 'TEST' ? ' <i>[SIMULAÇÃO]</i>' : '';

  await sendMessage(
    `${emoji} <b>NEXUS — Trade Fechado${modeTag}</b>\n\n` +
    `📌 <b>${symbol}</b> — ${type}\n` +
    `📈 Entrada: <code>${parseFloat(entryPrice).toFixed(4)}</code>\n` +
    `📉 Fechamento: <code>${exitPrice}</code>\n` +
    `💵 ${result}\n` +
    `🕐 ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`,
    'HTML', { category: 'trade_updates', phase: 'TRADE_CLOSE' }
  );
}

/**
 * Breakeven movido
 */
export async function notifyBreakeven({ symbol, newStop }) {
  await sendMessage(
    `🛡️ <b>Breakeven Ativado — ${symbol}</b>\n\n` +
    `Stop movido para entrada: <code>${parseFloat(newStop).toFixed(4)}</code>\n` +
    `Posição protegida contra perda. 🔒`,
    'HTML', { category: 'trade_updates', phase: 'BREAKEVEN' }
  );
}

/**
 * Parcial (Take Profit Parcial)
 */
export async function notifyPartial({ symbol, amount, pnl }) {
  await sendMessage(
    `💰 <b>Parcial Realizada — ${symbol}</b>\n\n` +
    `Lucro capturado: <b>+$${parseFloat(pnl).toFixed(2)}</b>\n` +
    `Posição reduzida. 🛡️`,
    'HTML', { category: 'trade_updates', phase: 'PARTIAL_CLOSE' }
  );
}

/**
 * Trailing stop atualizado
 */
export async function notifyTrailingStop({ symbol, newStop, pnlR }) {
  await sendMessage(
    `👣 <b>Trailing Stop — ${symbol}</b>\n\n` +
    `Novo Stop: <code>${parseFloat(newStop).toFixed(4)}</code>\n` +
    `Lucro travado: <b>~${pnlR.toFixed(1)}R</b> ✅`,
    'HTML', { category: 'trade_updates', phase: 'TRAILING_STOP' }
  );
}

/**
 * Circuit Breaker ativado (Daily Loss Limit)
 */
export async function notifyCircuitBreaker({ dailyLoss, limitPct }) {
  await sendMessage(
    `🚨 <b>CIRCUIT BREAKER ATIVADO</b>\n\n` +
    `O NEXUS foi pausado automaticamente.\n\n` +
    `📉 Perda do dia: <b>$${Math.abs(dailyLoss).toFixed(2)}</b>\n` +
    `🔴 Limite configurado: <b>${limitPct}% da conta</b>\n\n` +
    `O bot retomará automaticamente amanhã às 00:00 UTC.\n` +
    `Para reativar manualmente, acesse o painel de configurações.`,
    'HTML', { category: 'system', phase: 'CIRCUIT_BREAKER' }
  );
}

/**
 * Erro crítico de execução
 */
export async function notifyError({ symbol, error }) {
  await sendMessage(
    `⚠️ <b>Erro Crítico — NEXUS</b>\n\n` +
    `Símbolo: <code>${symbol || 'N/A'}</code>\n` +
    `Erro: <code>${String(error).substring(0, 200)}</code>\n` +
    `🕐 ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`,
    'HTML', { category: 'system', phase: 'EXECUTION_ERROR' }
  );
}

/**
 * Sinal elite encontrado pelo scanner (sem trade — só alerta)
 */
export async function notifyEliteSignal({ symbol, type, score, entry, rr }) {
  const emoji = type === 'LONG' ? '📈' : '📉';
  await sendMessage(
    `${emoji} <b>Sinal Elite Detectado</b>\n\n` +
    `📌 <b>${symbol}</b> — ${type}\n` +
    `⭐ Score: <b>${score}/100</b>\n` +
    `💰 Entrada estimada: <code>${parseFloat(entry || 0).toFixed(4)}</code>\n` +
    `📊 R:R estimado: <b>${parseFloat(rr || 0).toFixed(2)}x</b>`,
    'HTML', { category: 'radar_signals', phase: 'ELITE_SIGNAL' }
  );
}

/**
 * Heartbeat diário (status do bot)
 */
export async function notifyDailyStatus({ tradesOpen, dailyPnl, nextScan }) {
  const pnlEmoji = dailyPnl >= 0 ? '📈' : '📉';
  await sendMessage(
    `🤖 <b>Status Diário — Nexus</b>\n\n` +
    `${pnlEmoji} PnL do dia: <b>${dailyPnl >= 0 ? '+' : ''}$${parseFloat(dailyPnl).toFixed(2)}</b>\n` +
    `📊 Posições abertas: <b>${tradesOpen}</b>\n` +
    `⏰ Próxima varredura: <b>${nextScan}</b>\n\n` +
    `<i>Nexus — Operacional ✅</i>`,
    'HTML', { category: 'system', phase: 'DAILY_STATUS' }
  );
}

export const telegramService = {
  notifyTradeOpen,
  notifyTradeClose,
  notifyPartial,
  notifyBreakeven,
  notifyTrailingStop,
  notifyCircuitBreaker,
  notifyError,
  notifyEliteSignal,
  notifyDailyStatus,
  isEnabled,
  initialize,
  sendMessage,
  sendMessageWithReceipt,
  sendProgressiveRadarMessage,
  sendDocumentWithReceipt,
  sendDocument,
  sendMessageToDestination,
  sendDirectMessage,
  isChatReceivingRadarAlerts,
  refreshSubscriberAvailability,
  suppressChatFromRadarAlerts,
  enableChatForRadarAlerts,
};
