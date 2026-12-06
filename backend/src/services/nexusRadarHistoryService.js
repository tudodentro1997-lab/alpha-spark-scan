import { NexusRadarDetection } from '../models/NexusRadarDetection.js';
import { notifyRadarObservation } from './signalTelegramAlertService.js';
import { Radar } from '../models/Radar.js';
import logger from '../utils/logger.js';

export const NEXUS_TIMEFRAME_COMPATIBILITY = {
  '5m': ['5m', '15m'],
  '15m': ['5m', '15m', '1h'],
  '1h': ['15m', '1h', '4h'],
  '4h': ['1h', '4h', '1d'],
  '1d': ['4h', '1d']
};

const MAX_AGE_MS_BY_TIMEFRAME = {
  '5m': 2 * 60 * 60 * 1000,
  '15m': 6 * 60 * 60 * 1000,
  '1h': 24 * 60 * 60 * 1000,
  '4h': 72 * 60 * 60 * 1000,
  '1d': 7 * 24 * 60 * 60 * 1000
};

const MATCHABLE_STATUSES = new Set(['VALID', 'COMPLETED']);

export function normalizeNexusSymbol(value = '') {
  return String(value || '')
    .toUpperCase()
    .split(':')[0]
    .replace(/[^A-Z0-9]/g, '');
}

export function normalizeNexusExchange(value = '') {
  return String(value || '').trim().toLowerCase();
}

export function normalizeNexusTimeframe(value = '15m') {
  const normalized = String(value || '15m').trim().toLowerCase();
  if (normalized === '1d' || normalized === 'd' || normalized === '1day') return '1d';
  return NEXUS_TIMEFRAME_COMPATIBILITY[normalized] ? normalized : '15m';
}

export function getCompatibleNexusTimeframes(timeframe) {
  return NEXUS_TIMEFRAME_COMPATIBILITY[normalizeNexusTimeframe(timeframe)] || ['15m'];
}

export function getNexusMatchMaxAgeMs(timeframe) {
  const normalized = normalizeNexusTimeframe(timeframe);
  const key = `NEXUS_RADAR_MATCH_MAX_AGE_${normalized.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_MINUTES`;
  const configuredMinutes = Number(process.env[key]);
  if (Number.isFinite(configuredMinutes) && configuredMinutes > 0) return configuredMinutes * 60 * 1000;
  return MAX_AGE_MS_BY_TIMEFRAME[normalized];
}

function finitePositive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function normalizedText(value) {
  return String(value || '').trim().toUpperCase();
}

function directionOf(value) {
  const normalized = normalizedText(value);
  return normalized === 'LONG' || normalized === 'SHORT' ? normalized : null;
}

function normalizeNexusMarket(value = '') {
  const market = String(value || '').trim().toLowerCase();
  return market === 'spot' || market === 'futures' ? market : '';
}

function toValidDate(value, fallback = null) {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : fallback;
}

function uniqueHistoricalReasons(values = []) {
  const seen = new Set();
  return values
    .flatMap(value => Array.isArray(value) ? value : [value])
    .map(value => typeof value === 'object' ? (value?.code || value?.reason || value?.label || '') : value)
    .map(value => String(value || '').trim())
    .filter(value => {
      if (!value || seen.has(value)) return false;
      seen.add(value);
      return true;
    })
    .slice(0, 8);
}

export function extractNexusDetectionReasons(analysis = {}, executionPlan = {}) {
  return uniqueHistoricalReasons([
    executionPlan?.displayReasons,
    executionPlan?.reasons,
    (analysis?.scoreBreakdown || []).map(item => item?.reason || item),
    analysis?.earlyMove?.reasons,
    analysis?.movementLifecycle?.reasons,
    analysis?.entryTiming?.reasons
  ]);
}

/**
 * Preserve blockers from the exact first Radar analysis. This is historical
 * capture only; it does not evaluate or create a new blocker.
 */
export function extractNexusDetectionBlockers(analysis = {}, executionPlan = {}) {
  return uniqueHistoricalReasons([
    analysis?.executionBlockers,
    analysis?.blockers,
    analysis?.entryTiming?.blockers,
    executionPlan?.blockers,
    executionPlan?.checks?.blockers,
    executionPlan?.entryTiming?.blockers,
    executionPlan?.scout?.blockers,
    executionPlan?.scoutCandidate?.blockers
  ]);
}

export function buildNexusStructuralContext(analysis = {}, executionPlan = {}) {
  const levels = executionPlan?.levels || analysis?.executionPlan?.levels || {};
  const zone = levels.entryZone || analysis.entryZone || analysis.tradeStrategy?.entryZone || {};
  return {
    trend: normalizedText(analysis.marketRegime?.trendDirection || analysis.marketRegime?.direction || analysis.trendDirection),
    setupType: normalizedText(analysis.setupType || analysis.setup?.name),
    route: normalizedText(executionPlan.route?.key || analysis.routeKey || analysis.marketRegime?.dominantRegime),
    breakoutType: normalizedText(analysis.breakoutType || analysis.pattern?.type),
    entryLow: finitePositive(levels.entryLow || zone.low || zone.bottom || analysis.entryLow),
    entryHigh: finitePositive(levels.entryHigh || zone.high || zone.top || analysis.entryHigh),
    keyLevel: finitePositive(levels.keyLevel || analysis.keyLevel)
  };
}

function hasContradictoryContext(detection = {}, signal = {}) {
  const left = detection.structuralContext || {};
  const right = signal.structuralContext || {};
  for (const key of ['trend', 'setupType', 'route', 'breakoutType']) {
    if (left[key] && right[key] && normalizedText(left[key]) !== normalizedText(right[key])) return true;
  }
  const detectedLevel = finitePositive(left.keyLevel);
  const confirmedLevel = finitePositive(right.keyLevel);
  if (detectedLevel && confirmedLevel && Math.abs(detectedLevel - confirmedLevel) / detectedLevel > 0.03) return true;
  return false;
}

function contextSimilarity(detection = {}, signal = {}) {
  const left = detection.structuralContext || {};
  const right = signal.structuralContext || {};
  let score = 0;
  for (const key of ['trend', 'setupType', 'route', 'breakoutType']) {
    if (left[key] && right[key] && normalizedText(left[key]) === normalizedText(right[key])) score += 1;
  }
  return score;
}

export function calculateNexusMovementPercent(direction, detectedPrice, confirmedPrice) {
  const start = finitePositive(detectedPrice);
  const end = finitePositive(confirmedPrice);
  if (!start || !end || !directionOf(direction)) return null;
  const raw = directionOf(direction) === 'LONG'
    ? ((end - start) / start) * 100
    : ((start - end) / start) * 100;
  return Number(raw.toFixed(4));
}

export function describeNexusMovement(movementPercent) {
  const value = Number(movementPercent);
  if (!Number.isFinite(value) || Math.abs(value) < 0.05) return 'FLAT';
  return value > 0 ? 'FAVORABLE' : 'ADVERSE';
}

export function selectBestNexusDetection(candidates = [], signal = {}) {
  const confirmedAt = new Date(signal.confirmedAt || signal.publishedAt || Date.now());
  const confirmedMs = confirmedAt.getTime();
  const normalizedSignal = {
    market: String(signal.market || '').toLowerCase(),
    normalizedSymbol: normalizeNexusSymbol(signal.symbol),
    direction: directionOf(signal.direction),
    timeframe: normalizeNexusTimeframe(signal.timeframe),
    structuralContext: signal.structuralContext || {}
  };
  if (!normalizedSignal.market || !normalizedSignal.normalizedSymbol || !normalizedSignal.direction || !Number.isFinite(confirmedMs)) return null;

  const maxAgeMs = getNexusMatchMaxAgeMs(normalizedSignal.timeframe);
  const compatibleTimeframes = getCompatibleNexusTimeframes(normalizedSignal.timeframe);
  const valid = candidates.filter(candidate => {
    const detectedAt = new Date(candidate.detectedAt).getTime();
    const validUntil = new Date(candidate.validUntil || 0).getTime();
    return String(candidate.market || '').toLowerCase() === normalizedSignal.market &&
      normalizeNexusSymbol(candidate.normalizedSymbol || candidate.symbol) === normalizedSignal.normalizedSymbol &&
      directionOf(candidate.direction) === normalizedSignal.direction &&
      compatibleTimeframes.includes(normalizeNexusTimeframe(candidate.timeframe)) &&
      MATCHABLE_STATUSES.has(normalizedText(candidate.status)) &&
      Number.isFinite(detectedAt) && detectedAt < confirmedMs && confirmedMs - detectedAt <= maxAgeMs &&
      Number.isFinite(validUntil) && validUntil >= confirmedMs &&
      finitePositive(candidate.detectedPrice) &&
      !hasContradictoryContext(candidate, normalizedSignal);
  });

  valid.sort((left, right) => {
    const leftExact = normalizeNexusTimeframe(left.timeframe) === normalizedSignal.timeframe ? 1 : 0;
    const rightExact = normalizeNexusTimeframe(right.timeframe) === normalizedSignal.timeframe ? 1 : 0;
    if (leftExact !== rightExact) return rightExact - leftExact;
    const leftContext = contextSimilarity(left, normalizedSignal);
    const rightContext = contextSimilarity(right, normalizedSignal);
    if (leftContext !== rightContext) return rightContext - leftContext;
    const leftTime = new Date(left.detectedAt).getTime();
    const rightTime = new Date(right.detectedAt).getTime();
    if (leftTime !== rightTime) return rightTime - leftTime;
    return Number(right.score || 0) - Number(left.score || 0);
  });

  return valid[0] || null;
}

export function buildNexusMatchSnapshot(detection, signal = {}) {
  if (!detection) return null;
  const confirmedAt = new Date(signal.confirmedAt || signal.publishedAt || Date.now());
  const detectedAt = new Date(detection.detectedAt);
  const leadTimeSeconds = Math.floor((confirmedAt.getTime() - detectedAt.getTime()) / 1000);
  const confirmedPrice = finitePositive(signal.confirmedPrice || signal.entry);
  const movementPercent = calculateNexusMovementPercent(signal.direction, detection.detectedPrice, confirmedPrice);
  if (!(leadTimeSeconds > 0) || !confirmedPrice || movementPercent === null) return null;
  return {
    matched: true,
    nexusDetectionId: String(detection._id),
    detectedAt: detectedAt.toISOString(),
    detectedPrice: Number(Number(detection.detectedPrice).toFixed(8)),
    confirmedPrice: Number(confirmedPrice.toFixed(8)),
    leadTimeSeconds,
    movementPercent,
    movementType: describeNexusMovement(movementPercent),
    initialScore: Math.round(Number(detection.score || 0)),
    timeframe: normalizeNexusTimeframe(detection.timeframe)
  };
}

export async function recordNexusRadarDetection({
  radarEntry,
  analysis = {},
  executionPlan = {},
  radarObservationChart = null,
  notifyObservation = notifyRadarObservation,
  captureInitialEvidence = false
} = {}) {
  const officialDirection = directionOf(radarEntry?.signal || analysis.rawSignal || analysis.signal);
  const observationDirection = directionOf(
    radarEntry?.radarObservation?.direction ||
    radarEntry?.data?.radarObservation?.direction ||
    analysis?.radarObservation?.direction
  );
  const direction = officialDirection || observationDirection;
  const directionAuthority = officialDirection ? 'OFFICIAL_ANALYSIS' : 'RADAR_OBSERVATION';
  const detectedPrice = finitePositive(radarEntry?.firstDetectedPrice || radarEntry?.lastObservedPrice);
  if (!radarEntry?._id || !direction || !detectedPrice) return null;
  const detectedAt = new Date(radarEntry.firstDetectedAt || radarEntry.createdAt || Date.now());
  const timeframe = normalizeNexusTimeframe(radarEntry.timeframe || analysis.decisionTimeframe || analysis.timeframe);
  const validUntil = new Date(detectedAt.getTime() + getNexusMatchMaxAgeMs(timeframe));
  const reasonsAtDetection = captureInitialEvidence
    ? extractNexusDetectionReasons(analysis, executionPlan)
    : [];
  const blockersAtDetection = captureInitialEvidence
    ? extractNexusDetectionBlockers(analysis, executionPlan)
    : [];
  try {
    const detection = await NexusRadarDetection.findOneAndUpdate(
      { radarEntryId: radarEntry._id },
      {
        $setOnInsert: {
          radarEntryId: radarEntry._id,
          // Legacy rows did not store exchange. Do not infer it later: a manual
          // analysis may only use historical rows whose exchange was captured.
          exchange: normalizeNexusExchange(radarEntry.exchange || analysis.exchange),
          market: String(radarEntry.marketType || analysis.marketType || '').toLowerCase(),
          symbol: String(radarEntry.symbol || analysis.symbol || '').toUpperCase(),
          normalizedSymbol: normalizeNexusSymbol(radarEntry.symbol || analysis.symbol),
          direction,
          directionAuthority,
          officialDirection: officialDirection || 'NO_TRADE',
          officialScore: Number(radarEntry.officialScore ?? analysis.score100 ?? analysis.confidenceScore ?? 0) || 0,
          timeframe,
          detectedPrice,
          score: Number(
            directionAuthority === 'RADAR_OBSERVATION'
              ? radarEntry.observationScore || analysis?.radarObservation?.score || radarEntry.firstDetectedScore || radarEntry.score100 || 0
              : radarEntry.firstDetectedScore || radarEntry.score100 || 0
          ),
          detectedAt,
          status: 'VALID',
          initialWatcherState: String(radarEntry.watcherState || executionPlan.state || ''),
          reasonsAtDetection,
          reasonsCapturedAtDetection: captureInitialEvidence && reasonsAtDetection.length > 0,
          blockersAtDetection,
          blockersCapturedAtDetection: captureInitialEvidence,
          analysisReference: String(radarEntry._id),
          invalidationPrice: finitePositive(radarEntry.invalidation || executionPlan.levels?.invalidation),
          structuralContext: buildNexusStructuralContext(analysis, executionPlan),
          validUntil,
          expiresAt: new Date(validUntil.getTime() + 24 * 60 * 60 * 1000)
        }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    if (captureInitialEvidence) {
      // This is deliberately an observation alert, not an entry signal. The
      // plan has no permission to present entry/SL/TP until the official
      // execution contract later becomes executable.
      void notifyObservation({
        ...analysis,
        symbol: radarEntry.symbol || analysis.symbol,
        marketType: radarEntry.marketType || analysis.marketType,
        exchangeSource: radarEntry.exchange || analysis.exchange,
        price: detectedPrice,
        observedAt: detectedAt.toISOString(),
        radarScore: radarEntry.observationScore || radarEntry.firstDetectedScore || radarEntry.score100 || null,
        qualityScore: radarEntry.qualityScore ?? null,
        volume24h: radarEntry.volume24h ?? analysis.volume24h ?? null,
        officialDirection: radarEntry.signal || analysis.rawSignal || analysis.signal || 'NO_TRADE',
        observationDirection,
        radarObservation: radarEntry.radarObservation || analysis.radarObservation || null,
        watcherState: radarEntry.watcherState || executionPlan.state || null,
        nextAction: radarEntry.nextAction || executionPlan.nextAction || null,
        radarObservationChart,
        opportunityId: String(radarEntry._id),
        executionPlan
      }).catch(notificationError => {
        logger.warn(`[SIGNAL-TELEGRAM] Falha ao notificar observacao ${radarEntry.symbol}: ${notificationError.message}`);
      });
    }
    return detection;
  } catch (error) {
    logger.error(`[NEXUS-RADAR-HISTORY] Falha ao registrar deteccao ${radarEntry.symbol}: ${error.message}`);
    return null;
  }
}

async function backfillActiveRadarDetections(signal = {}) {
  const confirmedAt = new Date(signal.confirmedAt || signal.publishedAt || Date.now());
  const timeframe = normalizeNexusTimeframe(signal.timeframe);
  const lowerBound = new Date(confirmedAt.getTime() - getNexusMatchMaxAgeMs(timeframe));
  try {
    const activeEntries = await Radar.find({
      status: 'MONITORING',
      marketType: String(signal.market || '').toLowerCase(),
      signal: directionOf(signal.direction),
      timeframe: { $in: getCompatibleNexusTimeframes(timeframe) },
      firstDetectedAt: { $gte: lowerBound, $lt: confirmedAt }
    })
      .select('_id symbol marketType signal timeframe firstDetectedAt firstDetectedPrice firstDetectedScore invalidation expiresAt executionPlan firstDetectedSetupType data')
      .limit(12)
      .lean();

    await Promise.all(activeEntries.map(entry => recordNexusRadarDetection({
      radarEntry: entry,
      analysis: {
        symbol: entry.symbol,
        marketType: entry.marketType,
        setupType: entry.firstDetectedSetupType,
        marketRegime: entry.data?.marketRegime || {}
      },
      executionPlan: entry.executionPlan || entry.data?.executionPlan || {}
    })));
  } catch (error) {
    logger.error(`[NEXUS-RADAR-HISTORY] Falha ao importar slots ativos para ${signal.symbol}: ${error.message}`);
  }
}

export async function matchNexusDetectionForAutoSignal(signal = {}) {
  const confirmedAt = new Date(signal.confirmedAt || signal.publishedAt || Date.now());
  const timeframe = normalizeNexusTimeframe(signal.timeframe);
  const lowerBound = new Date(confirmedAt.getTime() - getNexusMatchMaxAgeMs(timeframe));
  const query = {
    market: String(signal.market || '').toLowerCase(),
    normalizedSymbol: normalizeNexusSymbol(signal.symbol),
    direction: directionOf(signal.direction),
    timeframe: { $in: getCompatibleNexusTimeframes(timeframe) },
    status: { $in: [...MATCHABLE_STATUSES] },
    detectedAt: { $gte: lowerBound, $lt: confirmedAt },
    validUntil: { $gte: confirmedAt }
  };
  if (!query.market || !query.normalizedSymbol || !query.direction) return null;
  try {
    await backfillActiveRadarDetections({ ...signal, confirmedAt, timeframe });
    const candidates = await NexusRadarDetection.find(query)
      .sort({ detectedAt: -1, score: -1 })
      .limit(12)
      .lean();
    const selected = selectBestNexusDetection(candidates, { ...signal, confirmedAt, timeframe });
    if (candidates.length > 1 && !selected) {
      logger.warn(`[NEXUS-RADAR-HISTORY] Correspondencias ambiguas rejeitadas para ${signal.symbol}.`);
    }
    return buildNexusMatchSnapshot(selected, { ...signal, confirmedAt });
  } catch (error) {
    logger.error(`[NEXUS-RADAR-HISTORY] Falha ao consultar historico para ${signal.symbol}: ${error.message}`);
    return null;
  }
}

function buildLiveRadarDetectionCandidate(entry = {}) {
  entry = entry || {};
  const detectedAt = toValidDate(entry.firstDetectedAt || entry.createdAt);
  const detectedPrice = finitePositive(entry.firstDetectedPrice);
  if (!entry?._id || !detectedAt || !detectedPrice) return null;
  return {
    radarEntryId: entry._id,
    exchange: normalizeNexusExchange(entry.exchange),
    market: normalizeNexusMarket(entry.marketType),
    symbol: String(entry.symbol || '').toUpperCase(),
    normalizedSymbol: normalizeNexusSymbol(entry.symbol),
    direction: directionOf(entry.firstDetectedSignal || entry.signal),
    timeframe: normalizeNexusTimeframe(entry.timeframe),
    detectedPrice,
    score: Number(entry.firstDetectedScore || entry.score100 || 0),
    directionAuthority: String(entry.data?.directionAuthority || '').toUpperCase() || null,
    officialDirection: directionOf(entry.officialSignal || entry.signal),
    detectedAt,
    status: entry.status || 'MONITORING',
    initialWatcherState: entry.firstDetectedWatcherState || '',
    reasonsAtDetection: [],
    reasonsCapturedAtDetection: false,
    blockersAtDetection: [],
    blockersCapturedAtDetection: false,
    validUntil: toValidDate(entry.expiresAt),
    source: 'RADAR_LIVE_LEGACY'
  };
}

function buildStoredRadarDetectionCandidate(entry = {}) {
  const detectedAt = toValidDate(entry.detectedAt);
  const detectedPrice = finitePositive(entry.detectedPrice);
  if (!entry?.radarEntryId || !detectedAt || !detectedPrice) return null;
  return {
    radarEntryId: entry.radarEntryId,
    exchange: normalizeNexusExchange(entry.exchange),
    market: normalizeNexusMarket(entry.market),
    symbol: String(entry.symbol || '').toUpperCase(),
    normalizedSymbol: normalizeNexusSymbol(entry.normalizedSymbol || entry.symbol),
    direction: directionOf(entry.direction),
    timeframe: normalizeNexusTimeframe(entry.timeframe),
    detectedPrice,
    score: Number(entry.score || 0),
    directionAuthority: String(entry.directionAuthority || '').toUpperCase() || null,
    officialDirection: directionOf(entry.officialDirection),
    detectedAt,
    status: entry.status || 'VALID',
    initialWatcherState: String(entry.initialWatcherState || ''),
    reasonsAtDetection: uniqueHistoricalReasons(entry.reasonsAtDetection || []),
    reasonsCapturedAtDetection: entry.reasonsCapturedAtDetection === true,
    blockersAtDetection: uniqueHistoricalReasons(entry.blockersAtDetection || []),
    blockersCapturedAtDetection: entry.blockersCapturedAtDetection === true,
    validUntil: toValidDate(entry.validUntil),
    source: 'NEXUS_RADAR_DETECTION'
  };
}

function selectFirstManualRadarDetection(candidates = []) {
  return candidates
    .filter(Boolean)
    .sort((left, right) => {
      const timeDelta = left.detectedAt.getTime() - right.detectedAt.getTime();
      if (timeDelta !== 0) return timeDelta;
      // Prefer the immutable detection record when both describe the same start.
      return left.source === 'NEXUS_RADAR_DETECTION' ? -1 : 1;
    })[0] || null;
}

function calculateRawPriceChangePercent(detectedPrice, currentPrice) {
  const start = finitePositive(detectedPrice);
  const end = finitePositive(currentPrice);
  if (!start || !end) return null;
  return Number((((end - start) / start) * 100).toFixed(4));
}

function isLiveRadarActive(entry = {}, requestedAt) {
  const expiresAt = toValidDate(entry.expiresAt);
  const status = String(entry.status || '').toUpperCase();
  return status === 'MONITORING' && (!expiresAt || expiresAt.getTime() > requestedAt.getTime());
}

function buildManualRadarStatus(liveRadar, firstDetection, requestedAt, sameDirection) {
  if (!sameDirection) {
    return { raw: 'DIRECTION_CHANGED', isActive: false, source: 'INTEGRITY_GUARD' };
  }
  if (liveRadar) {
    const watcherState = String(liveRadar.watcherState || '').toUpperCase();
    const radarStatus = String(liveRadar.status || '').toUpperCase();
    const active = isLiveRadarActive(liveRadar, requestedAt);
    if (!active) {
      const terminal = ['INVALIDATED', 'CANCELLED', 'EXPIRED', 'REVERSED', 'ERROR', 'BLOCKED'].find(value => (
        value === radarStatus || value === watcherState
      ));
      // A stale live row must never make an old SCOUT/WATCHING opportunity
      // appear current just because its watcher state was not cleared yet.
      return { raw: terminal || 'EXPIRED', isActive: false, source: 'RADAR_LIVE' };
    }
    return { raw: watcherState || radarStatus || 'MONITORING', isActive: true, source: 'RADAR_LIVE' };
  }
  const validUntil = firstDetection?.validUntil;
  const isExpired = validUntil && validUntil.getTime() <= requestedAt.getTime();
  const storedStatus = String(firstDetection?.status || '').toUpperCase();
  const terminalStatus = ['INVALIDATED', 'CANCELLED', 'EXPIRED', 'REVERSED', 'ERROR'].includes(storedStatus)
    ? storedStatus
    : 'HISTORICAL';
  return {
    raw: isExpired ? 'EXPIRED' : terminalStatus,
    isActive: false,
    source: 'RADAR_HISTORY'
  };
}

/**
 * Optional enrichment for manual analysis. It reads the Radar's persisted
 * memory and never invokes the analysis engine or recomputes old evidence.
 */
export async function getManualAnalysisRadarContext({
  exchange,
  symbol,
  marketType,
  requestedAt = new Date(),
  currentPrice,
  isAdmin = false,
  unlockedSignals = []
} = {}) {
  const requestedAtDate = toValidDate(requestedAt, new Date());
  const normalizedExchange = normalizeNexusExchange(exchange);
  const normalizedMarket = normalizeNexusMarket(marketType);
  const normalizedSymbol = normalizeNexusSymbol(symbol);
  const baseContext = {
    available: true,
    found: false,
    detectedBeforeSearch: false,
    identity: {
      exchange: normalizedExchange || null,
      marketType: normalizedMarket || null,
      normalizedSymbol: normalizedSymbol || null
    },
    timeline: []
  };

  if (!normalizedExchange || !normalizedMarket || !normalizedSymbol) return baseContext;

  try {
    const [liveRadar, storedDetections] = await Promise.all([
      Radar.findOne({
        exchange: normalizedExchange,
        symbol: String(symbol || '').toUpperCase(),
        marketType: normalizedMarket
      })
        .select('_id exchange symbol marketType signal officialSignal timeframe firstDetectedAt firstDetectedPrice firstDetectedScore firstDetectedSignal firstDetectedRoute firstDetectedSetupType lastObservedPrice score100 watcherState status expiresAt lastCheckedAt lastTriggeredAt createdAt data.directionAuthority')
        .lean(),
      NexusRadarDetection.find({
        exchange: normalizedExchange,
        market: normalizedMarket,
        normalizedSymbol
      })
        .select('radarEntryId exchange market symbol normalizedSymbol direction directionAuthority officialDirection timeframe detectedPrice score detectedAt status initialWatcherState reasonsAtDetection reasonsCapturedAtDetection blockersAtDetection blockersCapturedAtDetection validUntil')
        .sort({ detectedAt: 1 })
        .limit(8)
        .lean()
    ]);

    const firstDetection = selectFirstManualRadarDetection([
      buildLiveRadarDetectionCandidate(liveRadar),
      ...(storedDetections || []).map(buildStoredRadarDetectionCandidate)
    ]);
    if (!firstDetection) return baseContext;

    const detectedBeforeSearch = firstDetection.detectedAt.getTime() < requestedAtDate.getTime();
    const liveDirection = directionOf(liveRadar?.signal);
    const firstDirection = directionOf(firstDetection.direction);
    const sameDirection = !liveDirection || !firstDirection || liveDirection === firstDirection;
    const radarEntryId = String(firstDetection.radarEntryId || liveRadar?._id || '');
    const unlockedSet = new Set((unlockedSignals || []).map(value => String(value)));
    const detailed = isAdmin === true || (radarEntryId && unlockedSet.has(`radar_${radarEntryId}`));
    const status = buildManualRadarStatus(liveRadar, firstDetection, requestedAtDate, sameDirection);

    const context = {
      ...baseContext,
      found: true,
      detectedBeforeSearch,
      visibility: {
        detailed,
        reason: detailed ? null : 'RADAR_DETAIL_LOCKED'
      },
      status,
      integrity: {
        sameDirection,
        reason: sameDirection ? null : 'RADAR_DIRECTION_CHANGED'
      }
    };

    const rawPriceChangePct = calculateRawPriceChangePercent(firstDetection.detectedPrice, currentPrice);
    const contextualMovePct = calculateNexusMovementPercent(firstDirection, firstDetection.detectedPrice, currentPrice);
    const evidenceAvailable = firstDetection.reasonsCapturedAtDetection === true && firstDetection.reasonsAtDetection.length > 0;
    const blockersAvailable = firstDetection.blockersCapturedAtDetection === true;
    const historicalBlockers = blockersAvailable ? firstDetection.blockersAtDetection : [];
    const blockerSet = new Set(historicalBlockers);
    const historicalEvidence = evidenceAvailable
      ? firstDetection.reasonsAtDetection.filter(reason => !blockerSet.has(reason))
      : [];
    const primaryReason = historicalEvidence[0] || null;

    // Safe teaser for locked users. It contains no score history, full reason
    // list, timeline, or later confirmations.
    context.teaser = {
      firstDetection: {
        detectedAt: firstDetection.detectedAt.toISOString(),
        price: Number(Number(firstDetection.detectedPrice).toFixed(8)),
        direction: firstDirection,
        directionAuthority: firstDetection.directionAuthority || 'HISTORICAL_UNKNOWN',
        officialDirection: firstDetection.officialDirection || null,
        timeframe: firstDetection.timeframe
      },
      current: {
        price: finitePositive(currentPrice),
        rawPriceChangePct,
        contextualMovePct,
        contextualMovement: contextualMovePct === null ? null : describeNexusMovement(contextualMovePct)
      },
      primaryReason,
      evidenceCount: evidenceAvailable ? historicalEvidence.length : null,
      evidenceAvailable,
      premiumDetailsAvailable: true
    };

    if (!detailed) return context;

    context.firstDetection = {
      detectedAt: firstDetection.detectedAt.toISOString(),
      price: Number(Number(firstDetection.detectedPrice).toFixed(8)),
      score: Number(firstDetection.score || 0),
      direction: firstDirection,
      directionAuthority: firstDetection.directionAuthority || 'HISTORICAL_UNKNOWN',
      officialDirection: firstDetection.officialDirection || null,
      timeframe: firstDetection.timeframe,
      route: liveRadar?.firstDetectedRoute || null,
      setupType: liveRadar?.firstDetectedSetupType || null,
      initialWatcherState: firstDetection.initialWatcherState || null,
      reasons: evidenceAvailable ? firstDetection.reasonsAtDetection : [],
      evidence: historicalEvidence,
      blockers: historicalBlockers,
      blockersAvailable,
      evidenceCount: historicalEvidence.length,
      reasonsAvailable: evidenceAvailable,
      source: firstDetection.source
    };
    context.current = {
      price: finitePositive(currentPrice),
      rawPriceChangePct,
      contextualMovePct,
      contextualMovement: contextualMovePct === null ? null : describeNexusMovement(contextualMovePct)
    };

    if (liveRadar && sameDirection) {
      context.latestDetection = {
        observedAt: (toValidDate(liveRadar.lastCheckedAt || liveRadar.lastTriggeredAt || liveRadar.firstDetectedAt) || requestedAtDate).toISOString(),
        price: finitePositive(liveRadar.lastObservedPrice),
        score: Number(liveRadar.score100 || 0),
        status: String(liveRadar.watcherState || liveRadar.status || '').toUpperCase() || null
      };
    }

    // A first detection is the only historical event whose timestamp/evidence
    // are immutable today. Do not synthesize watcher transitions from state.
    context.timeline = [{
      type: 'RADAR_DETECTED',
      at: firstDetection.detectedAt.toISOString(),
      reasons: historicalEvidence,
      blockers: historicalBlockers
    }];
    return context;
  } catch (error) {
    logger.warn(`[NEXUS-RADAR-HISTORY] Contexto manual indisponivel para ${symbol}: ${error.message}`);
    return {
      ...baseContext,
      available: false,
      reason: 'RADAR_CONTEXT_UNAVAILABLE'
    };
  }
}

export async function getNexusRadarMatchStats() {
  const pipeline = [
    { $match: { key: { $regex: /^auto_signal_feed_/ } } },
    { $unwind: '$value.signals' },
    { $project: { signal: '$value.signals' } },
    { $facet: {
      totals: [{ $group: { _id: null, totalSignals: { $sum: 1 }, matchedSignals: { $sum: { $cond: ['$signal.nexusMatch.matched', 1, 0] } } } }],
      matched: [{ $match: { 'signal.nexusMatch.matched': true } }],
      byAsset: [{ $match: { 'signal.nexusMatch.matched': true } }, { $group: { _id: '$signal.symbol', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 20 }],
      byTimeframe: [{ $match: { 'signal.nexusMatch.matched': true } }, { $group: { _id: '$signal.nexusMatch.timeframe', count: { $sum: 1 } } }],
      byDirection: [{ $match: { 'signal.nexusMatch.matched': true } }, { $group: { _id: '$signal.direction', count: { $sum: 1 } } }]
    } }
  ];
  const [result] = await (await import('../models/Settings.js')).Settings.aggregate(pipeline);
  const matched = result?.matched || [];
  const totals = result?.totals?.[0] || {};
  return {
    totalSignals: totals.totalSignals || 0,
    matchedSignals: totals.matchedSignals || 0,
    matchRatePercent: totals.totalSignals ? Number(((totals.matchedSignals / totals.totalSignals) * 100).toFixed(2)) : 0,
    averageLeadTimeSeconds: Math.round(matched.reduce((sum, item) => sum + Number(item.signal?.nexusMatch?.leadTimeSeconds || 0), 0) / (matched.length || 1)),
    averageMovementPercent: Number((matched.reduce((sum, item) => sum + Number(item.signal?.nexusMatch?.movementPercent || 0), 0) / (matched.length || 1)).toFixed(4)),
    byAsset: result?.byAsset || [],
    byTimeframe: result?.byTimeframe || [],
    byDirection: result?.byDirection || []
  };
}
