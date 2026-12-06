import fs from 'fs';
import path from 'path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'url';
import logger from '../utils/logger.js';
import { telegramService } from './telegramService.js';
import { exchange } from './exchange.js';
import { translateDecisionReason } from './scanner/reasonTranslator.js';
import { isObservationOnly } from './exchange/observationExecutionLock.js';
import { isRadarObservationChartArtifact } from './analysis/radarObservationChart.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const DELIVERY_PATH = path.join(DATA_DIR, 'signal_telegram_deliveries.jsonl');
const QUEUED_TTL_MS = 5 * 60 * 1000;
const FAILED_RETRY_COOLDOWN_MS = 10 * 60 * 1000;
const RADAR_PRICE_REFRESH_TIMEOUT_MS = 1200;
const DEFAULT_RADAR_WATCH_UPDATE_DELAY_MINUTES = 30;
const DEFAULT_RADAR_WATCH_UPDATE_MAX_AGE_MINUTES = 90;
const DEFAULT_RADAR_WATCH_UPDATE_BATCH_SIZE = 6;
const DEFAULT_RADAR_WATCH_SUMMARY_BATCH_SIZE = 10;
const IMPERATIVE_EXECUTION_ACTION = /\b(?:executar agora|entre agora|abrir ordem|compre agora|venda agora|entrada liberada|execute now|enter now|open order|buy now|sell now|entry allowed|entry enabled)\b/i;

function flagEnabled(value, fallback = true) {
  if (value == null || String(value).trim() === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

function finite(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function price(value) {
  const parsed = finite(value);
  return parsed != null && parsed > 0
    ? parsed.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 8 })
    : 'N/D';
}

function percent(value) {
  const parsed = finite(value);
  return parsed != null ? `${parsed.toFixed(2)}x` : 'N/D';
}

function signedPercent(value) {
  const parsed = finite(value);
  if (parsed == null) return 'N/D';
  if (Math.abs(parsed) < 0.005) return '0,00%';
  return `${parsed > 0 ? '+' : ''}${parsed.toFixed(2).replace('.', ',')}%`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function directionOf(signal = {}) {
  const direction = String(signal.direction || signal.officialDirection || signal.signal || signal.rawSignal || '').toUpperCase();
  return direction === 'LONG' || direction === 'SHORT' ? direction : 'N/D';
}

function observedDirectionOf(signal = {}) {
  const direction = String(
    signal.radarObservation?.direction ||
    signal.observationDirection ||
    ''
  ).toUpperCase();
  return direction === 'LONG' || direction === 'SHORT' ? direction : 'N/D';
}

function directionPresentation(signal = {}) {
  const official = directionOf(signal);
  if (official !== 'N/D') {
    return { label: `Cenário técnico acompanhado: ${official}`, direction: official, provisional: false };
  }
  const observed = observedDirectionOf(signal);
  if (observed !== 'N/D') {
    return { label: `Viés inicial observado: ${observed}`, direction: observed, provisional: true };
  }
  return { label: 'Direção ainda indefinida — o Radar não favorece LONG nem SHORT agora.', direction: 'N/D', provisional: true };
}

function formatObservedAt(value) {
  const date = new Date(value || Date.now());
  if (!Number.isFinite(date.getTime())) return 'horário indisponível';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  }).format(date);
}

function formatElapsed(value) {
  const milliseconds = Math.max(0, Number(value) || 0);
  const totalMinutes = Math.round(milliseconds / 60000);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? `${hours}h ${minutes}min` : `${hours}h`;
}

function getBoundedMinutes(value, fallback, { min = 1, max = 24 * 60 } = {}) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.max(min, Math.min(max, Math.round(parsed)));
}

function getRadarWatchUpdateDelayMs(env = process.env) {
  return getBoundedMinutes(
    env.NEXUS_TELEGRAM_RADAR_WATCH_UPDATE_DELAY_MINUTES,
    DEFAULT_RADAR_WATCH_UPDATE_DELAY_MINUTES,
    { min: 5, max: 12 * 60 }
  ) * 60 * 1000;
}

function getRadarWatchUpdateMaxAgeMs(env = process.env) {
  return getBoundedMinutes(
    env.NEXUS_TELEGRAM_RADAR_WATCH_UPDATE_MAX_AGE_MINUTES,
    DEFAULT_RADAR_WATCH_UPDATE_MAX_AGE_MINUTES,
    { min: DEFAULT_RADAR_WATCH_UPDATE_DELAY_MINUTES, max: 24 * 60 }
  ) * 60 * 1000;
}

function getRadarWatchUpdateBatchSize(env = process.env) {
  return getBoundedMinutes(
    env.NEXUS_TELEGRAM_RADAR_WATCH_UPDATE_BATCH_SIZE,
    DEFAULT_RADAR_WATCH_UPDATE_BATCH_SIZE,
    { min: 1, max: 20 }
  );
}

function observationReasons(signal = {}) {
  const candidates = [
    signal.executionPlan?.displayReasons,
    signal.displayReasons,
    signal.radarObservation?.displayReasons,
    signal.radarObservation?.reasons,
    signal.executionPlan?.reasons,
    signal.reasons
  ];
  const labels = [];
  const seen = new Set();
  for (const group of candidates) {
    for (const item of Array.isArray(group) ? group : [group]) {
      const raw = typeof item === 'object' ? (item?.label || item?.reason || item?.code) : item;
      const label = String(raw || '').trim();
      if (!label) continue;
      const humanized = typeof item === 'object' && item?.label
        ? label
        : translateDecisionReason(label);
      if (!humanized || seen.has(humanized)) continue;
      const bounded = boundedText(humanized, 180);
      seen.add(bounded);
      labels.push(bounded);
      if (labels.length >= 5) return labels;
    }
  }
  return labels;
}

function nextObservationAction(signal = {}) {
  const action = String(
    signal.executionPlan?.nextAction ||
    signal.nextAction ||
    signal.entryTiming?.presentation?.nextAction ||
    'Aguardar confirmação por candle fechado, estrutura e risco/retorno válidos.'
  ).trim();
  if (IMPERATIVE_EXECUTION_ACTION.test(action)) {
    return 'Aguardar um aviso separado de entrada liberada pelo plano oficial; este alerta não autoriza operação.';
  }
  return action;
}

function radarObservationDirectionLine(signal, fallback) {
  const official = directionOf(signal);
  const observed = observedDirectionOf(signal);
  if (official !== 'N/D' && observed !== 'N/D' && official !== observed) {
    return `⚠️ Divergência direcional: análise oficial ${official}; hipótese observacional do Radar ${observed}.`;
  }
  if (official !== 'N/D' && official === observed) return `Análise oficial e hipótese observacional alinhadas: ${official}.`;
  return observed !== 'N/D' ? `Hipótese observacional do Radar: ${observed}.` : fallback;
}

function boundedText(value, maxLength = 180) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 3)}...` : text;
}

function observationSetupLabel(signal = {}) {
  const raw = String(signal.tradeContext?.tradeType || signal.setupType || signal.executionPlan?.tradeContext?.tradeType || '').toUpperCase();
  if (/PULLBACK|RETEST/.test(raw)) return 'Pullback';
  if (/REVERS|SWEEP/.test(raw)) return 'Reversão';
  if (/CONTINU|TREND/.test(raw)) return 'Continuação';
  if (/BREAKOUT|BREAK/.test(raw)) return 'Rompimento';
  if (/COMPRESS|SQUEEZE/.test(raw)) return 'Compressão';
  if (/OTHER|OTHERS|UNKNOWN|GENERIC/.test(raw)) return 'Outro tipo (sem classificação)';
  return raw ? boundedText(translateDecisionReason(raw), 60) : 'Em identificação';
}

function observationMarketLabel(value) {
  const normalized = String(value || '').toLowerCase();
  if (normalized === 'spot') return 'Spot';
  if (normalized === 'futures') return 'Futuros';
  return boundedText(value || 'N/D', 24);
}

function observationStateLabel(signal = {}) {
  const state = String(signal.watcherState || signal.executionPlan?.state || '').toUpperCase();
  const labels = {
    WATCHING: 'Em observação',
    WAIT_ACCEPTANCE: 'Aguardando confirmação',
    WAIT_TRIGGER: 'Aguardando gatilho',
    WAIT_PULLBACK: 'Aguardando pullback',
    SETUP_FORMING: 'Setup em formação',
    READY_TO_EXECUTE: 'Aguardando liberação oficial',
    SCOUT_READY: 'Aguardando validação oficial',
    INVALIDATED: 'Hipótese invalidada',
    EXPIRED: 'Observação expirada'
  };
  return labels[state] || boundedText(translateDecisionReason(signal.executionPlan?.stateLabel || signal.qualityLabel || 'Em observação'), 80);
}

function observationBlockers(signal = {}) {
  const groups = [signal.executionPlan?.blockers, signal.executionPlan?.reasons, signal.executionBlockers];
  const values = [];
  const seen = new Set();
  for (const group of groups) {
    for (const item of Array.isArray(group) ? group : [group]) {
      const raw = item && typeof item === 'object' ? (item.label || item.reason || item.code) : item;
      if (!raw) continue;
      const label = boundedText(item && typeof item === 'object' && item.label ? raw : translateDecisionReason(raw), 150);
      if (!label || seen.has(label)) continue;
      seen.add(label);
      values.push(label);
      if (values.length >= 4) return values;
    }
  }
  return values;
}

function formatObservationPriceChange(signal = {}) {
  const value = finite(signal.change24h);
  return value == null ? null : signedPercent(value);
}

function formatObservationVolume(signal = {}) {
  const value = finite(signal.volume24h);
  return value != null && value > 0
    ? value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
    : null;
}

function observationTimeframeConsensus(signal = {}) {
  const values = signal.timeframeConsensus;
  if (!values || typeof values !== 'object' || Array.isArray(values)) return null;
  const names = [['m5', '5m'], ['m15', '15m'], ['h1', '1h'], ['h4', '4h'], ['daily', '1d'], ['weekly', '1w']];
  const rows = names
    .map(([key, label]) => [label, values[key]])
    .filter(([, value]) => typeof value === 'string' && value.trim() && !/^(N\/D|UNKNOWN)$/i.test(value));
  return rows.length ? rows.map(([label, value]) => `${label}: ${boundedText(value, 20)}`).join(' | ') : null;
}

async function refreshRadarObservationPrice(signal = {}, {
  refreshTicker = exchange.fetchTicker.bind(exchange),
  timeoutMs = RADAR_PRICE_REFRESH_TIMEOUT_MS
} = {}) {
  const symbol = String(signal.symbol || '').trim();
  if (!symbol) return signal;
  const exchangeName = String(signal.exchangeSource || signal.exchange || 'binance').toLowerCase();
  const marketType = String(signal.marketType || 'futures').toLowerCase();
  try {
    const ticker = await Promise.race([
      refreshTicker(symbol, exchangeName, marketType),
      new Promise(resolve => setTimeout(() => resolve(null), timeoutMs))
    ]);
    const livePrice = finite(ticker?.last ?? ticker?.close ?? ticker?.bid ?? ticker?.ask);
    if (!(livePrice > 0)) return signal;
    return {
      ...signal,
      livePrice,
      livePriceAt: new Date().toISOString(),
      livePriceSource: 'PUBLIC_TICKER'
    };
  } catch (error) {
    logger.warn(`[SIGNAL-TELEGRAM] Cotação ao vivo indisponível para ${symbol}; alerta usará o preço observado: ${error.message}`);
    return signal;
  }
}

function planLevels(signal = {}) {
  const levels = signal.executionPlan?.levels || {};
  const entry = finite(signal.entryPrice ?? signal.entry ?? signal.tradeStrategy?.plannedEntry ?? signal.tradeStrategy?.entry ?? levels.entry);
  const low = finite(signal.entryLow ?? signal.entryRange?.low ?? signal.executionContract?.entryLow ?? signal.executionContract?.entryRange?.low ?? levels.entryLow ?? levels.entryRange?.low) ?? entry;
  const high = finite(signal.entryHigh ?? signal.entryRange?.high ?? signal.executionContract?.entryHigh ?? signal.executionContract?.entryRange?.high ?? levels.entryHigh ?? levels.entryRange?.high) ?? entry;
  return {
    entry,
    low: low != null && high != null ? Math.min(low, high) : entry,
    high: low != null && high != null ? Math.max(low, high) : entry,
    stopLoss: finite(signal.stopLoss ?? signal.tradeStrategy?.stopLoss ?? levels.stopLoss ?? levels.stop),
    takeProfit1: finite(signal.takeProfit1 ?? signal.takeProfit ?? signal.tradeStrategy?.takeProfit ?? levels.takeProfit1),
    takeProfit2: finite(signal.takeProfit2 ?? signal.tradeStrategy?.takeProfit2 ?? levels.takeProfit2),
    takeProfit3: finite(signal.takeProfit3 ?? signal.tradeStrategy?.takeProfit3 ?? levels.takeProfit3),
    riskReward: finite(signal.riskReward ?? signal.tradeStrategy?.riskReward ?? signal.executionContract?.riskReward)
  };
}

function signalIdentity(signal = {}) {
  return String(
    signal.deliveryIdentity ||
    signal.opportunityId ||
    signal.executionPlan?.opportunityId ||
    signal.planId ||
    signal.executionPlan?.id ||
    signal.executionContract?.feedId ||
    signal.signalId ||
    `${signal.symbol || 'unknown'}:${directionOf(signal)}:${signal.executionContract?.lockedAt || signal.timestamp || ''}`
  );
}

function deliveryKey(phase, signal = {}) {
  return `${phase}:${signalIdentity(signal)}`;
}

function ensureDeliveryFile(filePath = DELIVERY_PATH) {
  const directory = path.dirname(filePath);
  if (!fs.existsSync(directory)) fs.mkdirSync(directory, { recursive: true });
}

function readDeliveries(filePath = DELIVERY_PATH) {
  try {
    if (!fs.existsSync(filePath)) return [];
    return fs.readFileSync(filePath, 'utf8')
      .split(/\r?\n/)
      .filter(Boolean)
      .flatMap(line => {
        try {
          return [JSON.parse(line)];
        } catch {
          return [];
        }
      });
  } catch (error) {
    logger.warn(`[SIGNAL-TELEGRAM] Falha ao ler entregas: ${error.message}`);
    return [];
  }
}

function appendDelivery(event, filePath = DELIVERY_PATH) {
  try {
    ensureDeliveryFile(filePath);
    fs.appendFileSync(filePath, `${JSON.stringify(event)}\n`, 'utf8');
    return true;
  } catch (error) {
    logger.warn(`[SIGNAL-TELEGRAM] Falha ao registrar entrega: ${error.message}`);
    return false;
  }
}

function lastDelivery(deliveries, key) {
  for (let index = deliveries.length - 1; index >= 0; index -= 1) {
    if (deliveries[index]?.deliveryKey === key) return deliveries[index];
  }
  return null;
}

function shouldSuppress(last, now) {
  if (!last) return false;
  const age = Math.max(0, now - Number(last.at || 0));
  if (last.status === 'SENT') return true;
  if (last.status === 'QUEUED' && age < QUEUED_TTL_MS) return true;
  return last.status === 'FAILED' && age < FAILED_RETRY_COOLDOWN_MS;
}

function baseEvent({ phase, signal, status, reason = null, receipt = null, now }) {
  const levels = planLevels(signal);
  const observedPrice = finite(signal?.price ?? signal?.currentPrice ?? signal?.lastPrice);
  const livePrice = finite(signal?.livePrice);
  const referencePrice = finite(signal?.referencePrice) ?? livePrice ?? observedPrice;
  const referencePriceAt = signal?.referencePriceAt || (livePrice != null ? signal?.livePriceAt : null) || signal?.observedAt || null;
  const scenarioDirection = directionPresentation(signal).direction;
  const rawPlanDirection = String(signal?.executionPlan?.direction || '').toUpperCase();
  const planDirection = ['LONG', 'SHORT'].includes(rawPlanDirection) ? rawPlanDirection : null;
  const anyConfirmed = status === 'SENT' || (Array.isArray(receipt?.destinations) && receipt.destinations.some(item => item?.delivered === true));
  const event = {
    version: 'signal-telegram-delivery-v1',
    deliveryKey: deliveryKey(phase, signal),
    phase,
    status,
    at: now,
    symbol: signal?.symbol || null,
    marketType: String(signal?.marketType || '').toLowerCase() || null,
    exchange: String(signal?.exchangeSource || signal?.exchange || '').toLowerCase() || null,
    timeframe: signal?.decisionTimeframe || signal?.executionTF || signal?.timeframe || null,
    direction: directionOf(signal),
    observationDirection: observedDirectionOf(signal),
    scenarioDirection,
    planDirection,
    communicatedDirection: phase === 'RADAR_WATCH' && anyConfirmed && ['LONG', 'SHORT'].includes(scenarioDirection)
      ? scenarioDirection : null,
    signalIdentity: signalIdentity(signal),
    opportunityId: signal?.opportunityId || signal?.executionPlan?.opportunityId || null,
    signalId: signal?.signalId || null,
    planId: signal?.planId || signal?.executionPlan?.id || null,
    entryLow: levels.low,
    entryHigh: levels.high,
    stopLoss: levels.stopLoss,
    takeProfit1: levels.takeProfit1,
    observedPrice,
    observedAt: signal?.observedAt || signal?.detectedAt || null,
    livePrice,
    livePriceAt: signal?.livePriceAt || null,
    referencePrice,
    referencePriceAt,
    originalAlertAt: signal?.originalAlertAt || null,
    originalAlertMessageId: signal?.originalAlertMessageId ?? null,
    currentPrice: finite(signal?.currentPrice),
    rawPriceChangePct: finite(signal?.rawPriceChangePct),
    movementAlignment: signal?.movementAlignment || null,
    reason,
    messageId: receipt?.messageId ?? null,
    attempts: receipt?.attempts ?? null
  };
  if (Number.isSafeInteger(receipt?.messageSentAt) && receipt.messageSentAt > 0) {
    event.deliveryReceipts = [{ destinationId: 'legacy-env', messageId: receipt.messageId ?? null, messageSentAt: receipt.messageSentAt }];
  } else if (Array.isArray(receipt?.destinations)) {
    event.deliveryReceipts = receipt.destinations.filter(item => item?.delivered === true &&
      Number.isSafeInteger(item.messageSentAt) && item.messageSentAt > 0).map(item => ({
      destinationId: String(item.destinationId || '').slice(0, 100),
      messageId: item.messageId ?? null, messageSentAt: item.messageSentAt
    }));
  }
  if (Array.isArray(signal?.summaryUpdateKeys)) event.summaryUpdateKeys = [...signal.summaryUpdateKeys];
  if (signal?.summaryCounts && typeof signal.summaryCounts === 'object') event.summaryCounts = { ...signal.summaryCounts };
  if (signal?.summaryWindowStartAt != null) event.summaryWindowStartAt = signal.summaryWindowStartAt;
  if (signal?.summaryWindowEndAt != null) event.summaryWindowEndAt = signal.summaryWindowEndAt;
  return event;
}

export function formatRadarObservationAlert(signal = {}) {
  const timeframe = boundedText(signal.decisionTimeframe || signal.executionTF || signal.timeframe || 'N/D', 16);
  const direction = directionPresentation(signal);
  const reasons = observationReasons(signal);
  const observedPrice = signal.price ?? signal.currentPrice ?? signal.lastPrice;
  const blockers = observationBlockers(signal);
  const exchange = boundedText(signal.exchangeSource || signal.exchange || 'N/D', 24);
  const marketType = observationMarketLabel(signal.marketType);
  const setupLabel = observationSetupLabel(signal);
  const stateLabel = observationStateLabel(signal);
  const radarScore = finite(signal.radarObservation?.score ?? signal.radarScore ?? signal.radarTrackingScore ?? signal.score100);
  const qualityScore = finite(signal.opportunityQuality?.score ?? signal.qualityScore);
  const regime = signal.marketRegime?.dominantRegime || signal.marketRegime?.label || signal.dominantRegime || null;
  const movement = formatObservationPriceChange(signal);
  const volume = formatObservationVolume(signal);
  const openInterest = finite(signal.derivativesSnapshot?.openInterestUsd ?? signal.derivativesSnapshot?.openInterest);
  const openInterestChange = finite(signal.derivativesSnapshot?.oiChangePct);
  const timeframeConsensus = observationTimeframeConsensus(signal);
  const invalidation = finite(signal.executionPlan?.levels?.invalidation ?? signal.invalidation);
  const reasonBlock = reasons.length > 0
    ? `\n🔍 <b>O que chamou atenção</b>\n${reasons.map(reason => `• ${escapeHtml(reason)}`).join('\n')}\n`
    : '';
  const livePriceBlock = finite(signal.livePrice) > 0
    ? `💱 Cotação conferida no envio: <code>${price(signal.livePrice)}</code> (${formatObservedAt(signal.livePriceAt)})\n`
    : '';
  const provisionalTag = direction.provisional && direction.direction !== 'N/D'
    ? ' <i>(ainda sem confirmação de entrada)</i>'
    : '';
  return `🔎 <b>ANDROS — ATIVO EM OBSERVAÇÃO</b>\n\n` +
    `📌 <b>${escapeHtml(boundedText(signal.symbol || 'Ativo', 80))}</b>\n` +
    `Mercado: ${escapeHtml(exchange)} ${escapeHtml(marketType)} · Contexto: ${escapeHtml(timeframe)}\n` +
    `Tipo: <b>${escapeHtml(setupLabel)}</b> · Estado: ${escapeHtml(stateLabel)}\n` +
    `📍 <b>${escapeHtml(direction.label)}</b>${provisionalTag}\n` +
    `${escapeHtml(radarObservationDirectionLine(signal, direction.label))}\n` +
    `Preço no momento da observação: <code>${price(observedPrice)}</code> (${formatObservedAt(signal.observedAt)})\n` +
    livePriceBlock +
    (movement ? `Variação 24h informada: <b>${escapeHtml(movement)}</b>\n` : '') +
    (radarScore != null ? `Pontuação do Radar: <b>${Math.round(radarScore)}/100</b> (priorização, não probabilidade)\n` : '') +
    (qualityScore != null ? `Qualidade observada: <b>${Math.round(qualityScore)}/100</b>\n` : '') +
    (regime ? `Regime de mercado: ${escapeHtml(boundedText(translateDecisionReason(regime), 120))}\n` : '') +
    (volume ? `Volume 24h (moeda de cotação): <b>${escapeHtml(volume)}</b>\n` : '') +
    (openInterest != null ? `Open interest informado: <b>${price(openInterest)}</b>${openInterestChange != null ? ` · variação ${escapeHtml(signedPercent(openInterestChange))}` : ''}\n` : '') +
    (timeframeConsensus ? `Confluência entre períodos: ${escapeHtml(timeframeConsensus)}\n` : '') +
    reasonBlock +
    (blockers.length ? `🚧 <b>Pendências/bloqueios</b>\n${blockers.map(item => `• ${escapeHtml(item)}`).join('\n')}\n\n` : '') +
    `⏳ <b>O que aguardar</b>\n${escapeHtml(boundedText(nextObservationAction(signal), 260))}\n` +
    (invalidation != null ? `Invalidação da hipótese (não é stop): <code>${price(invalidation)}</code>\n` : '') +
    `\n<b>Ainda não é uma entrada.</b> Este aviso não libera entrada. Aguarde confirmação e eventual aviso separado do plano oficial; não persiga o preço.`;
}

export function formatRadarObservationCaption(signal = {}) {
  const direction = directionPresentation(signal);
  const observedPrice = signal.price ?? signal.currentPrice ?? signal.lastPrice;
  const reasons = observationReasons(signal).slice(0, 2);
  const blockers = observationBlockers(signal).slice(0, 2);
  const nextAction = boundedText(nextObservationAction(signal), 110);
  const directionLine = radarObservationDirectionLine(signal, direction.label);
  const score = finite(signal.radarObservation?.score ?? signal.radarScore ?? signal.radarTrackingScore ?? signal.score100);
  const quality = finite(signal.opportunityQuality?.score ?? signal.qualityScore);
  const movement = formatObservationPriceChange(signal);
  const volume = formatObservationVolume(signal);
  const livePrice = finite(signal.livePrice);
  const regime = signal.marketRegime?.dominantRegime || signal.marketRegime?.label || signal.dominantRegime || null;
  const openInterest = finite(signal.derivativesSnapshot?.openInterestUsd ?? signal.derivativesSnapshot?.openInterest);
  const openInterestChange = finite(signal.derivativesSnapshot?.oiChangePct);
  const timeframeConsensus = observationTimeframeConsensus(signal);
  const requiredParts = [
    '🔎 <b>ANDROS — OBSERVAÇÃO, NÃO ENTRADA</b>',
    `📌 <b>${escapeHtml(boundedText(signal.symbol || 'Ativo', 48))}</b> · ${escapeHtml(boundedText(signal.exchangeSource || signal.exchange || 'N/D', 16))} · ${escapeHtml(observationMarketLabel(signal.marketType))} · ${escapeHtml(boundedText(signal.decisionTimeframe || signal.executionTF || signal.timeframe || 'N/D', 12))}`,
    `📍 ${escapeHtml(directionLine)} · Preço observado <code>${price(observedPrice)}</code>`,
    ...(livePrice > 0 ? [`💱 Cotação conferida ao enviar: <code>${price(livePrice)}</code> (${formatObservedAt(signal.livePriceAt)})`] : []),
    `Tipo: <b>${escapeHtml(observationSetupLabel(signal))}</b> · Estado: ${escapeHtml(observationStateLabel(signal))}`,
    `Radar ${score == null ? 'score N/D' : `score ${Math.round(score)}/100`} · Qualidade ${quality == null ? 'N/D' : `${Math.round(quality)}/100`}${movement ? ` · 24h ${escapeHtml(movement)}` : ''}${volume ? ` · Volume 24h ${escapeHtml(volume)}` : ''}`,
    `Aguardar: ${escapeHtml(nextAction)}`
  ];
  const optionalParts = [
    ...(regime ? [`Regime de mercado: ${escapeHtml(boundedText(translateDecisionReason(regime), 90))}`] : []),
    ...(openInterest != null ? [`Interesse em aberto (OI): <code>${openInterest.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</code>${openInterestChange != null ? ` · variação ${escapeHtml(signedPercent(openInterestChange))}` : ''}`] : []),
    ...(timeframeConsensus ? [`Confluência entre períodos: ${escapeHtml(timeframeConsensus)}`] : []),
    ...(reasons.length ? [`Fatores: ${reasons.map(item => escapeHtml(boundedText(item, 72))).join(' | ')}`] : []),
    ...(blockers.length ? [`Pendências: ${blockers.map(item => escapeHtml(boundedText(item, 72))).join(' | ')}`] : [])
  ];
  const footer = '<i>Seta do gráfico é ilustrativa; não representa alvo, gatilho nem autorização.</i>';
  const parts = [...requiredParts];
  let length = parts.reduce((total, part) => total + part.length, parts.length - 1);
  for (const part of optionalParts) {
    const additionalLength = part.length + (parts.length ? 1 : 0);
    if (length + additionalLength + footer.length + 1 <= 1024) {
      parts.push(part);
      length += additionalLength;
    }
  }
  return [...parts, footer].join('\n');
}

function describeObservationMovement(referencePrice, currentPrice, direction) {
  const reference = finite(referencePrice);
  const current = finite(currentPrice);
  if (!(reference > 0) || !(current > 0)) {
    return { rawPriceChangePct: null, arrow: '•', alignment: 'UNKNOWN', label: 'Não foi possível comparar a cotação com o aviso original.' };
  }
  const rawPriceChangePct = ((current - reference) / reference) * 100;
  if (Math.abs(rawPriceChangePct) < 0.005) {
    return { rawPriceChangePct, arrow: '→', alignment: 'NEUTRAL', label: 'O preço permanece praticamente no mesmo ponto do aviso.' };
  }
  const normalizedDirection = String(direction || '').toUpperCase();
  if (normalizedDirection !== 'LONG' && normalizedDirection !== 'SHORT') {
    return { rawPriceChangePct, arrow: rawPriceChangePct > 0 ? '↑' : '↓', alignment: 'UNKNOWN', label: 'O aviso anterior não tinha direção definida; a variação não é classificada como favorável ou contrária.' };
  }
  const aligned = (normalizedDirection === 'LONG' && rawPriceChangePct > 0) ||
    (normalizedDirection === 'SHORT' && rawPriceChangePct < 0);
  return {
    rawPriceChangePct,
    arrow: rawPriceChangePct > 0 ? '↑' : '↓',
    alignment: aligned ? 'ALIGNED' : 'CONTRARY',
    label: aligned
      ? `Movimento até aqui a favor do cenário ${normalizedDirection} observado no aviso.`
      : `Movimento até aqui contrário ao cenário ${normalizedDirection} observado no aviso.`
  };
}

export function formatRadarObservationUpdateAlert(signal = {}) {
  const direction = directionPresentation(signal);
  const referencePrice = finite(signal.referencePrice ?? signal.price ?? signal.observedPrice);
  const currentPrice = finite(signal.currentPrice ?? signal.livePrice);
  const movement = describeObservationMovement(referencePrice, currentPrice, direction.direction);
  const originalAlertAt = new Date(signal.originalAlertAt || 0).getTime();
  const currentPriceAt = new Date(signal.currentPriceAt || Date.now()).getTime();
  const elapsed = Number.isFinite(originalAlertAt) && Number.isFinite(currentPriceAt)
    ? formatElapsed(currentPriceAt - originalAlertAt)
    : 'tempo indisponível';
  return `📍 <b>ANDROS — ATUALIZAÇÃO DA OBSERVAÇÃO</b>\n\n` +
    `📌 <b>${escapeHtml(signal.symbol || 'Ativo')}</b>\n` +
    `Mercado: ${escapeHtml(signal.marketType || 'N/D')} · Contexto: ${escapeHtml(signal.decisionTimeframe || signal.executionTF || signal.timeframe || 'N/D')}\n` +
    `🕒 Aviso original enviado às <b>${formatObservedAt(signal.originalAlertAt)}</b> (BRT)\n` +
    `⏱ Tempo desde o aviso: <b>${elapsed}</b>\n` +
    `📍 <b>${escapeHtml(direction.label)}</b>\n\n` +
    `Preço informado no aviso: <code>${price(referencePrice)}</code>\n` +
    `Cotação agora: <code>${price(currentPrice)}</code> (${formatObservedAt(signal.currentPriceAt)})\n` +
    `Variação desde o aviso: <b>${movement.arrow} ${signedPercent(movement.rawPriceChangePct)}</b>\n` +
    `${movement.alignment === 'ALIGNED' ? '✓' : movement.alignment === 'CONTRARY' ? '⚠' : 'ℹ'} ${escapeHtml(movement.label)}\n\n` +
    `<i>Atualização de mercado desde a observação original. Não confirma entrada, Stop Loss ou Take Profit.</i>`;
}

export function formatRadarObservationSummaryAlert(signal = {}) {
  const counts = signal.summaryCounts || {};
  const aligned = Math.max(0, Math.trunc(finite(counts.aligned) || 0));
  const contrary = Math.max(0, Math.trunc(finite(counts.contrary) || 0));
  const neutral = Math.max(0, Math.trunc(finite(counts.neutral) || 0));
  const unknown = Math.max(0, Math.trunc(finite(counts.unknown) || 0));
  const total = Math.max(0, Math.trunc(finite(signal.summaryTotal) || aligned + contrary + neutral + unknown));
  const period = signal.summaryWindowStartAt && signal.summaryWindowEndAt
    ? '\n🕒 Avisos originais: ' + formatObservedAt(signal.summaryWindowStartAt) + '–' +
      formatObservedAt(signal.summaryWindowEndAt) + ' (BRT)'
    : '';

  return '📊 <b>ANDROS — RESUMO DE ' + total + ' OBSERVAÇÕES</b>\n\n' +
    'Balanço dos reavisos de acompanhamento enviados:\n\n' +
    '✅ A favor do cenário observado: <b>' + aligned + '</b>\n' +
    '⚠️ Contra o cenário observado: <b>' + contrary + '</b>\n' +
    '➖ Sem variação relevante: <b>' + neutral + '</b>\n' +
    '❔ Direção indefinida: <b>' + unknown + '</b>' +
    period + '\n\n' +
    '<i>Comparação retrospectiva das cotações após o aviso. Não é taxa de acerto nem resultado financeiro.</i>';
}

export function formatExecutablePlanAlert(signal = {}) {
  const levels = planLevels(signal);
  const timeframe = signal.executionTF || signal.timeframe || signal.decisionTimeframe || 'N/D';
  const entryLabel = levels.low != null && levels.high != null && levels.low !== levels.high
    ? `${price(levels.low)} – ${price(levels.high)}`
    : price(levels.entry);
  const targets = [levels.takeProfit1, levels.takeProfit2, levels.takeProfit3]
    .filter(value => value != null && value > 0)
    .map((value, index) => `TP${index + 1}: <code>${price(value)}</code>`)
    .join(' | ') || 'TPs: N/D';
  return `⚡ <b>ANDROS — ENTRADA LIBERADA</b>\n\n` +
    `📌 <b>${escapeHtml(signal.symbol || 'Ativo')}</b> — <b>${escapeHtml(directionOf(signal))}</b>\n` +
    `Mercado: ${escapeHtml(signal.marketType || 'N/D')} · Gatilho: ${escapeHtml(timeframe)}\n` +
    `💰 Entrada: <code>${entryLabel}</code>\n` +
    `🛡 Stop Loss: <code>${price(levels.stopLoss)}</code>\n` +
    `🎯 ${targets}\n` +
    `📊 R:R: <b>${percent(levels.riskReward)}</b>\n\n` +
    `<i>Plano técnico liberado. A ordem ainda será revalidada; não persiga o preço fora da zona.</i>`;
}

export function formatPlanNotExecutedAlert(signal = {}, reason = '') {
  return `🟠 <b>ANDROS — PLANO NÃO EXECUTADO</b>\n\n` +
    `📌 <b>${escapeHtml(signal.symbol || 'Ativo')}</b> — <b>${escapeHtml(directionOf(signal))}</b>\n` +
    `Motivo: ${escapeHtml(reason || 'A revalidação impediu a execução.')}\n\n` +
    `<b>Nenhuma ordem foi aberta.</b> O Radar aguardará um novo setup; não persiga este preço.`;
}

async function deliver(phase, signal, message, { reason = null, env = process.env, sendWithReceipt = telegramService.sendMessageWithReceipt, sendDocumentWithReceipt = telegramService.sendDocumentWithReceipt, now = Date.now(), filePath = DELIVERY_PATH } = {}) {
  const key = deliveryKey(phase, signal);
  const last = lastDelivery(readDeliveries(filePath), key);
  if (shouldSuppress(last, now)) return { sent: false, duplicate: true, reason: 'DUPLICATE_DELIVERY' };

  const testRuntime = env.NODE_ENV === 'test' || process.env.NODE_TEST_CONTEXT !== undefined ||
    process.argv.includes('--test') || process.execArgv.includes('--test');
  if (testRuntime && sendWithReceipt === telegramService.sendMessageWithReceipt && sendDocumentWithReceipt === telegramService.sendDocumentWithReceipt) {
    return { sent: false, reason: 'TEST_RUNTIME' };
  }

  if (!flagEnabled(env.NEXUS_TELEGRAM_SIGNAL_ALERTS_ENABLED, true)) {
    appendDelivery(baseEvent({ phase, signal, status: 'SKIPPED', reason: 'SIGNAL_ALERTS_DISABLED', now }), filePath);
    return { sent: false, reason: 'SIGNAL_ALERTS_DISABLED' };
  }
  if (String(phase).startsWith('RADAR_WATCH') && !flagEnabled(env.NEXUS_TELEGRAM_RADAR_WATCH_ALERTS_ENABLED, true)) {
    appendDelivery(baseEvent({ phase, signal, status: 'SKIPPED', reason: 'RADAR_WATCH_ALERTS_DISABLED', now }), filePath);
    return { sent: false, reason: 'RADAR_WATCH_ALERTS_DISABLED' };
  }

  appendDelivery(baseEvent({ phase, signal, status: 'QUEUED', reason, now }), filePath);
  const hasRadarImage = phase === 'RADAR_WATCH' && isRadarObservationChartArtifact(signal.radarObservationChart);
  const category = ['RADAR_WATCH_UPDATE', 'RADAR_WATCH_BATCH_SUMMARY', 'PLAN_NOT_EXECUTED'].includes(phase)
    ? 'radar_reevaluations'
    : 'radar_signals';
  const dispatchOptions = { category, phase, idempotencyKey: key };
  const receipt = hasRadarImage
    ? await sendDocumentWithReceipt(signal.radarObservationChart.content, 'andros-radar-observation.svg', formatRadarObservationCaption(signal), 'HTML', dispatchOptions)
    : await sendWithReceipt(message, 'HTML', dispatchOptions);
  const status = receipt?.delivered === true ? 'SENT' : 'FAILED';
  appendDelivery(baseEvent({ phase, signal, status, reason: receipt?.reason || reason, receipt, now }), filePath);
  return { sent: status === 'SENT', ...receipt };
}

export async function notifyRadarObservation(signal, options = {}) {
  const refreshedSignal = await refreshRadarObservationPrice(signal, options);
  return deliver('RADAR_WATCH', refreshedSignal, formatRadarObservationAlert(refreshedSignal), options);
}

function radarWatchIdentityFromDelivery(delivery = {}) {
  if (delivery.signalIdentity) return String(delivery.signalIdentity);
  if (delivery.opportunityId) return String(delivery.opportunityId);
  return String(delivery.deliveryKey || '').replace(/^RADAR_WATCH:/, '');
}

function buildRadarObservationUpdateSignal(delivery = {}) {
  const identity = radarWatchIdentityFromDelivery(delivery);
  const direction = String(delivery.scenarioDirection || delivery.direction || delivery.observationDirection || '').toUpperCase();
  return {
    deliveryIdentity: identity,
    opportunityId: delivery.opportunityId || null,
    symbol: delivery.symbol,
    marketType: delivery.marketType,
    exchangeSource: delivery.exchange || 'binance',
    direction,
    observationDirection: direction,
    timeframe: delivery.timeframe || 'N/D',
    referencePrice: finite(delivery.referencePrice) ?? finite(delivery.livePrice) ?? finite(delivery.observedPrice),
    referencePriceAt: delivery.referencePriceAt || delivery.livePriceAt || delivery.observedAt || null,
    originalAlertAt: delivery.at,
    originalAlertMessageId: delivery.messageId ?? null
  };
}

export async function notifyRadarObservationUpdate(signal, options = {}) {
  const env = options.env || process.env;
  if (!flagEnabled(env.NEXUS_TELEGRAM_RADAR_WATCH_UPDATES_ENABLED, true)) {
    return { sent: false, reason: 'RADAR_WATCH_UPDATES_DISABLED' };
  }
  const referencePrice = finite(signal.referencePrice);
  if (!(referencePrice > 0)) return { sent: false, reason: 'REFERENCE_PRICE_UNAVAILABLE' };
  const refreshedSignal = await refreshRadarObservationPrice(signal, options);
  const currentPrice = finite(refreshedSignal.livePrice);
  if (!(currentPrice > 0)) return { sent: false, reason: 'LIVE_PRICE_UNAVAILABLE' };
  const movement = describeObservationMovement(referencePrice, currentPrice, directionPresentation(refreshedSignal).direction);
  const updateSignal = {
    ...refreshedSignal,
    currentPrice,
    currentPriceAt: new Date(Number(options.now) || Date.now()).toISOString(),
    rawPriceChangePct: movement.rawPriceChangePct,
    movementAlignment: movement.alignment
  };
  return deliver('RADAR_WATCH_UPDATE', updateSignal, formatRadarObservationUpdateAlert(updateSignal), options);
}

export async function notifyDueRadarObservationUpdates({
  filePath = DELIVERY_PATH,
  env = process.env,
  now = Date.now(),
  refreshTicker,
  sendWithReceipt,
  limit = getRadarWatchUpdateBatchSize(env)
} = {}) {
  if (!flagEnabled(env.NEXUS_TELEGRAM_SIGNAL_ALERTS_ENABLED, true) ||
      !flagEnabled(env.NEXUS_TELEGRAM_RADAR_WATCH_ALERTS_ENABLED, true) ||
      !flagEnabled(env.NEXUS_TELEGRAM_RADAR_WATCH_UPDATES_ENABLED, true)) {
    return { sent: 0, pending: 0, skipped: 0, reason: 'RADAR_WATCH_UPDATES_DISABLED' };
  }

  const deliveries = readDeliveries(filePath);
  const delayMs = getRadarWatchUpdateDelayMs(env);
  const maxAgeMs = Math.max(delayMs, getRadarWatchUpdateMaxAgeMs(env));
  const normalizedLimit = Math.max(1, Math.min(20, Number(limit) || DEFAULT_RADAR_WATCH_UPDATE_BATCH_SIZE));
  const candidates = [];
  const seenWatchKeys = new Set();
  let skipped = 0;

  for (let index = deliveries.length - 1; index >= 0; index -= 1) {
    const delivery = deliveries[index] || {};
    if (delivery.phase !== 'RADAR_WATCH' || delivery.status !== 'SENT') continue;
    const identity = radarWatchIdentityFromDelivery(delivery);
    if (!identity || seenWatchKeys.has(identity)) continue;
    seenWatchKeys.add(identity);
    const sentAt = Number(delivery.at || 0);
    const age = now - sentAt;
    if (!Number.isFinite(sentAt) || sentAt <= 0 || age < delayMs) continue;
    if (age > maxAgeMs) {
      skipped += 1;
      continue;
    }
    const signal = buildRadarObservationUpdateSignal(delivery);
    if (!(finite(signal.referencePrice) > 0) || !signal.symbol) {
      skipped += 1;
      continue;
    }
    const updateKey = deliveryKey('RADAR_WATCH_UPDATE', signal);
    if (shouldSuppress(lastDelivery(deliveries, updateKey), now)) continue;
    candidates.push(signal);
    if (candidates.length >= normalizedLimit) break;
  }

  let sent = 0;
  for (const signal of candidates) {
    const result = await notifyRadarObservationUpdate(signal, {
      filePath,
      env,
      now,
      refreshTicker,
      sendWithReceipt
    });
    if (result.sent) sent += 1;
    else if (!result.duplicate) skipped += 1;
  }

  const summary = await notifyDueRadarObservationSummary({
    filePath,
    env,
    now,
    sendWithReceipt
  });

  return {
    sent,
    pending: candidates.length,
    skipped,
    summarySent: summary.sent === true,
    summaryCounts: summary.sent === true ? summary.counts : null
  };
}

function sentRadarObservationUpdates(deliveries = []) {
  const latestByKey = new Map();
  for (const delivery of deliveries) {
    if (delivery?.phase !== 'RADAR_WATCH_UPDATE' || !delivery.deliveryKey) continue;
    latestByKey.set(String(delivery.deliveryKey), delivery);
  }
  return [...latestByKey.entries()]
    .filter(([, delivery]) => delivery.status === 'SENT')
    .map(([deliveryKeyValue, delivery]) => ({ ...delivery, deliveryKey: deliveryKeyValue }))
    .sort((left, right) => Number(left.at || 0) - Number(right.at || 0));
}

function summarizedRadarObservationUpdateKeys(deliveries = []) {
  const summarized = new Set();
  for (const delivery of deliveries) {
    if (delivery?.phase !== 'RADAR_WATCH_BATCH_SUMMARY' || delivery.status !== 'SENT') continue;
    for (const key of Array.isArray(delivery.summaryUpdateKeys) ? delivery.summaryUpdateKeys : []) {
      summarized.add(String(key));
    }
  }
  return summarized;
}

function buildRadarObservationSummary(deliveries = []) {
  const alreadySummarized = summarizedRadarObservationUpdateKeys(deliveries);
  const pending = sentRadarObservationUpdates(deliveries)
    .filter(delivery => !alreadySummarized.has(delivery.deliveryKey));
  if (pending.length < DEFAULT_RADAR_WATCH_SUMMARY_BATCH_SIZE) return null;

  const batch = pending.slice(0, DEFAULT_RADAR_WATCH_SUMMARY_BATCH_SIZE);
  const summaryUpdateKeys = batch.map(delivery => delivery.deliveryKey);
  const summaryCounts = { aligned: 0, contrary: 0, neutral: 0, unknown: 0 };
  for (const delivery of batch) {
    const alignment = String(delivery.movementAlignment || '').toUpperCase();
    if (alignment === 'ALIGNED') summaryCounts.aligned += 1;
    else if (alignment === 'CONTRARY') summaryCounts.contrary += 1;
    else if (alignment === 'NEUTRAL') summaryCounts.neutral += 1;
    else summaryCounts.unknown += 1;
  }

  const batchDigest = createHash('sha256').update(summaryUpdateKeys.join('\n')).digest('hex').slice(0, 24);
  const originalAlertTimes = batch.map(delivery => Number(delivery.originalAlertAt || delivery.at || 0)).filter(value => value > 0);
  return {
    deliveryIdentity: 'radar-watch-summary-' + batchDigest,
    summaryUpdateKeys,
    summaryCounts,
    summaryTotal: batch.length,
    summaryWindowStartAt: originalAlertTimes.length ? Math.min(...originalAlertTimes) : null,
    summaryWindowEndAt: originalAlertTimes.length ? Math.max(...originalAlertTimes) : null
  };
}

export async function notifyDueRadarObservationSummary({
  filePath = DELIVERY_PATH,
  env = process.env,
  now = Date.now(),
  sendWithReceipt
} = {}) {
  if (!flagEnabled(env.NEXUS_TELEGRAM_SIGNAL_ALERTS_ENABLED, true) ||
      !flagEnabled(env.NEXUS_TELEGRAM_RADAR_WATCH_ALERTS_ENABLED, true) ||
      !flagEnabled(env.NEXUS_TELEGRAM_RADAR_WATCH_SUMMARIES_ENABLED, true)) {
    return { sent: false, reason: 'RADAR_WATCH_SUMMARY_DISABLED' };
  }

  const summarySignal = buildRadarObservationSummary(readDeliveries(filePath));
  if (!summarySignal) return { sent: false, reason: 'RADAR_WATCH_SUMMARY_NOT_DUE' };

  const result = await deliver(
    'RADAR_WATCH_BATCH_SUMMARY',
    summarySignal,
    formatRadarObservationSummaryAlert(summarySignal),
    { filePath, env, now, sendWithReceipt }
  );
  if (result.sent) {
    logger.info('[SIGNAL-TELEGRAM] Resumo de observações entregue: ' +
      summarySignal.summaryCounts.aligned + ' a favor, ' +
      summarySignal.summaryCounts.contrary + ' contra, ' +
      summarySignal.summaryCounts.neutral + ' sem variação e ' +
      summarySignal.summaryCounts.unknown + ' indefinidas.');
  }
  return { sent: result.sent === true, duplicate: result.duplicate === true, counts: summarySignal.summaryCounts };
}

export function notifyExecutablePlan(signal, options = {}) {
  if (isObservationOnly()) return Promise.resolve({ sent: false, reason: 'OBSERVATION_ONLY' });
  return deliver('PLAN_RELEASED', signal, formatExecutablePlanAlert(signal), options);
}

export function notifyPlanNotExecuted(signal, reason, options = {}) {
  return deliver('PLAN_NOT_EXECUTED', signal, formatPlanNotExecutedAlert(signal, reason), { ...options, reason });
}

export function getSignalTelegramDeliveries({ filePath = DELIVERY_PATH } = {}) {
  return readDeliveries(filePath);
}
