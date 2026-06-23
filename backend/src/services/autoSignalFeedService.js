import { Settings } from '../models/Settings.js';
import logger from '../utils/logger.js';

export const AUTO_SIGNAL_INTERVAL_MINUTES = 15;
const STALE_AFTER_MS = 45 * 60 * 1000;
const MIN_SCORE = 70;
const MAX_SIGNALS = 20;
const PUBLISHABLE_STAGES = new Set(['ENTRY', 'EXECUTABLE']);
const WATCHLIST_STAGES = new Set(['SETUP']);

function feedKey(market, mode) {
  return `auto_signal_feed_${market}_${mode}`;
}

function normalizeMarket(value) {
  const normalized = String(value || 'spot').trim().toLowerCase();
  if (normalized === 'future') return 'futures';
  if (normalized === 'stocks') return 'stock';
  if (normalized === 'commodities') return 'commodity';
  return ['spot', 'futures', 'forex', 'stock', 'commodity'].includes(normalized)
    ? normalized
    : 'spot';
}

function normalizeMode(value) {
  return String(value || '').toLowerCase() === 'aggressive' ? 'aggressive' : 'safe';
}

function numberOrNull(...values) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) return number;
  }
  return null;
}

function ratioOrNull(...values) {
  for (const value of values) {
    const direct = Number(value);
    if (Number.isFinite(direct) && direct > 0) return direct;
    const match = String(value || '').match(/(?:1\s*:\s*)?([0-9]+(?:\.[0-9]+)?)/);
    const parsed = Number(match?.[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function isoDate(value, fallback) {
  const numeric = Number(value);
  const normalized = Number.isFinite(numeric) && numeric > 0 && numeric < 1_000_000_000_000
    ? numeric * 1000
    : value;
  const date = new Date(normalized || fallback);
  return Number.isFinite(date.getTime()) ? date.toISOString() : new Date(fallback).toISOString();
}

function directionOf(signal = {}) {
  const value = String(
    signal.rawSignal ||
    signal.executionPlan?.direction ||
    signal.signal ||
    ''
  ).toUpperCase();
  if (value.includes('LONG')) return 'LONG';
  if (value.includes('SHORT')) return 'SHORT';
  return null;
}

function stageOf(signal = {}) {
  return String(signal.signalStage || signal.executionPlan?.state || '').toUpperCase();
}

function targetsOf(signal = {}) {
  const planTargets = Array.isArray(signal.executionPlan?.levels?.targets)
    ? signal.executionPlan.levels.targets
    : [];
  return [
    numberOrNull(signal.takeProfit1, signal.takeProfit, signal.tradeStrategy?.takeProfit, planTargets[0], signal.executionPlan?.levels?.takeProfit1),
    numberOrNull(signal.takeProfit2, planTargets[1], signal.executionPlan?.levels?.takeProfit2),
    numberOrNull(signal.takeProfit3, planTargets[2], signal.executionPlan?.levels?.takeProfit3),
  ];
}

function hasValidGeometry(direction, entry, stop, tp1) {
  if (![entry, stop, tp1].every(value => Number.isFinite(value) && value > 0)) return false;
  return direction === 'LONG'
    ? stop < entry && tp1 > entry
    : stop > entry && tp1 < entry;
}

function calculateRiskReward(direction, entry, stop, target) {
  const risk = direction === 'LONG' ? entry - stop : stop - entry;
  const reward = direction === 'LONG' ? target - entry : entry - target;
  if (!(risk > 0) || !(reward > 0)) return null;
  return Number((reward / risk).toFixed(2));
}

export function buildAutoSignalFeedItem(signal = {}, context = {}) {
  const direction = directionOf(signal);
  const stage = stageOf(signal);
  const score = Number(signal.confidenceScore || signal.score100 || signal.qualityScore || 0);
  const entry = numberOrNull(
    signal.entryPrice,
    signal.entry,
    signal.tradeStrategy?.plannedEntry,
    signal.executionPlan?.levels?.entry
  );
  const stop = numberOrNull(
    signal.stopLoss,
    signal.tradeStrategy?.stopLoss,
    signal.executionPlan?.levels?.stopLoss,
    signal.executionPlan?.levels?.stop
  );
  const [tp1, tp2, tp3] = targetsOf(signal);
  const blocked = signal.blockedByGuard === true ||
    (Array.isArray(signal.executionBlockers) && signal.executionBlockers.length > 0);

  const symbol = String(signal.symbol || '').toUpperCase();
  if (!symbol || !direction || (!PUBLISHABLE_STAGES.has(stage) && !WATCHLIST_STAGES.has(stage)) || score < MIN_SCORE || blocked) return null;
  if (!hasValidGeometry(direction, entry, stop, tp1)) return null;
  const safeTp2 = tp2 && (direction === 'LONG' ? tp2 > tp1 : tp2 < tp1) ? tp2 : null;
  const safeTp3 = tp3 && (direction === 'LONG' ? tp3 > (safeTp2 || tp1) : tp3 < (safeTp2 || tp1)) ? tp3 : null;

  const detectedAt = signal.detectedAt || signal.updatedAt || signal.timestamp || context.generatedAt || new Date().toISOString();
  const invalidation = signal.entryConditions?.whenNotToEnter ||
    signal.detailedAnalysis?.operationalPlan?.invalidation ||
    signal.executionPlan?.nextAction ||
    signal.noTradeReason ||
    `Cancelar o plano se o preço atingir o stop em ${stop}.`;

  return {
    id: `${symbol}:${direction}:${entry}`,
    symbol,
    market: normalizeMarket(signal.marketType || context.market),
    direction,
    directionLabel: direction === 'LONG' ? 'COMPRA' : 'VENDA',
    stage,
    readyToTrade: PUBLISHABLE_STAGES.has(stage),
    score: Math.round(score),
    setup: signal.setupType || signal.setup?.name || signal.setupQuality || signal.marketRegime?.dominantRegime || 'Setup técnico',
    timeframe: signal.decisionTimeframe || signal.timeframe || signal.executionPlan?.timeframe || '15m',
    entry,
    stopLoss: stop,
    takeProfit1: tp1,
    takeProfit2: safeTp2,
    takeProfit3: safeTp3,
    riskReward: ratioOrNull(signal.riskReward, signal.tradeStrategy?.riskReward, signal.executionQuality?.riskReward) || calculateRiskReward(direction, entry, stop, tp1),
    invalidation: String(invalidation),
    reason: signal.signalReason || signal.reason || signal.executionPlan?.summary || 'Confluência técnica aprovada pelo Autoscan.',
    detectedAt: isoDate(detectedAt, context.generatedAt || new Date().toISOString()),
  };
}

export function buildAutoSignalSnapshot({ market = 'spot', mode = 'safe', scanResult = {}, source = 'scheduler', now = new Date() } = {}) {
  const normalizedMarket = normalizeMarket(market);
  const normalizedMode = normalizeMode(mode);
  const generatedAt = now.toISOString();
  const rawResults = Array.isArray(scanResult.results) ? scanResult.results : [];
  const readySignals = new Map();
  const watchedSetups = new Map();

  for (const result of rawResults) {
    const item = buildAutoSignalFeedItem(result, { market: normalizedMarket, generatedAt });
    if (!item || item.market !== normalizedMarket) continue;
    const key = `${item.symbol}:${item.direction}`;
    const target = item.readyToTrade ? readySignals : watchedSetups;
    const existing = target.get(key);
    if (!existing || item.score > existing.score) target.set(key, item);
  }

  const signals = [...readySignals.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_SIGNALS);
  const watchlist = [...watchedSetups.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_SIGNALS);

  return {
    version: 'auto-signal-feed-v1',
    market: normalizedMarket,
    mode: normalizedMode,
    source,
    generatedAt,
    nextRunAt: new Date(now.getTime() + AUTO_SIGNAL_INTERVAL_MINUTES * 60 * 1000).toISOString(),
    intervalMinutes: AUTO_SIGNAL_INTERVAL_MINUTES,
    analyzed: Number(scanResult.analyzed || 0),
    routeSize: Number(scanResult.routeSize || scanResult.analyzed || 0),
    universe: Number(scanResult.universe || scanResult.routeSize || scanResult.analyzed || 0),
    candidates: Number(scanResult.candidates || 0),
    published: signals.length,
    watching: watchlist.length,
    signals,
    watchlist,
  };
}

export async function publishAutoSignalFeed(options = {}) {
  const scanResult = options.scanResult || {};
  if (scanResult.running === true) {
    return { published: false, skipped: 'SCAN_STILL_RUNNING' };
  }

  const snapshot = buildAutoSignalSnapshot(options);
  await Settings.findOneAndUpdate(
    { key: feedKey(snapshot.market, snapshot.mode) },
    { value: snapshot, updatedAt: new Date(snapshot.generatedAt) },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  logger.info(`[AUTO-SIGNAL-FEED] ${snapshot.market}/${snapshot.mode}: ${snapshot.published} entrada(s), ${snapshot.watching} setup(s) em observacao.`);
  return snapshot;
}

export async function getAutoSignalFeed({ market = 'spot', mode = 'safe', now = new Date() } = {}) {
  const normalizedMarket = normalizeMarket(market);
  const normalizedMode = normalizeMode(mode);
  const stored = await Settings.findOne({ key: feedKey(normalizedMarket, normalizedMode) }).lean();
  const snapshot = stored?.value || null;

  if (!snapshot?.generatedAt) {
    return {
      market: normalizedMarket,
      mode: normalizedMode,
      intervalMinutes: AUTO_SIGNAL_INTERVAL_MINUTES,
      status: 'WAITING_FIRST_SCAN',
      generatedAt: null,
      nextRunAt: null,
      analyzed: 0,
      routeSize: 0,
      universe: 0,
      candidates: 0,
      published: 0,
      watching: 0,
      signals: [],
      watchlist: [],
    };
  }

  const ageMs = now.getTime() - new Date(snapshot.generatedAt).getTime();
  const stale = !Number.isFinite(ageMs) || ageMs > STALE_AFTER_MS;
  return {
    ...snapshot,
    status: stale ? 'STALE' : 'ACTIVE',
    published: stale ? 0 : Number(snapshot.published || 0),
    watching: stale ? 0 : Number(snapshot.watching || 0),
    signals: stale ? [] : (Array.isArray(snapshot.signals) ? snapshot.signals : []),
    watchlist: stale ? [] : (Array.isArray(snapshot.watchlist) ? snapshot.watchlist : []),
  };
}

export const autoSignalFeedService = {
  buildAutoSignalFeedItem,
  buildAutoSignalSnapshot,
  publishAutoSignalFeed,
  getAutoSignalFeed,
};
