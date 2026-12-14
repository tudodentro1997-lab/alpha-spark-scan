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

function extractEntryRange(signal = {}, entry, direction, stop, tp1) {
  const zone = signal.entryZone ||
    signal.tradeStrategy?.entryZone ||
    signal.executionPlan?.levels?.entryZone ||
    signal.executionPlan?.entryZone ||
    null;
  const explicitLow = numberOrNull(
    signal.entryLow,
    signal.entryMin,
    signal.executionPlan?.levels?.entryLow,
    signal.executionPlan?.levels?.entryMin,
    signal.tradeStrategy?.entryLow,
    signal.tradeStrategy?.entryMin,
    zone?.low,
    zone?.bottom,
    zone?.min
  );
  const explicitHigh = numberOrNull(
    signal.entryHigh,
    signal.entryMax,
    signal.executionPlan?.levels?.entryHigh,
    signal.executionPlan?.levels?.entryMax,
    signal.tradeStrategy?.entryHigh,
    signal.tradeStrategy?.entryMax,
    zone?.high,
    zone?.top,
    zone?.max
  );

  const gap = Math.max(entry * 0.00005, Math.abs(entry - stop) * 0.02);
  let low = explicitLow;
  let high = explicitHigh;

  if (!(low > 0 && high > 0)) {
    const riskDistance = Math.abs(entry - stop);
    const autoWidth = Math.min(
      Math.max(entry * 0.0015, riskDistance * 0.15),
      entry * 0.0035
    );
    low = entry - autoWidth;
    high = entry + autoWidth;
  }

  low = Math.min(low, high);
  high = Math.max(low, high);

  if (direction === 'LONG') {
    low = Math.max(low, stop + gap);
    high = Math.min(high, tp1 - gap);
  } else {
    low = Math.max(low, tp1 + gap);
    high = Math.min(high, stop - gap);
  }

  if (!(low > 0 && high > 0) || low > high || entry < low || entry > high) {
    return { low: entry, high: entry, source: 'single_entry' };
  }

  return {
    low: Number(low.toFixed(8)),
    high: Number(high.toFixed(8)),
    source: explicitLow && explicitHigh ? 'technical_zone' : 'auto_tolerance'
  };
}

function hasValidRangeGeometry(direction, range, stop, tp1) {
  if (!range || !Number.isFinite(range.low) || !Number.isFinite(range.high)) return false;
  return direction === 'LONG'
    ? stop < range.low && range.high < tp1
    : tp1 < range.low && range.high < stop;
}

function conservativeEntryForRisk(direction, entryRange, fallbackEntry) {
  if (direction === 'LONG') return Number(entryRange?.high || fallbackEntry);
  if (direction === 'SHORT') return Number(entryRange?.low || fallbackEntry);
  return Number(fallbackEntry);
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
  const entryRange = extractEntryRange(signal, entry, direction, stop, tp1);
  if (!hasValidRangeGeometry(direction, entryRange, stop, tp1)) return null;
  const riskEntry = conservativeEntryForRisk(direction, entryRange, entry);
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
    currentCycleValidated: true,
    freshnessStatus: 'CURRENT_CYCLE',
    autoSignalAction: {
      action: PUBLISHABLE_STAGES.has(stage) ? 'PUBLISH_CURRENT_SIGNAL' : 'PUBLISH_WATCHLIST',
      reasonCode: PUBLISHABLE_STAGES.has(stage) ? 'CENTRAL_STAGE_PUBLISHABLE' : 'CENTRAL_STAGE_WATCHLIST',
    },
    score: Math.round(score),
    setup: signal.setupType || signal.setup?.name || signal.setupQuality || signal.marketRegime?.dominantRegime || 'Setup técnico',
    timeframe: signal.decisionTimeframe || signal.timeframe || signal.executionPlan?.timeframe || '15m',
    entry,
    entryLow: entryRange.low,
    entryHigh: entryRange.high,
    entryRange: {
      low: entryRange.low,
      high: entryRange.high,
      source: entryRange.source
    },
    derivedEntryRange: entryRange.source === 'auto_tolerance',
    derivedBy: entryRange.source === 'auto_tolerance' ? 'AUTO_SIGNAL_POLICY' : null,
    stopLoss: stop,
    takeProfit1: tp1,
    takeProfit2: safeTp2,
    takeProfit3: safeTp3,
    riskReward: ratioOrNull(signal.riskReward, signal.tradeStrategy?.riskReward, signal.executionQuality?.riskReward) || calculateRiskReward(direction, riskEntry, stop, tp1),
    invalidation: String(invalidation),
    reason: signal.signalReason || signal.reason || signal.executionPlan?.summary || 'Confluência técnica aprovada pelo Autoscan.',
    detectedAt: isoDate(detectedAt, context.generatedAt || new Date().toISOString()),
    publishedAt: isoDate(context.generatedAt || new Date().toISOString(), new Date().toISOString()),
    lastSeenAt: isoDate(context.generatedAt || new Date().toISOString(), new Date().toISOString()),
  };
}

export function buildAutoSignalExecutionContract(signal = {}, context = {}) {
  const item = buildAutoSignalFeedItem(signal, context);
  if (!item) {
    return {
      allowed: false,
      reason: 'AUTO_SIGNAL_CONTRACT_REJECTED',
      item: null,
      signal: null
    };
  }

  if (item.readyToTrade !== true) {
    return {
      allowed: false,
      reason: 'AUTO_SIGNAL_NOT_ENTRY_READY',
      item,
      signal: null
    };
  }

  if (signal.revalidationRequired === true || signal.currentCycleValidated === false) {
    return { allowed: false, reason: 'AUTO_SIGNAL_REVALIDATION_REQUIRED', item: { ...item, readyToTrade: false }, signal: null };
  }

  const targets = [item.takeProfit1, item.takeProfit2, item.takeProfit3].filter(value => Number(value) > 0);
  const executionEntryRange = item.derivedEntryRange === true
    ? { low: item.entry, high: item.entry, source: 'central_exact_entry' }
    : item.entryRange;
  const executionPlan = {
    ...(signal.executionPlan || {}),
    direction: item.direction,
    state: item.stage,
    executionContract: 'AUTO_SIGNAL_FEED',
    levels: {
      ...(signal.executionPlan?.levels || {}),
      entry: item.entry,
      entryLow: executionEntryRange.low,
      entryHigh: executionEntryRange.high,
      entryRange: executionEntryRange,
      stopLoss: item.stopLoss,
      stop: item.stopLoss,
      takeProfit1: item.takeProfit1,
      takeProfit2: item.takeProfit2,
      takeProfit3: item.takeProfit3,
      targets
    }
  };

  const lockedSignal = {
    ...signal,
    rawSignal: item.direction,
    signal: item.direction,
    direction: item.direction,
    signalStage: item.stage,
    marketType: item.market || signal.marketType,
    entryPrice: item.entry,
    entry: item.entry,
    entryLow: executionEntryRange.low,
    entryHigh: executionEntryRange.high,
    entryRange: executionEntryRange,
    stopLoss: item.stopLoss,
    takeProfit: item.takeProfit1,
    takeProfit1: item.takeProfit1,
    takeProfit2: item.takeProfit2,
    takeProfit3: item.takeProfit3,
    riskReward: item.riskReward,
    strictSignalPlan: true,
    executionContract: {
      source: 'auto_signal_feed',
      version: 'auto-signal-execution-contract-v1',
      lockedAt: context.generatedAt || new Date().toISOString(),
      feedId: item.id,
      stage: item.stage,
      market: item.market,
      entry: item.entry,
      entryLow: executionEntryRange.low,
      entryHigh: executionEntryRange.high,
      entryRange: executionEntryRange,
      displayEntryRangeDerived: item.derivedEntryRange,
      stopLoss: item.stopLoss,
      takeProfit1: item.takeProfit1,
      takeProfit2: item.takeProfit2,
      takeProfit3: item.takeProfit3,
      riskReward: item.riskReward
    },
    executionPlan,
    tradeStrategy: {
      ...(signal.tradeStrategy || {}),
      entry: item.entry,
      plannedEntry: item.entry,
      entryLow: executionEntryRange.low,
      entryHigh: executionEntryRange.high,
      entryRange: executionEntryRange,
      stopLoss: item.stopLoss,
      takeProfit: item.takeProfit1,
      takeProfit2: item.takeProfit2,
      takeProfit3: item.takeProfit3,
      riskReward: item.riskReward,
      planSource: 'auto_signal_feed'
    }
  };

  return {
    allowed: true,
    reason: 'AUTO_SIGNAL_CONTRACT_OK',
    item,
    signal: lockedSignal
  };
}

export function getAutoSignalExecutableContracts(signals = [], marketType = 'spot', generatedAt = new Date().toISOString()) {
  const selected = new Map();
  const blocked = [];

  for (const signal of signals || []) {
    const contract = buildAutoSignalExecutionContract(signal, {
      market: marketType,
      generatedAt
    });

    if (!contract.allowed) {
      blocked.push({ signal, contract });
      continue;
    }

    const key = `${contract.signal.symbol}:${contract.signal.direction || contract.signal.rawSignal || contract.signal.signal}`;
    const existing = selected.get(key);
    const currentScore = Number(contract.signal.confidenceScore || contract.signal.score100 || contract.signal.score || 0);
    const existingScore = Number(existing?.signal?.confidenceScore || existing?.signal?.score100 || existing?.signal?.score || 0);
    if (!existing || currentScore > existingScore) {
      selected.set(key, contract);
    }
  }

  return {
    contracts: [...selected.values()],
    blocked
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

  const currentKeys = new Set([
    ...snapshot.signals.map(item => `${item.symbol}:${item.direction}`),
    ...snapshot.watchlist.map(item => `${item.symbol}:${item.direction}`),
  ]);
  const previousItems = [
    ...(existingSnapshot?.signals || []),
    ...(existingSnapshot?.watchlist || []),
    ...(existingSnapshot?.history || []),
  ];
  snapshot.history = previousItems
    .filter(item => !currentKeys.has(`${item.symbol}:${item.direction}`))
    .filter(item => isSameDayInTz(item.detectedAt, now) && isItemFresh(item, now))
    .map(item => ({
      ...item,
      readyToTrade: false,
      currentCycleValidated: false,
      revalidationRequired: true,
      freshnessStatus: 'REVALIDATION_REQUIRED',
    }))
    .slice(0, MAX_SIGNALS);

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
  const history = (snapshot.history || []).map(item => ({
    ...item,
    readyToTrade: false,
    currentCycleValidated: false,
    revalidationRequired: true,
    freshnessStatus: 'REVALIDATION_REQUIRED',
  }));

  return {
    ...snapshot,
    status: stale ? 'STALE' : 'ACTIVE',
    published: signals.length,
    watching: watchlist.length,
    signals,
    watchlist,
    history,
  };
}

export const autoSignalFeedService = {
  buildAutoSignalFeedItem,
  buildAutoSignalExecutionContract,
  getAutoSignalExecutableContracts,
  buildAutoSignalSnapshot,
  publishAutoSignalFeed,
  getAutoSignalFeed,
};
