import { AndrosIntelligentPatternAggregate } from '../../models/AndrosIntelligentPatternAggregate.js';
import { buildMarketStatePatternRecord } from './androsIntelligentMarketStateService.js';
import { classifySampleStage } from './androsIntelligentStatsService.js';

export function buildPatternAggregateRecordsFromTimeline(timeline, observation = {}) {
  const record = buildMarketStatePatternRecord(timeline, observation);
  if (!record) return [];

  const common = {
    market: record.market,
    eventType: record.eventType,
    expectedDirection: record.expectedDirection || 'neutral',
    regime: record.regime || null,
    confirmed: record.confirmed,
    failed: record.failed,
    inconclusive: record.inconclusive,
    movePct: Number(record.movePct || 0),
    mfePct: Number(record.mfePct || 0),
    maePct: Number(record.maePct || 0),
    numericSample: record.numericSample,
    sequenceSample: record.sequenceSample,
    state: record.state,
    timelineId: record.timelineId || null
  };

  return [
    {
      ...common,
      scopeType: 'symbol',
      symbol: record.symbol,
      assetClass: record.assetClass,
      timeframe: record.timeframe
    },
    {
      ...common,
      scopeType: 'asset_class',
      symbol: null,
      assetClass: record.assetClass,
      timeframe: record.timeframe
    },
    {
      ...common,
      scopeType: 'market',
      symbol: null,
      assetClass: null,
      timeframe: record.timeframe
    },
    {
      ...common,
      scopeType: 'global_event',
      symbol: null,
      assetClass: null,
      timeframe: null
    }
  ];
}

export async function updatePatternAggregatesFromTimeline(timeline, observation = {}) {
  const records = buildPatternAggregateRecordsFromTimeline(timeline, observation);
  let updated = 0;
  let skipped = 0;

  for (const record of records) {
    const result = await upsertAggregateRecord(record);
    if (result?.skipped) skipped += 1;
    else updated += 1;
  }

  return { updated, skipped };
}

export async function listPatternAggregates(query = {}) {
  const filter = {};
  if (query.scopeType) filter.scopeType = String(query.scopeType);
  if (query.market) filter.market = String(query.market).toLowerCase();
  if (query.symbol) filter.symbol = String(query.symbol).trim().toUpperCase();
  if (query.assetClass) filter.assetClass = String(query.assetClass);
  if (query.timeframe) filter.timeframe = String(query.timeframe);
  if (query.eventType) filter.eventType = String(query.eventType);
  if (query.expectedDirection) filter.expectedDirection = String(query.expectedDirection);
  if (query.regime) filter.regime = String(query.regime);

  return AndrosIntelligentPatternAggregate.find(filter)
    .sort({ occurrences: -1, confirmationRate: -1, lastUpdatedAt: -1 })
    .limit(Number(query.limit || 100))
    .lean();
}

async function upsertAggregateRecord(record) {
  const timelineKey = record.timelineId ? String(record.timelineId) : null;
  const filter = {
    scopeType: record.scopeType,
    market: record.market,
    symbol: record.symbol ?? null,
    assetClass: record.assetClass ?? null,
    timeframe: record.timeframe ?? null,
    eventType: record.eventType,
    expectedDirection: record.expectedDirection,
    regime: record.regime ?? null
  };
  const current = await AndrosIntelligentPatternAggregate.findOne(filter).lean();
  const sourceTimelineKeys = Array.isArray(current?.sourceTimelineKeys) ? current.sourceTimelineKeys : [];
  if (timelineKey && sourceTimelineKeys.includes(timelineKey)) {
    return { skipped: true };
  }

  const nextOccurrences = Number(current?.occurrences || 0) + 1;
  const nextConfirmed = Number(current?.confirmedOutcomes || 0) + (record.confirmed ? 1 : 0);
  const nextFailed = Number(current?.failedOutcomes || 0) + (record.failed ? 1 : 0);
  const nextInconclusive = Number(current?.inconclusiveOutcomes || 0) + (record.inconclusive ? 1 : 0);
  const confirmationRate = nextOccurrences ? nextConfirmed / nextOccurrences : 0;
  const failureRate = nextOccurrences ? nextFailed / nextOccurrences : 0;
  const indicatorSamples = [...(current?.indicatorSamples || []), record.numericSample].filter(Boolean).slice(-500);
  const sequenceSamples = [...(current?.sequenceSamples || []), record.sequenceSample].filter(Boolean).slice(-500);
  const nextSourceTimelineKeys = timelineKey ? [...sourceTimelineKeys, timelineKey].slice(-1000) : sourceTimelineKeys.slice(-1000);
  const sampleStage = classifySampleStage(nextOccurrences);

  return AndrosIntelligentPatternAggregate.findOneAndUpdate(
    filter,
    {
      ...filter,
      occurrences: nextOccurrences,
      confirmedOutcomes: nextConfirmed,
      failedOutcomes: nextFailed,
      inconclusiveOutcomes: nextInconclusive,
      confirmationRate,
      failureRate,
      avgMovePct: rollingAverage(current?.avgMovePct, current?.occurrences, record.movePct),
      avgMFEPct: rollingAverage(current?.avgMFEPct, current?.occurrences, record.mfePct),
      avgMAEPct: rollingAverage(current?.avgMAEPct, current?.occurrences, record.maePct),
      indicatorSamples,
      sequenceSamples,
      indicatorStats: buildIndicatorStats(indicatorSamples),
      sequenceStats: buildSequenceStats(sequenceSamples),
      bestConditions: record.confirmed ? compactConditions(record) : current?.bestConditions || {},
      worstConditions: record.failed ? compactConditions(record) : current?.worstConditions || {},
      sampleStage,
      confidence: classifyAggregateConfidence(nextOccurrences, confirmationRate),
      lastTimelineId: record.timelineId,
      sourceTimelineKeys: nextSourceTimelineKeys,
      lastUpdatedAt: new Date()
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
}

function compactConditions(record) {
  return {
    before: record.state?.before || null,
    anchor: record.state?.anchor || null,
    sample: record.numericSample || null,
    outcome: record.sequenceSample?.outcome || null
  };
}

function classifyAggregateConfidence(occurrences, confirmationRate) {
  if (occurrences < 10) return 'hypothesis';
  if (occurrences < 30) return 'low';
  if (occurrences < 100) return confirmationRate >= 0.58 ? 'medium' : 'low';
  return confirmationRate >= 0.62 ? 'high' : confirmationRate >= 0.55 ? 'medium' : 'low';
}

function buildIndicatorStats(samples = []) {
  return {
    before: buildStatsGroup(samples.map(sample => sample?.before)),
    anchor: buildStatsGroup(samples.map(sample => sample?.anchor)),
    delta: buildStatsGroup(samples.map(sample => sample?.delta))
  };
}

function buildSequenceStats(samples = []) {
  const valid = samples.filter(Boolean);
  return {
    before: buildStatsGroup(valid.map(sample => sample.before)),
    anchor: buildStatsGroup(valid.map(sample => sample.anchor)),
    after: buildStatsGroup(valid.map(sample => sample.after)),
    lateAfter: buildStatsGroup(valid.map(sample => sample.lateAfter)),
    outcome: {
      movePct: statsFor(valid.map(sample => sample.outcome?.movePct)),
      maxFavorableMovePct: statsFor(valid.map(sample => sample.outcome?.maxFavorableMovePct)),
      maxAdverseMovePct: statsFor(valid.map(sample => sample.outcome?.maxAdverseMovePct))
    },
    leadLag: summarizeLeadLag(valid)
  };
}

function buildStatsGroup(windows = []) {
  const fields = ['price', 'rsi', 'macdHistogram', 'adx', 'atrPct', 'volumeRatio', 'bodyPct', 'rangePct', 'upperWickPct', 'lowerWickPct', 'pricePct'];
  return fields.reduce((acc, field) => {
    const stats = statsFor(windows.map(window => window?.[field]));
    if (stats) acc[field] = stats;
    return acc;
  }, {});
}

function summarizeLeadLag(samples = []) {
  const summary = {};
  for (const sample of samples) {
    for (const item of sample.leadLag || []) {
      const key = item.indicator || 'unknown';
      if (!summary[key]) summary[key] = { anticipated: 0, confirmed: 0, lagged: 0, failed: 0, neutral: 0, total: 0 };
      if (summary[key][item.status] == null) summary[key][item.status] = 0;
      summary[key][item.status] += 1;
      summary[key].total += 1;
    }
  }
  return summary;
}

function statsFor(values = []) {
  const nums = values.map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  if (!nums.length) return null;
  const sum = nums.reduce((total, value) => total + value, 0);
  return {
    count: nums.length,
    min: nums[0],
    p25: quantile(nums, 0.25),
    median: quantile(nums, 0.5),
    p75: quantile(nums, 0.75),
    max: nums[nums.length - 1],
    avg: sum / nums.length
  };
}

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  const next = sorted[base + 1];
  return next == null ? sorted[base] : sorted[base] + rest * (next - sorted[base]);
}

function rollingAverage(previousAvg, previousCount, nextValue) {
  const prevCount = Number(previousCount || 0);
  const prevAvg = Number(previousAvg || 0);
  const value = Number(nextValue || 0);
  return ((prevAvg * prevCount) + value) / (prevCount + 1);
}
