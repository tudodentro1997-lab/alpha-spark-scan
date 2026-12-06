import { Settings } from '../models/Settings.js';
import logger from '../utils/logger.js';
import { buildNexusStructuralContext, matchNexusDetectionForAutoSignal } from './nexusRadarHistoryService.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  assessAutoscanPlanQuality,
  getAutoscan5mIntervalMinutes
} from './scanner/autoSignalTimeframePolicy.js';
import { translateDecisionReason } from './scanner/reasonTranslator.js';
import { notifyExecutableSignalComparison } from './nautilus/nautilusTelegramAlerts.js';
import { getTechnicalScoreSemantics } from './analysis/scoreSemantics.js';
import { pendingReversalBlocker, validateExecutionAuthority } from './analysis/executionDecision.js';
import { CANDLE_TIMEFRAME_MS } from './analysis/candleIntegrity.js';
import { hasLiveInputProvenance } from './analysis/marketDataContract.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const AUTO_SIGNAL_INTERVAL_MINUTES = 15;
const MIN_SCORE = 70;
const RADAR_MIN_SCORE = 50;
const MAX_SIGNALS = 50;
const MAX_ITEM_AGE_MS = AUTO_SIGNAL_INTERVAL_MINUTES * 3 * 60 * 1000;
const liveFeedEvidence = new Map();
const PUBLISHABLE_STAGES = new Set(['ENTRY', 'EXECUTABLE']);
const WATCHLIST_STAGES = new Set(['WATCHING', 'PRE_MOVEMENT', 'WAIT_CONFIRMATION', 'SETUP', 'SCOUT_READY']);
const SIGNAL_TIER_LABELS = {
  ELITE: 'Elite',
  HIGH_CONFIDENCE: 'Confluencia tecnica alta',
  AGGRESSIVE_RADAR: 'Agressivo/Radar'
};

function classifySignalTier({ stage, score, executionBlocked }) {
  const normalizedStage = String(stage || '').toUpperCase();
  const numericScore = Number(score || 0);
  if (normalizedStage === 'EXECUTABLE' && executionBlocked !== true && numericScore >= 85) return 'ELITE';
  if (PUBLISHABLE_STAGES.has(normalizedStage) && executionBlocked !== true && numericScore >= 70) return 'HIGH_CONFIDENCE';
  return 'AGGRESSIVE_RADAR';
}

function buildTierSummary(signals = [], watchlist = []) {
  const all = [...signals, ...watchlist];
  const tiers = {
    elite: all.filter(item => item.signalTier === 'ELITE'),
    highConfidence: all.filter(item => item.signalTier === 'HIGH_CONFIDENCE'),
    aggressiveRadar: all.filter(item => item.signalTier === 'AGGRESSIVE_RADAR')
  };
  return {
    tiers,
    tierCounts: {
      elite: tiers.elite.length,
      highConfidence: tiers.highConfidence.length,
      aggressiveRadar: tiers.aggressiveRadar.length
    }
  };
}

function feedKey(market, mode) {
  return `auto_signal_feed_${market}_${mode}`;
}

function provenanceRequired(market) {
  return market === 'spot' || market === 'futures';
}

function feedEvidenceKey(item) {
  return JSON.stringify([item.id, item.symbol, item.market, item.exchangeSource, item.direction, item.timeframe, item.score,
    item.entry, item.entryLow, item.entryHigh, item.stopLoss, item.takeProfit1, item.takeProfit2, item.takeProfit3]);
}

function unverifiedFeedItem(item) {
  return { ...item, readyToTrade: false, executionBlocked: true,
    executionBlockers: [...new Set([...(Array.isArray(item.executionBlockers) ? item.executionBlockers : []), 'DATA_PROVENANCE_REVALIDATION_REQUIRED'])],
    technicalEligibility: 'NOT_CONFIRMED', technicalEligibilityReason: 'DATA_PROVENANCE_REVALIDATION_REQUIRED',
    revalidationRequired: true, executionPermission: 'NOT_EVALUATED', signalTier: 'AGGRESSIVE_RADAR',
    signalTierLabel: SIGNAL_TIER_LABELS.AGGRESSIVE_RADAR };
}

function eligibleFeedProofs(snapshot, rawResults, observedAt) {
  const matches = new Map();
  for (const raw of rawResults) {
    const quality = raw?.inputDataQuality, identity = raw?.analysisIdentity;
    if (!hasLiveInputProvenance(quality, observedAt) || raw?.dataQualityGate?.executionAllowed !== true || !identity ||
        String(identity.symbol || '').toUpperCase() !== String(quality.symbol || '').toUpperCase() ||
        String(identity.exchange || '').toLowerCase() !== String(quality.exchange || '').toLowerCase() ||
        identity.marketType !== quality.marketType || quality.marketType !== snapshot.market) continue;
    const item = buildAutoSignalFeedItem(raw, { market: snapshot.market, generatedAt: snapshot.generatedAt });
    const tf = item?.timeframe === 'multi' ? '1h' : item?.timeframe;
    const expected = String(quality.symbol).toUpperCase(), pair = expected.split(':')[0];
    const permittedSymbols = [expected, pair, pair.replace(/[^A-Z0-9]/g, ''), pair.split('/')[0]];
    if (!item?.readyToTrade || !quality.requiredTimeframes.includes(tf) || !permittedSymbols.includes(item.symbol) ||
        (item.exchangeSource && item.exchangeSource.toLowerCase() !== String(quality.exchange).toLowerCase())) continue;
    matches.set(feedEvidenceKey(item), { quality, gate: raw.dataQualityGate });
  }
  return matches;
}

function storeLiveFeedEvidence(snapshot, proofs) {
  const signals = new Map();
  for (const item of snapshot.signals || []) {
    const proof = proofs.get(feedEvidenceKey(item));
    if (proof) signals.set(item.id, { serialized: JSON.stringify(item), ...proof });
  }
  liveFeedEvidence.set(feedKey(snapshot.market, snapshot.mode), { generatedAt: snapshot.generatedAt, signals });
}

function hasLiveFeedEvidence(snapshot, item, now) {
  const record = liveFeedEvidence.get(feedKey(snapshot.market, snapshot.mode));
  const proof = record?.generatedAt === snapshot.generatedAt ? record.signals.get(item.id) : null;
  return Boolean(proof && proof.gate?.executionAllowed === true && proof.serialized === JSON.stringify(item) && hasLiveInputProvenance(proof.quality, now));
}

function snapshotGeneratedAtMs(snapshot) {
  const timestamp = Date.parse(snapshot?.generatedAt || '');
  return Number.isFinite(timestamp) ? timestamp : 0;
}

export function selectNewestAutoSignalSnapshot(databaseSnapshot, fallbackSnapshot) {
  const databaseTime = snapshotGeneratedAtMs(databaseSnapshot);
  const fallbackTime = snapshotGeneratedAtMs(fallbackSnapshot);

  if (fallbackTime > databaseTime) return fallbackSnapshot;
  return databaseSnapshot || fallbackSnapshot || null;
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

function feedItemKey(item = {}) {
  const timeframe = String(item.timeframe || item.analysisTimeframe || '15m').toLowerCase();
  return `${item.exchangeSource || 'UNKNOWN'}:${item.market || 'UNKNOWN'}:${item.symbol}:${item.direction}:${timeframe}`;
}

export function mergeFeedItems(existingSnapshot, newSnapshot, now) {
  const signalsMap = new Map();
  const watchlistMap = new Map();
  const historyMap = new Map();

  // 1. Load same-day existing items
  if (existingSnapshot) {
    if (Array.isArray(existingSnapshot.signals)) {
      for (const sig of existingSnapshot.signals) {
        historyMap.set(feedItemKey(sig), { ...sig, readyToTrade: false, revalidationRequired: true, executionPermission: 'NOT_EVALUATED' });
      }
    }
    if (Array.isArray(existingSnapshot.watchlist)) {
      for (const wl of existingSnapshot.watchlist) {
        historyMap.set(feedItemKey(wl), { ...wl, readyToTrade: false, revalidationRequired: true, executionPermission: 'NOT_EVALUATED' });
      }
    }
  }
  for (const item of existingSnapshot?.history || []) {
    if (!historyMap.has(feedItemKey(item))) {
      historyMap.set(feedItemKey(item), { ...item, readyToTrade: false, revalidationRequired: true, executionPermission: 'NOT_EVALUATED' });
    }
  }

  // 2. Merge new items
  if (newSnapshot) {
    if (Array.isArray(newSnapshot.signals)) {
      for (const sig of newSnapshot.signals) {
        const key = feedItemKey(sig);
        const previous = historyMap.get(key);
        const preserveNexusMatch = sig.exchangeSource && previous?.nexusMatchCheckedAt;
        signalsMap.set(key, preserveNexusMatch
          ? {
            ...sig,
            nexusMatch: previous.nexusMatch,
            nexusMatchCheckedAt: previous.nexusMatchCheckedAt
          }
          : sig);
        // Remove from watchlist if it became an active signal
        watchlistMap.delete(key);
        historyMap.delete(key);
      }
    }
    if (Array.isArray(newSnapshot.watchlist)) {
      for (const wl of newSnapshot.watchlist) {
        const key = feedItemKey(wl);
        // Only add to watchlist if it's not already an active signal in this scan or previous scans today
        if (!signalsMap.has(key)) {
          watchlistMap.set(key, wl);
          historyMap.delete(key);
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

  return { signals, watchlist, history: [...historyMap.values()].slice(0, MAX_SIGNALS) };
}

function buildNexusMatchRequest(item = {}, rawSignal = {}) {
  return {
    market: item.market,
    symbol: item.symbol,
    direction: item.direction,
    timeframe: item.timeframe,
    publishedAt: item.publishedAt,
    confirmedPrice: numberOrNull(
      rawSignal.currentPrice,
      rawSignal.price,
      rawSignal.lastPrice,
      rawSignal.ticker?.last,
      rawSignal.asset?.price,
      item.entry
    ),
    entry: item.entry,
    structuralContext: buildNexusStructuralContext(rawSignal, rawSignal.executionPlan || {})
  };
}

async function attachNexusRadarMatches(snapshot, existingSnapshot, rawResults, now) {
  if (!Array.isArray(snapshot?.signals) || snapshot.signals.length === 0) return;
  const previousByKey = new Map((existingSnapshot?.signals || []).map(signal => [feedItemKey(signal), signal]));
  const rawById = new Map();
  for (const raw of rawResults || []) {
    const item = buildAutoSignalFeedItem(raw, { market: snapshot.market, generatedAt: snapshot.generatedAt });
    if (item?.readyToTrade) rawById.set(item.id, raw);
  }

  for (const item of snapshot.signals) {
    const previous = previousByKey.get(feedItemKey(item));
    if (item.exchangeSource && previous?.nexusMatchCheckedAt) {
      item.nexusMatch = previous.nexusMatch;
      item.nexusMatchCheckedAt = previous.nexusMatchCheckedAt;
      continue;
    }
    const match = await matchNexusDetectionForAutoSignal(buildNexusMatchRequest(item, rawById.get(item.id) || {}));
    if (match) item.nexusMatch = match;
    item.nexusMatchCheckedAt = now.toISOString();
  }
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

function executionBlockersOf(signal = {}) {
  return Array.isArray(signal.executionBlockers)
    ? signal.executionBlockers.filter(Boolean).map(value => String(value))
    : [];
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
  const originalStage = stageOf(signal);
  const reversalBlocker = pendingReversalBlocker(signal.entryTiming);
  const stage = reversalBlocker && PUBLISHABLE_STAGES.has(originalStage) ? 'WAIT_CONFIRMATION' : originalStage;
  const radarObservation = signal.radarOnly === true;
  const observationDirection = String(signal.observationalDirection || '').toUpperCase();
  const direction = radarObservation && signal.rawSignal === 'NO_TRADE' && stage === 'WATCHING' &&
    ['LONG', 'SHORT'].includes(observationDirection)
    ? observationDirection
    : directionOf(signal);
  if (radarObservation && stage !== 'WATCHING') return null;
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
  const blockedByGuard = signal.blockedByGuard === true;
  const planQuality = assessAutoscanPlanQuality(signal);
  const executionBlockers = [...new Set([
    ...executionBlockersOf(signal),
    ...planQuality.blockers,
    ...(reversalBlocker ? [reversalBlocker] : []),
    ...(radarObservation ? ['RADAR_OBSERVATION_ONLY'] : [])
  ])];
  const executionBlocked = executionBlockers.length > 0;
  const signalTier = classifySignalTier({ stage, score, executionBlocked });
  const timeframe = String(
    signal.decisionTimeframe ||
    signal.analysisTimeframe ||
    signal.executionTF ||
    signal.timeframe ||
    signal.executionPlan?.timeframe ||
    '15m'
  ).toLowerCase();

  const symbol = String(signal.symbol || '').toUpperCase();
  const publishableStage = PUBLISHABLE_STAGES.has(stage);
  const watchlistStage = WATCHLIST_STAGES.has(stage);
  const minimumScore = publishableStage ? MIN_SCORE : RADAR_MIN_SCORE;
  if (!symbol || !direction || (!publishableStage && !watchlistStage) || score < minimumScore) return null;
  if (publishableStage && blockedByGuard) return null;
  if (!hasValidGeometry(direction, entry, stop, tp1)) return null;
  const entryRange = extractEntryRange(signal, entry, direction, stop, tp1);
  if (!hasValidRangeGeometry(direction, entryRange, stop, tp1)) return null;
  const riskEntry = conservativeEntryForRisk(direction, entryRange, entry);
  const safeTp2 = tp2 && (direction === 'LONG' ? tp2 > tp1 : tp2 < tp1) ? tp2 : null;
  const safeTp3 = tp3 && (direction === 'LONG' ? tp3 > (safeTp2 || tp1) : tp3 < (safeTp2 || tp1)) ? tp3 : null;

  const reportedRiskReward = ratioOrNull(signal.riskReward, signal.tradeStrategy?.riskReward, signal.executionQuality?.riskReward) || calculateRiskReward(direction, riskEntry, stop, tp1);
  const conservativeRiskReward = calculateRiskReward(direction, riskEntry, stop, tp1);
  const detectedAt = signal.detectedAt || signal.updatedAt || signal.timestamp || context.generatedAt || new Date().toISOString();
  const invalidation = signal.entryConditions?.whenNotToEnter ||
    signal.detailedAnalysis?.operationalPlan?.invalidation ||
    signal.executionPlan?.nextAction ||
    signal.noTradeReason ||
    `Cancelar o plano se o preço atingir o stop em ${stop}.`;
  const technicalAuthority = validateExecutionAuthority(signal, signal.executionMode || 'FULL');
  const quality = signal.inputDataQuality;
  const required = Array.isArray(quality?.requiredTimeframes) ? quality.requiredTimeframes : [];
  const deadlines = required.map(tf => {
    const close = quality?.timeframes?.[tf]?.lastClosedAt;
    const duration = CANDLE_TIMEFRAME_MS[tf];
    return typeof close === 'number' && Number.isFinite(close) && duration ? close + duration + 60000 : null;
  });
  const technicalValidUntil = required.length && deadlines.every(value => value !== null) ? Math.min(...deadlines) : null;

  return {
    id: `${symbol}:${direction}:${timeframe}:${entry}`,
    symbol,
    market: normalizeMarket(signal.marketType || context.market),
    exchangeSource: ['binance', 'bybit'].includes(String(signal.chartIndicatorSnapshot?.exchange || signal.exchange || '').toLowerCase())
      ? String(signal.chartIndicatorSnapshot?.exchange || signal.exchange).toLowerCase() : null,
    direction,
    directionLabel: radarObservation
      ? (direction === 'LONG' ? 'HIPOTESE DE ALTA' : 'HIPOTESE DE BAIXA')
      : (direction === 'LONG' ? 'COMPRA' : 'VENDA'),
    ...(radarObservation ? { officialDirection: signal.rawSignal ?? null, directionAuthority: 'OBSERVATIONAL_ONLY' } : {}),
    stage,
    readyToTrade: publishableStage && !executionBlocked,
    revalidationRequired: false,
    technicalEligibility: !radarObservation && technicalAuthority.allowed && technicalValidUntil !== null && Date.now() <= technicalValidUntil ? 'ELIGIBLE' : 'NOT_CONFIRMED',
    technicalEligibilityReason: radarObservation ? 'RADAR_OBSERVATION_ONLY' : technicalAuthority.reason || (technicalValidUntil === null ? 'DATA_FRESHNESS_UNVERIFIABLE' : Date.now() > technicalValidUntil ? 'DATA_STALE' : null),
    technicalValidUntil,
    executionPermission: 'NOT_EVALUATED',
    signalTier,
    signalTierLabel: SIGNAL_TIER_LABELS[signalTier],
    executionBlocked,
    executionBlockers,
    blockedReason: executionBlockers[0] || null,
    blockedReasonText: executionBlockers[0] ? translateDecisionReason(executionBlockers[0]) : null,
    score: Math.round(score),
    scoreSemantics: signal.scoreSemantics || getTechnicalScoreSemantics(),
    auxiliaryOpinion: signal.auxiliaryOpinion || null,
    indicatorSnapshotId: signal.chartIndicatorSnapshot?.snapshotId || null,
    setup: signal.setupType || signal.setup?.name || signal.setupQuality || signal.marketRegime?.dominantRegime || 'Setup técnico',
    timeframe,
    analysisTimeframe: timeframe,
    signalRoute: signal.autoscanRoute || (timeframe === '5m' ? 'FAST_5M' : 'STRUCTURAL_15M'),
    planQuality,
    entry,
    entryLow: entryRange.low,
    entryHigh: entryRange.high,
    entryRange: {
      low: entryRange.low,
      high: entryRange.high,
      source: entryRange.source
    },
    stopLoss: stop,
    takeProfit1: tp1,
    takeProfit2: safeTp2,
    takeProfit3: safeTp3,
    riskReward: reportedRiskReward,
    riskRewardShadow: {
      mode: 'OBSERVATIONAL',
      rangeSource: entryRange.source,
      referenceEntry: entry,
      conservativeEntry: riskEntry,
      reported: reportedRiskReward,
      referenceTp1: calculateRiskReward(direction, entry, stop, tp1),
      conservativeTp1: conservativeRiskReward,
      conservativeTp2: safeTp2 ? calculateRiskReward(direction, riskEntry, stop, safeTp2) : null,
      differs: reportedRiskReward != null && conservativeRiskReward != null && reportedRiskReward !== conservativeRiskReward
    },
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

  if (item.executionBlocked === true) {
    return { allowed: false, reason: item.blockedReason || 'AUTO_SIGNAL_EXECUTION_BLOCKED', item, signal: null };
  }

  if (item.readyToTrade !== true) {
    return {
      allowed: false,
      reason: 'AUTO_SIGNAL_NOT_ENTRY_READY',
      item,
      signal: null
    };
  }

  if (item.executionBlocked === true) {
    return {
      allowed: false,
      reason: item.blockedReason || 'AUTO_SIGNAL_EXECUTION_BLOCKED',
      item,
      signal: null
    };
  }

  const authority = validateExecutionAuthority(signal, signal.executionMode || 'FULL');
  if (!authority.allowed) return { allowed: false, reason: authority.reason, item, signal: null };
  const targets = [item.takeProfit1, item.takeProfit2, item.takeProfit3].filter(value => Number(value) > 0);
  const executionPlan = {
    ...(signal.executionPlan || {}),
    direction: item.direction,
    state: item.stage,
    executionContract: 'AUTO_SIGNAL_FEED',
    levels: {
      ...(signal.executionPlan?.levels || {}),
      entry: item.entry,
      entryLow: item.entryLow,
      entryHigh: item.entryHigh,
      entryRange: item.entryRange,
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
    entryLow: item.entryLow,
    entryHigh: item.entryHigh,
    entryRange: item.entryRange,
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
      entryLow: item.entryLow,
      entryHigh: item.entryHigh,
      entryRange: item.entryRange,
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
      entryLow: item.entryLow,
      entryHigh: item.entryHigh,
      entryRange: item.entryRange,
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
    const currentFast = contract.signal.autoscanRoute === 'FAST_5M';
    const existingFast = existing?.signal?.autoscanRoute === 'FAST_5M';
    if (!existing || (currentFast && !existingFast) || (currentFast === existingFast && currentScore > existingScore)) {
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
  const intervalMinutes = normalizedMarket === 'futures'
    ? getAutoscan5mIntervalMinutes()
    : AUTO_SIGNAL_INTERVAL_MINUTES;
  const rawResults = Array.isArray(scanResult.feedResults)
    ? scanResult.feedResults
    : (Array.isArray(scanResult.results) ? scanResult.results : []);
  const readySignals = new Map();
  const watchedSetups = new Map();

  for (const result of rawResults) {
    const item = buildAutoSignalFeedItem(result, { market: normalizedMarket, generatedAt });
    if (!item || item.market !== normalizedMarket) continue;
    const key = feedItemKey(item);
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
  const tierSummary = buildTierSummary(signals, watchlist);

  return {
    version: 'auto-signal-feed-v1',
    market: normalizedMarket,
    mode: normalizedMode,
    source,
    generatedAt,
    nextRunAt: new Date(now.getTime() + intervalMinutes * 60 * 1000).toISOString(),
    intervalMinutes,
    analyzed: Number(scanResult.analyzed || 0),
    routeSize: Number(scanResult.routeSize || scanResult.analyzed || 0),
    universe: Number(scanResult.universe || scanResult.routeSize || scanResult.analyzed || 0),
    candidates: Number(scanResult.candidates || 0),
    funnel: scanResult.funnel && typeof scanResult.funnel === 'object'
      ? scanResult.funnel
      : null,
    published: signals.length,
    watching: watchlist.length,
    signals,
    watchlist,
    tiers: tierSummary.tiers,
    tierCounts: tierSummary.tierCounts,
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
  const rawResults = Array.isArray(scanResult.feedResults) ? scanResult.feedResults : (scanResult.results || []);
  const proofs = provenanceRequired(snapshot.market) ? eligibleFeedProofs(snapshot, rawResults, now.getTime()) : null;
  if (proofs) {
    const rejected = snapshot.signals.filter(item => !proofs.has(feedEvidenceKey(item)));
    snapshot.signals = snapshot.signals.filter(item => proofs.has(feedEvidenceKey(item)));
    snapshot.watchlist = [...snapshot.watchlist, ...rejected.map(unverifiedFeedItem)];
  }
  const newlyGeneratedSignals = [...snapshot.signals];
  const key = feedKey(snapshot.market, snapshot.mode);

  // Load existing snapshot
  const stored = await Settings.findOne({ key }).lean();
  const existingSnapshot = stored?.value || null;

  await attachNexusRadarMatches(snapshot, existingSnapshot, rawResults, now);

  // Merge signals and watchlist
  const { signals, watchlist, history } = mergeFeedItems(existingSnapshot, snapshot, now);

  snapshot.signals = signals;
  snapshot.watchlist = watchlist;
  snapshot.history = history;
  snapshot.published = signals.length;
  snapshot.watching = watchlist.length;
  const tierSummary = buildTierSummary(signals, watchlist);
  snapshot.tiers = tierSummary.tiers;
  snapshot.tierCounts = tierSummary.tierCounts;
  if (proofs) storeLiveFeedEvidence(snapshot, proofs);

  try {
    await Settings.findOneAndUpdate(
      { key },
      { value: snapshot, updatedAt: now },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  } catch (dbErr) {
    logger.error(`[AUTO-SIGNAL-FEED] Falha de banco ao salvar snapshot no Atlas: ${dbErr.message}`);
  }

  // Salvar backup local no disco como fallback
  try {
    const dataDir = path.join(__dirname, '../../../data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const fallbackPath = path.join(dataDir, `auto_signal_feed_fallback_${snapshot.market}_${snapshot.mode}.json`);
    fs.writeFileSync(fallbackPath, JSON.stringify(snapshot, null, 2), 'utf8');
  } catch (backupErr) {
    logger.error(`[AUTO-SIGNAL-FEED] Falha ao gravar backup local em disco: ${backupErr.message}`);
  }

  logger.info(`[AUTO-SIGNAL-FEED] ${snapshot.market}/${snapshot.mode}: ${snapshot.published} entrada(s), ${snapshot.watching} setup(s) em observacao (acumulado do dia).`);
  for (const signal of newlyGeneratedSignals) {
    void notifyExecutableSignalComparison(signal).catch(error => {
      logger.warn(`[NAUTILUS-TELEGRAM] Alerta não bloqueante falhou: ${error.message}`);
    });
  }
  return snapshot;
}

export async function getAutoSignalFeed({ market = 'spot', mode = 'safe', now = new Date() } = {}) {
  const normalizedMarket = normalizeMarket(market);
  if (!normalizedMarket) {
    logger.error(`[AUTO-SIGNAL-FEED] getAutoSignalFeed abortado: mercado inválido "${market}"`);
    throw new Error(`Mercado inválido para feed: ${market}`);
  }
  const normalizedMode = normalizeMode(mode);

  let stored = null;
  let dbFailed = false;

  // 1. Tentar ler do MongoDB
  try {
    stored = await Settings.findOne({ key: feedKey(normalizedMarket, normalizedMode) }).lean();
  } catch (err) {
    logger.error(`[AUTO-SIGNAL-FEED] Falha de banco ao ler feed para ${normalizedMarket}/${normalizedMode}: ${err.message}`);
    dbFailed = true;
  }

  // 2. Se o banco falhar ou se não retornar nada, tentar carregar do fallback local em disco
  let fallbackSnapshot = null;
  try {
    const fallbackPath = path.join(__dirname, '../../../data', `auto_signal_feed_fallback_${normalizedMarket}_${normalizedMode}.json`);
    if (fs.existsSync(fallbackPath)) {
      fallbackSnapshot = JSON.parse(fs.readFileSync(fallbackPath, 'utf8'));
    }
  } catch (fallbackErr) {
    logger.error(`[AUTO-SIGNAL-FEED] Falha ao carregar backup local de disco: ${fallbackErr.message}`);
  }

  const databaseSnapshot = stored?.value || null;
  const snapshot = selectNewestAutoSignalSnapshot(databaseSnapshot, fallbackSnapshot);
  if (snapshot === fallbackSnapshot && snapshotGeneratedAtMs(fallbackSnapshot) > snapshotGeneratedAtMs(databaseSnapshot)) {
    logger.info(`[AUTO-SIGNAL-FEED] Usando snapshot local mais recente para ${normalizedMarket}/${normalizedMode}.`);
  }

  if (!snapshot?.generatedAt) {
    return {
      market: normalizedMarket,
      mode: normalizedMode,
      intervalMinutes: normalizedMarket === 'futures'
        ? getAutoscan5mIntervalMinutes()
        : AUTO_SIGNAL_INTERVAL_MINUTES,
      status: dbFailed ? 'DATABASE_WRITE_FAILED' : 'WAITING_FIRST_SCAN',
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
      tiers: { elite: [], highConfidence: [], aggressiveRadar: [] },
      tierCounts: { elite: 0, highConfidence: 0, aggressiveRadar: 0 },
    };
  }

  if (provenanceRequired(normalizedMarket) && (snapshot.market !== normalizedMarket || snapshot.mode !== normalizedMode)) {
    return { market: normalizedMarket, mode: normalizedMode, status: 'DATA_IDENTITY_MISMATCH',
      generatedAt: null, nextRunAt: null, intervalMinutes: normalizedMarket === 'futures'
        ? getAutoscan5mIntervalMinutes() : AUTO_SIGNAL_INTERVAL_MINUTES,
      analyzed: 0, routeSize: 0, universe: 0, candidates: 0, published: 0, watching: 0,
      signals: [], watchlist: [], history: [], tiers: { elite: [], highConfidence: [], aggressiveRadar: [] },
      tierCounts: { elite: 0, highConfidence: 0, aggressiveRadar: 0 } };
  }

  const stale = isSnapshotStale(snapshot.generatedAt, now);

  // Rastrear falha do scanner (a partir do scannerV2)
  let scannerFailed = false;
  try {
    const { getLastScanError } = await import('./scanner/scannerV2.js');
    const scanError = getLastScanError();
    if (scanError && (Date.now() - new Date(scanError.timestamp).getTime() < 30 * 60 * 1000)) {
      scannerFailed = true;
    }
  } catch (_) {}

  // Determinar status do feed
  let status = 'ACTIVE';
  if (dbFailed) {
    status = 'DATABASE_WRITE_FAILED';
  } else if (scannerFailed) {
    status = 'SCANNER_FAILED';
  } else if (stale) {
    status = 'STALE';
  } else if ((snapshot.signals || []).length === 0 && (snapshot.watchlist || []).length === 0) {
    status = 'NO_SIGNALS';
  }

  // Se o status indicar erro operacional (DATABASE_WRITE_FAILED, SCANNER_FAILED ou STALE),
  // nós NÃO esvaziamos os sinais, retornando-os mesmo desatualizados para evitar tela vazia de forma robusta.
  let signals = [];
  let watchlist = [];

  signals = snapshot.signals || [];
  watchlist = snapshot.watchlist || [];
  const history = [...(snapshot.history || [])].map(item => provenanceRequired(normalizedMarket)
    ? { ...item, readyToTrade: false, technicalEligibility: 'NOT_CONFIRMED', revalidationRequired: true, executionPermission: 'NOT_EVALUATED' }
    : item);
  const currentCycle = item => {
    const durations = { '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000 };
    const duration = durations[String(item.timeframe || item.analysisTimeframe || '').toLowerCase()];
    const observed = Date.parse(item.lastSeenAt);
    const nowMs = now.getTime();
    return Boolean(duration && Number.isFinite(observed) && nowMs >= observed && nowMs < (Math.floor(observed / duration) + 1) * duration &&
      item.lastSeenAt === snapshot.generatedAt && isSameDayInTz(item.detectedAt, now) && isItemFresh(item, now));
  };
  const unavailable = status !== 'ACTIVE' && status !== 'NO_SIGNALS';
  const retainCurrent = items => items.filter(item => {
    if (provenanceRequired(normalizedMarket) && item.market !== normalizedMarket) {
      history.push({ ...unverifiedFeedItem(item), technicalEligibilityReason: 'DATA_FEED_ITEM_MARKET_MISMATCH' });
      return false;
    }
    if (!unavailable && currentCycle(item) && Number.isFinite(item.technicalValidUntil) && now.getTime() <= item.technicalValidUntil) return true;
    history.push({ ...item, readyToTrade: false, ...(provenanceRequired(normalizedMarket) ? { technicalEligibility: 'NOT_CONFIRMED' } : {}),
      revalidationRequired: true, executionPermission: 'NOT_EVALUATED' });
    return false;
  });
  const safeItem = item => {
    if (provenanceRequired(normalizedMarket) && (item.readyToTrade === true || item.technicalEligibility === 'ELIGIBLE') &&
        !hasLiveFeedEvidence(snapshot, item, now.getTime())) return unverifiedFeedItem(item);
    const checked = item.executionBlocked === true || item.executionBlockers?.length
      ? { ...item, readyToTrade: false, technicalEligibility: 'NOT_CONFIRMED', revalidationRequired: true } : item;
    return provenanceRequired(normalizedMarket) ? { ...checked, executionPermission: 'NOT_EVALUATED' } : checked;
  };
  const checkedSignals = retainCurrent(signals).map(safeItem);
  const checkedWatchlist = retainCurrent(watchlist).map(safeItem);
  signals = provenanceRequired(normalizedMarket) ? checkedSignals.filter(item => item.readyToTrade === true) : checkedSignals;
  watchlist = provenanceRequired(normalizedMarket)
    ? [...checkedWatchlist, ...checkedSignals.filter(item => item.readyToTrade !== true)] : checkedWatchlist;
  const tierSummary = buildTierSummary(signals, watchlist);

  return {
    ...snapshot,
    status,
    published: signals.length,
    watching: watchlist.length,
    signals,
    watchlist,
    history: history.slice(0, MAX_SIGNALS),
    tiers: tierSummary.tiers,
    tierCounts: tierSummary.tierCounts,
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
