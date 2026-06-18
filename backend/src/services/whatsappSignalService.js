import { User } from '../models/User.js';
import logger from '../utils/logger.js';

const DEFAULT_SETTINGS = Object.freeze({
  enabled: false,
  phone: '',
  minStage: 'ENTRY',
  minScore: 70,
  cooldownMinutes: 60,
  autoScan: {
    enabled: false,
    intervalMinutes: 30,
    market: 'spot',
    mode: 'safe',
    lastRunAt: null,
    nextRunAt: null
  }
});

const sentRecently = new Map();
const STAGE_RANK = {
  WATCHING: 0,
  SETUP: 1,
  ENTRY: 2,
  EXECUTABLE: 3
};

function clampNumber(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.round(number)));
}

export function normalizeWhatsappNumber(value = '') {
  const raw = String(value || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';

  const withCountry = digits.startsWith('55') ? digits : `55${digits}`;
  if (withCountry.length < 12 || withCountry.length > 14) return '';
  return `+${withCountry}`;
}

function sanitizeSettings(settings = {}) {
  const minStage = String(settings.minStage || DEFAULT_SETTINGS.minStage).toUpperCase();
  const autoScan = settings.autoScan || {};
  const autoScanMarket = String(autoScan.market || DEFAULT_SETTINGS.autoScan.market).toLowerCase();
  const autoScanMode = String(autoScan.mode || DEFAULT_SETTINGS.autoScan.mode).toLowerCase();
  return {
    enabled: settings.enabled === true,
    phone: normalizeWhatsappNumber(settings.phone || ''),
    minStage: minStage === 'EXECUTABLE' ? 'EXECUTABLE' : 'ENTRY',
    minScore: clampNumber(settings.minScore, DEFAULT_SETTINGS.minScore, 50, 95),
    cooldownMinutes: clampNumber(settings.cooldownMinutes, DEFAULT_SETTINGS.cooldownMinutes, 15, 1440),
    autoScan: {
      enabled: autoScan.enabled === true,
      intervalMinutes: clampNumber(autoScan.intervalMinutes, DEFAULT_SETTINGS.autoScan.intervalMinutes, 30, 720),
      market: autoScanMarket === 'futures' ? 'futures' : 'spot',
      mode: autoScanMode === 'aggressive' ? 'aggressive' : 'safe',
      lastRunAt: autoScan.lastRunAt || null,
      nextRunAt: autoScan.nextRunAt || null
    }
  };
}

function publicSettings(settings = {}) {
  const sanitized = sanitizeSettings(settings);
  return {
    ...sanitized,
    configured: Boolean(sanitized.phone),
    providerEnabled: isProviderEnabled()
  };
}

export async function getWhatsappAlertSettings(authUser = {}) {
  const user = await User.findOne({ email: authUser.email }).lean();
  if (!user) throw Object.assign(new Error('Usuario nao encontrado.'), { statusCode: 404 });
  return publicSettings(user.settings?.whatsappAlerts || DEFAULT_SETTINGS);
}

export async function updateWhatsappAlertSettings(authUser = {}, input = {}) {
  const user = await User.findOne({ email: authUser.email });
  if (!user) throw Object.assign(new Error('Usuario nao encontrado.'), { statusCode: 404 });

  const previous = sanitizeSettings(user.settings?.whatsappAlerts || DEFAULT_SETTINGS);
  const next = sanitizeSettings({
    ...DEFAULT_SETTINGS,
    ...(user.settings?.whatsappAlerts || {}),
    ...input
  });

  if (next.enabled && !next.phone) {
    throw Object.assign(new Error('Informe um WhatsApp valido para ativar os alertas.'), {
      statusCode: 400,
      code: 'INVALID_WHATSAPP_PHONE'
    });
  }

  if (next.autoScan.enabled) {
    if (next.autoScan.market === 'futures' && authUser.isAdmin !== true) {
      next.autoScan.market = 'spot';
    }
    const wasAutoScanEnabled = previous.autoScan.enabled === true;
    const intervalChanged = previous.autoScan.intervalMinutes !== next.autoScan.intervalMinutes;
    if (!wasAutoScanEnabled || intervalChanged || !next.autoScan.nextRunAt) {
      next.autoScan.nextRunAt = new Date(Date.now() + next.autoScan.intervalMinutes * 60 * 1000);
    }
  } else {
    next.autoScan.nextRunAt = null;
  }

  user.settings = {
    ...(user.settings || {}),
    whatsappAlerts: next
  };
  await user.save();
  return publicSettings(next);
}

export function isProviderEnabled() {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_WHATSAPP_FROM
  );
}

function numberOrNull(...values) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) return number;
  }
  return null;
}

function formatPrice(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return 'N/D';
  if (number >= 100) return number.toFixed(2);
  if (number >= 1) return number.toFixed(4);
  return number.toPrecision(6);
}

function getSignalDirection(signal = {}) {
  const text = String(signal.rawSignal || signal.signal || '').toUpperCase();
  if (text.includes('LONG')) return 'LONG';
  if (text.includes('SHORT')) return 'SHORT';
  return null;
}

function getSignalStage(signal = {}) {
  return String(signal.signalStage || '').toUpperCase();
}

export function isValidWhatsappEntrySignal(signal = {}, settings = DEFAULT_SETTINGS) {
  const direction = getSignalDirection(signal);
  if (!direction) return false;

  const stage = getSignalStage(signal);
  const requiredStage = String(settings.minStage || 'ENTRY').toUpperCase();
  if ((STAGE_RANK[stage] || 0) < (STAGE_RANK[requiredStage] || STAGE_RANK.ENTRY)) return false;

  const score = Number(signal.confidenceScore || signal.score100 || 0);
  if (!Number.isFinite(score) || score < Number(settings.minScore || DEFAULT_SETTINGS.minScore)) return false;

  const entry = numberOrNull(signal.entryPrice, signal.entry, signal.tradeStrategy?.plannedEntry);
  const stop = numberOrNull(signal.stopLoss, signal.tradeStrategy?.stopLoss);
  if (!entry || !stop) return false;

  if (signal.rawSignal === 'NO_TRADE' || signal.isExecutable === false && stage === 'EXECUTABLE') return false;
  if (signal.blockedByGuard === true && stage === 'EXECUTABLE') return false;

  return true;
}

function buildDedupKey(uid, signal = {}) {
  const direction = getSignalDirection(signal) || 'NA';
  const entry = formatPrice(numberOrNull(signal.entryPrice, signal.entry));
  return `${uid}:${signal.symbol}:${direction}:${entry}`;
}

function canSendNow(uid, signal, cooldownMinutes) {
  const key = buildDedupKey(uid, signal);
  const now = Date.now();
  const lastSentAt = sentRecently.get(key) || 0;
  if (now - lastSentAt < cooldownMinutes * 60_000) {
    return { allowed: false, reason: 'COOLDOWN_ACTIVE' };
  }
  sentRecently.set(key, now);
  return { allowed: true };
}

export function buildSignalWhatsappMessage(signal = {}) {
  const direction = getSignalDirection(signal) || 'SINAL';
  const entry = numberOrNull(signal.entryPrice, signal.entry, signal.tradeStrategy?.plannedEntry);
  const stop = numberOrNull(signal.stopLoss, signal.tradeStrategy?.stopLoss);
  const tp1 = numberOrNull(signal.takeProfit1, signal.tradeStrategy?.takeProfit);
  const tp2 = numberOrNull(signal.takeProfit2);
  const tp3 = numberOrNull(signal.takeProfit3);
  const stage = getSignalStage(signal) || 'ENTRY';
  const rr = signal.riskReward || signal.tradeStrategy?.riskReward || signal.executionQuality?.riskReward || null;
  const setup = signal.setupType || signal.setupQuality || signal.marketRegime?.dominantRegime || 'Setup tecnico';
  const invalidation = signal.entryConditions?.whenNotToEnter ||
    signal.noTradeReason ||
    signal.marketRegime?.executionPolicy?.requiredTrigger ||
    'Invalidar se perder a zona de stop ou cancelar a estrutura do setup.';

  return [
    `Alpha Spark - sinal ${direction}`,
    '',
    `Ativo: ${signal.symbol || 'N/D'}`,
    `Status: ${stage}`,
    `Setup: ${setup}`,
    `Score: ${Number(signal.confidenceScore || 0).toFixed(0)}/100`,
    '',
    `Entrada: ${formatPrice(entry)}`,
    `Stop loss: ${formatPrice(stop)}`,
    `TP1: ${formatPrice(tp1)}`,
    `TP2: ${formatPrice(tp2)}`,
    `TP3: ${formatPrice(tp3)}`,
    rr ? `R:R: ${rr}` : null,
    '',
    `Invalidacao: ${invalidation}`,
    '',
    'Uso informativo. Confirme liquidez, candle fechado e tamanho de risco antes de operar.'
  ].filter(Boolean).join('\n');
}

async function sendViaTwilioWhatsapp(to, body) {
  if (!isProviderEnabled()) {
    return { sent: false, reason: 'WHATSAPP_PROVIDER_DISABLED' };
  }

  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_WHATSAPP_FROM;
  const url = `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`;
  const payload = new URLSearchParams();
  payload.set('From', from.startsWith('whatsapp:') ? from : `whatsapp:${from}`);
  payload.set('To', `whatsapp:${to}`);
  payload.set('Body', body);

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: payload
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Twilio WhatsApp HTTP ${response.status}: ${text.slice(0, 300)}`);
  }

  const data = await response.json().catch(() => ({}));
  return { sent: true, provider: 'twilio', messageId: data.sid || null };
}

export async function notifyUserOfScanSignals(authUser = {}, signals = []) {
  if (!authUser?.email || !Array.isArray(signals) || signals.length === 0) {
    return { attempted: 0, sent: 0, skipped: 'NO_USER_OR_SIGNALS' };
  }

  const user = await User.findOne({ email: authUser.email }).lean();
  if (!user) return { attempted: 0, sent: 0, skipped: 'USER_NOT_FOUND' };

  const settings = sanitizeSettings(user.settings?.whatsappAlerts || DEFAULT_SETTINGS);
  if (!settings.enabled || !settings.phone) {
    return { attempted: 0, sent: 0, skipped: 'USER_WHATSAPP_DISABLED' };
  }

  const validSignals = signals.filter((signal) => isValidWhatsappEntrySignal(signal, settings));
  if (validSignals.length === 0) {
    return { attempted: 0, sent: 0, skipped: 'NO_VALID_ENTRY_SIGNAL' };
  }

  let sent = 0;
  const errors = [];
  for (const signal of validSignals) {
    const dedup = canSendNow(user.uid || String(user._id), signal, settings.cooldownMinutes);
    if (!dedup.allowed) continue;

    try {
      const result = await sendViaTwilioWhatsapp(settings.phone, buildSignalWhatsappMessage(signal));
      if (result.sent) sent += 1;
      else errors.push(result.reason);
    } catch (error) {
      errors.push(error.message);
      logger.error(`[WHATSAPP] Falha ao enviar alerta para ${user.email}: ${error.message}`);
    }
  }

  return {
    attempted: validSignals.length,
    sent,
    skipped: sent === 0 && errors.length ? errors[0] : null,
    errors
  };
}

export const whatsappSignalService = {
  getWhatsappAlertSettings,
  updateWhatsappAlertSettings,
  notifyUserOfScanSignals,
  isValidWhatsappEntrySignal,
  buildSignalWhatsappMessage,
  normalizeWhatsappNumber,
  isProviderEnabled
};
