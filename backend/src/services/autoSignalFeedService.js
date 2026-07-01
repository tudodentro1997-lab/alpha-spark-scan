import { Settings } from '../models/Settings.js';
import logger from '../utils/logger.js';

export const AUTO_SIGNAL_INTERVAL_MINUTES = 15;
const MIN_SCORE = 70;
const MAX_SIGNALS = 50;
const MAX_ITEM_AGE_MS = AUTO_SIGNAL_INTERVAL_MINUTES * 3 * 60 * 1000;
const PUBLISHABLE_STAGES = new Set(['ENTRY', 'EXECUTABLE']);
const WATCHLIST_STAGES = new Set(['SETUP']);

function feedKey(market, mode) {
  return `auto_signal_feed_${market}_${mode}`;
}

function normalizeMarket(value) {
  if (!value) {
    logger.warn('[AUTO-SIGNAL-FEED] Tipo de mercado nulo ou indefinido recebido.');
    return null;
  }
  const normalized = String(value).trim().toLowerCase();
  const alias = {
    'future': 'futures',
    'stocks': 'stock',
    'commodities': 'commodity',
    'spot': 'spot',
    'futures': 'futures',
    'forex': 'forex',
    'stock': 'stock',
    'commodity': 'commodity'
  };
  const result = alias[normalized];
  if (!result) {
    logger.error(`[AUTO-SIGNAL-FEED] Tipo de mercado desconhecido/inválido recebido: "${value}"`);
    return null;
  }
  return result;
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

function isSameDayInTz(date1Str, date2, timeZone = 'America/Sao_Paulo') {
  if (!date1Str) return false;
  try {
    const d1 = new Date(date1Str);
    if (isNaN(d1.getTime())) return false;
    const format = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    return format.format(d1) === format.format(date2);
  } catch (e) {
    const d1 = new Date(date1Str);
    if (isNaN(d1.getTime())) return false;
    const d1Local = new Date(d1.getTime() - 3 * 60 * 60 * 1000);
    const d2Local = new Date(date2.getTime() - 3 * 60 * 60 * 1000);
    return d1Local.getUTCFullYear() === d2Local.getUTCFullYear() &&
           d1Local.getUTCMonth() === d2Local.getUTCMonth() &&
           d1Local.getUTCDate() === d2Local.getUTCDate();
  }
}

function isSnapshotStale(generatedAt, now = new Date()) {
  const generatedTime = new Date(generatedAt).getTime();
  const nowTime = new Date(now).getTime();
  if (!Number.isFinite(generatedTime) || !Number.isFinite(nowTime)) return true;
  return nowTime - generatedTime > MAX_ITEM_AGE_MS;
}

function isItemFresh(item = {}, now = new Date()) {
  const reference = item.lastSeenAt || item.publishedAt || item.detectedAt;
  const time = new Date(reference).getTime();
  const nowTime = new Date(now).getTime();
  if (!Number.isFinite(time) || !Number.isFinite(nowTime)) return false;
  return nowTime - time <= MAX_ITEM_AGE_MS;
}

function mergeFeedItems(existingSnapshot, newSnapshot, now) {
  const signalsMap = new Map();
  const watchlistMap = new Map();

  // 1. Load same-day existing items
  if (existingSnapshot) {
    if (Array.isArray(existingSnapshot.signals)) {
      for (const sig of existingSnapshot.signals) {
        if (isSameDayInTz(sig.detectedAt, now) && isItemFresh(sig, now)) {
          signalsMap.set(`${sig.symbol}:${sig.direction}`, sig);
        }
      }
    }
    if (Array.isArray(existingSnapshot.watchlist)) {
      for (const wl of existingSnapshot.watchlist) {
        if (isSameDayInTz(wl.detectedAt, now) && isItemFresh(wl, now)) {
          watchlistMap.set(`${wl.symbol}:${wl.direction}`, wl);
        }
      }
    }
  }

  // 2. Merge new items
  if (newSnapshot) {
    if (Array.isArray(newSnapshot.signals)) {
      for (const sig of newSnapshot.signals) {
        const key = `${sig.symbol}:${sig.direction}`;
        signalsMap.set(key, sig);
        // Remove from watchlist if it became an active signal
        watchlistMap.delete(key);
      }
    }
    if (Array.isArray(newSnapshot.watchlist)) {
      for (const wl of newSnapshot.watchlist) {
        const key = `${wl.symbol}:${wl.direction}`;
        // Only add to watchlist if it's not already an active signal in this scan or previous scans today
        if (!signalsMap.has(key)) {
          watchlistMap.set(key, wl);
        }
      }
    }
  }

  const signals = [...signalsMap.values()]
    .sort((a, b) => {
      const scoreDelta = b.score - a.score;
      if (scoreDelta !== 0) return scoreDelta;
      return new Date(b.lastSeenAt || b.publishedAt || b.detectedAt).getTime() -
        new Date(a.lastSeenAt || a.publishedAt || a.detectedAt).getTime();
    })
    .slice(0, MAX_SIGNALS);

  const watchlist = [...watchlistMap.values()]
    .sort((a, b) => {
      const scoreDelta = b.score - a.score;
      if (scoreDelta !== 0) return scoreDelta;
      return new Date(b.lastSeenAt || b.publishedAt || b.detectedAt).getTime() -
        new Date(a.lastSeenAt || a.publishedAt || a.detectedAt).getTime();
    })
    .slice(0, MAX_SIGNALS);

  return { signals, watchlist };
}

function directionOf(signal = {}) {
  const value = String(
    signal.rawSignal ||
    signal.executionPlan?.direction ||
    signal.direction ||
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
  const score = Number(signal.confidenceScore || signal.score100 || signal.qualityScore || signal.score || 0);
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
    publishedAt: isoDate(context.generatedAt || new Date().toISOString(), new Date().toISOString()),
    lastSeenAt: isoDate(context.generatedAt || new Date().toISOString(), new Date().toISOString()),
  };
}

export function buildAutoSignalSnapshot({ market = 'spot', mode = 'safe', scanResult = {}, source = 'scheduler', now = new Date() } = {}) {
  const normalizedMarket = normalizeMarket(market);
  if (!normalizedMarket) {
    logger.error(`[AUTO-SIGNAL-FEED] buildAutoSignalSnapshot abortado: mercado inválido "${market}"`);
    throw new Error(`Mercado inválido para snapshot: ${market}`);
  }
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

  const now = options.now || new Date();
  const normalizedMarket = normalizeMarket(options.market);
  if (!normalizedMarket) {
    logger.error(`[AUTO-SIGNAL-FEED] publishAutoSignalFeed abortado: mercado inválido "${options.market}"`);
    throw new Error(`Mercado inválido para publicação: ${options.market}`);
  }
  const snapshot = buildAutoSignalSnapshot({ ...options, now });
  const key = feedKey(snapshot.market, snapshot.mode);

  // Load existing snapshot
  const stored = await Settings.findOne({ key }).lean();
  const existingSnapshot = stored?.value || null;

  // Merge signals and watchlist
  const { signals, watchlist } = mergeFeedItems(existingSnapshot, snapshot, now);

  snapshot.signals = signals;
  snapshot.watchlist = watchlist;
  snapshot.published = signals.length;
  snapshot.watching = watchlist.length;

  await Settings.findOneAndUpdate(
    { key },
    { value: snapshot, updatedAt: now },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  logger.info(`[AUTO-SIGNAL-FEED] ${snapshot.market}/${snapshot.mode}: ${snapshot.published} entrada(s), ${snapshot.watching} setup(s) em observacao (acumulado do dia).`);
  return snapshot;
}

export async function getAutoSignalFeed({ market = 'spot', mode = 'safe', now = new Date() } = {}) {
  const normalizedMarket = normalizeMarket(market);
  if (!normalizedMarket) {
    logger.error(`[AUTO-SIGNAL-FEED] getAutoSignalFeed abortado: mercado inválido "${market}"`);
    throw new Error(`Mercado inválido para feed: ${market}`);
  }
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

  const stale = isSnapshotStale(snapshot.generatedAt, now);
  const signals = stale ? [] : (snapshot.signals || []).filter(s => isSameDayInTz(s.detectedAt, now) && isItemFresh(s, now));
  const watchlist = stale ? [] : (snapshot.watchlist || []).filter(w => isSameDayInTz(w.detectedAt, now) && isItemFresh(w, now));

  return {
    ...snapshot,
    status: stale ? 'STALE' : 'ACTIVE',
    published: signals.length,
    watching: watchlist.length,
    signals,
    watchlist,
  };
}

export const autoSignalFeedService = {
  buildAutoSignalFeedItem,
  buildAutoSignalSnapshot,
  publishAutoSignalFeed,
  getAutoSignalFeed,
};
