import { NexusRadarDetection } from '../models/NexusRadarDetection.js';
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

export async function recordNexusRadarDetection({ radarEntry, analysis = {}, executionPlan = {} } = {}) {
  const direction = directionOf(radarEntry?.signal || analysis.rawSignal || analysis.signal);
  const detectedPrice = finitePositive(radarEntry?.firstDetectedPrice || radarEntry?.lastObservedPrice);
  if (!radarEntry?._id || !direction || !detectedPrice) return null;
  const detectedAt = new Date(radarEntry.firstDetectedAt || radarEntry.createdAt || Date.now());
  const timeframe = normalizeNexusTimeframe(radarEntry.timeframe || analysis.decisionTimeframe || analysis.timeframe);
  const validUntil = new Date(detectedAt.getTime() + getNexusMatchMaxAgeMs(timeframe));
  try {
    return await NexusRadarDetection.findOneAndUpdate(
      { radarEntryId: radarEntry._id },
      {
        $setOnInsert: {
          radarEntryId: radarEntry._id,
          market: String(radarEntry.marketType || analysis.marketType || '').toLowerCase(),
          symbol: String(radarEntry.symbol || analysis.symbol || '').toUpperCase(),
          normalizedSymbol: normalizeNexusSymbol(radarEntry.symbol || analysis.symbol),
          direction,
          timeframe,
          detectedPrice,
          score: Number(radarEntry.firstDetectedScore || radarEntry.score100 || 0),
          detectedAt,
          status: 'VALID',
          analysisReference: String(radarEntry._id),
          invalidationPrice: finitePositive(radarEntry.invalidation || executionPlan.levels?.invalidation),
          structuralContext: buildNexusStructuralContext(analysis, executionPlan),
          validUntil,
          expiresAt: new Date(validUntil.getTime() + 24 * 60 * 60 * 1000)
        }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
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
