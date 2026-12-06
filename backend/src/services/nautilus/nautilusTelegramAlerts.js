import logger from '../../utils/logger.js';
import { telegramService } from '../telegramService.js';

const delivered = new Map();
const DEDUP_TTL_MS = 24 * 60 * 60 * 1000;

const enabled = (env = process.env) => ['1', 'true', 'yes', 'on'].includes(String(env.NAUTILUS_TELEGRAM_ALERTS_ENABLED || '').toLowerCase());
const escapeHtml = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const finite = value => Number.isFinite(Number(value)) ? Number(value) : null;
const price = value => finite(value) === null ? 'N/D' : Number(value).toLocaleString('en-US', { maximumFractionDigits: 8, useGrouping: false });

function cleanup(now = Date.now()) {
  for (const [key, timestamp] of delivered) if (timestamp < now - DEDUP_TTL_MS) delivered.delete(key);
}

function signalKey(signal, phase) {
  return `${signal?.feedId || signal?.id || signal?.symbol || 'unknown'}:${signal?.generatedAt || signal?.decisionTimestamp || ''}:${phase}`;
}

function reserve(signal, phase, now = Date.now()) {
  cleanup(now);
  const key = signalKey(signal, phase);
  if (delivered.has(key)) return false;
  delivered.set(key, now);
  return true;
}

function takeProfits(signal) {
  return [signal?.takeProfit1, signal?.takeProfit2, signal?.takeProfit3]
    .filter(value => finite(value) !== null && Number(value) > 0)
    .map((value, index) => `TP${index + 1}: <code>${price(value)}</code>`)
    .join(' | ') || 'N/D';
}

export function formatAndrosNautilusSignalAlert(signal, nautilusState = 'DISABLED') {
  const direction = String(signal?.direction || signal?.rawSignal || signal?.signal || 'N/D').toUpperCase();
  const stateText = {
    PENDING: '⏳ aguardando simulação shadow',
    DISABLED: '⚪ auditor desligado por feature flag',
    UNAVAILABLE: '🟠 serviço indisponível; sinal Andros não foi bloqueado',
    REJECTED: '🔴 contrato rejeitado; nenhuma ordem simulada',
  }[nautilusState] || escapeHtml(nautilusState);
  return `🔬 <b>ANDROS × NAUTILUS — NOVO SINAL</b>\n\n` +
    `📌 <b>${escapeHtml(signal?.symbol || 'N/D')}</b> — <b>${escapeHtml(direction)}</b>\n` +
    `⭐ Score Andros: <b>${escapeHtml(signal?.score ?? signal?.confidenceScore ?? 'N/D')}</b>\n` +
    `💰 Entrada Andros: <code>${price(signal?.entry ?? signal?.entryPrice)}</code>\n` +
    `🛡️ Stop Andros: <code>${price(signal?.stopLoss)}</code>\n` +
    `🎯 ${takeProfits(signal)}\n\n` +
    `<b>Nautilus:</b> ${stateText}\n` +
    `<i>O Nautilus não cria direção nem altera o plano; ele audita a execução do mesmo sinal.</i>`;
}

export function formatAndrosNautilusResultAlert(signal, result, comparison = {}) {
  const reasons = Array.isArray(comparison.reasonCodes) ? comparison.reasonCodes.join(', ') : 'N/D';
  const status = result?.status === 'COMPLETED' ? '✅ concluído' : `🟠 ${escapeHtml(result?.status || 'indisponível')}`;
  return `📊 <b>ANDROS × NAUTILUS — RESULTADO</b>\n\n` +
    `📌 <b>${escapeHtml(signal?.symbol || 'N/D')}</b> — ${escapeHtml(signal?.direction || signal?.rawSignal || 'N/D')}\n` +
    `<b>Andros:</b> entrada <code>${price(signal?.entry ?? signal?.entryPrice)}</code>, stop <code>${price(signal?.stopLoss)}</code>\n` +
    `<b>Nautilus:</b> ${status}\n` +
    `Fill médio: <code>${price(result?.averageFillPrice)}</code> | Saída: <code>${price(result?.exitPrice)}</code>\n` +
    `Taxas: <code>${price(result?.fees)}</code> | Slippage: <code>${price(result?.slippage)}</code>\n` +
    `PnL líquido: <b>${price(result?.netPnl)}</b> (${price(result?.pnlR)}R)\n` +
    `Motivo da saída: <b>${escapeHtml(result?.exitReason || 'N/D')}</b>\n` +
    `Comparação: <code>${escapeHtml(reasons)}</code>\n` +
    `<i>Resultado shadow/backtest; nenhuma ordem real foi enviada.</i>`;
}

export async function notifyExecutableSignalComparison(signal, options = {}) {
  const env = options.env || process.env;
  if (!enabled(env)) return { sent: false, reason: 'NAUTILUS_TELEGRAM_ALERTS_DISABLED' };
  const telegramConfigured = options.telegramConfigured ?? telegramService.isEnabled();
  if (!options.sendMessage && !telegramConfigured) return { sent: false, reason: 'TELEGRAM_NOT_CONFIGURED' };
  if (!reserve(signal, 'signal', options.now)) return { sent: false, duplicate: true, reason: 'DUPLICATE_ALERT' };
  const nautilusState = options.nautilusState || (String(env.NAUTILUS_ENABLED).toLowerCase() === 'true' && env.NAUTILUS_MODE === 'shadow' ? 'PENDING' : 'DISABLED');
  try {
    await (options.sendMessage || telegramService.sendMessage)(formatAndrosNautilusSignalAlert(signal, nautilusState));
    return { sent: true, nautilusState };
  } catch (error) {
    logger.warn(`[NAUTILUS-TELEGRAM] Falha assíncrona no alerta do sinal ${signal?.feedId || signal?.symbol || 'N/D'}: ${error.message}`);
    return { sent: false, reason: 'TELEGRAM_UNAVAILABLE' };
  }
}

export async function notifyNautilusComparisonResult(signal, result, comparison, options = {}) {
  const env = options.env || process.env;
  if (!enabled(env)) return { sent: false, reason: 'NAUTILUS_TELEGRAM_ALERTS_DISABLED' };
  const telegramConfigured = options.telegramConfigured ?? telegramService.isEnabled();
  if (!options.sendMessage && !telegramConfigured) return { sent: false, reason: 'TELEGRAM_NOT_CONFIGURED' };
  if (!reserve(signal, `result:${result?.runId || result?.dataHash || 'unknown'}`, options.now)) return { sent: false, duplicate: true, reason: 'DUPLICATE_ALERT' };
  try {
    await (options.sendMessage || telegramService.sendMessage)(formatAndrosNautilusResultAlert(signal, result, comparison));
    return { sent: true };
  } catch (error) {
    logger.warn(`[NAUTILUS-TELEGRAM] Falha assíncrona no resultado ${result?.runId || 'N/D'}: ${error.message}`);
    return { sent: false, reason: 'TELEGRAM_UNAVAILABLE' };
  }
}

export function resetNautilusTelegramDeduplication() {
  delivered.clear();
}
