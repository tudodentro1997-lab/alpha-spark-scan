import { AndrosIntelligentLearningStat } from '../../models/AndrosIntelligentLearningStat.js';

export function buildLearningStatRecordsFromTimeline(timeline) {
  if (!timeline) return [];
  const regime = inferRegime(timeline);
  return (timeline.leadLag || []).map(item => ({
    market: timeline.market,
    symbol: timeline.symbol,
    timeframe: timeline.primaryTimeframe,
    eventType: timeline.eventType,
    indicator: item.indicator,
    role: item.status,
    regime,
    confirmed: Boolean(timeline.confirmed),
    failed: Boolean(timeline.failed),
    inconclusive: Boolean(timeline.inconclusive),
    movePct: Number(timeline.movePct || 0),
    mfePct: Number(timeline.maxFavorableMovePct || 0),
    maePct: Number(timeline.maxAdverseMovePct || 0),
    timelineId: timeline._id || null
  }));
}

export async function updateLearningStatsFromTimeline(timeline) {
  const records = buildLearningStatRecordsFromTimeline(timeline);
  let updated = 0;
  let skipped = 0;
  for (const record of records) {
    const timelineKey = record.timelineId ? String(record.timelineId) : null;
    const current = await AndrosIntelligentLearningStat.findOne({
      market: record.market,
      symbol: record.symbol,
      timeframe: record.timeframe,
      eventType: record.eventType,
      indicator: record.indicator,
      role: record.role,
      regime: record.regime
    }).lean();
    const sourceTimelineKeys = Array.isArray(current?.sourceTimelineKeys) ? current.sourceTimelineKeys : [];
    if (timelineKey && sourceTimelineKeys.includes(timelineKey)) {
      skipped += 1;
      continue;
    }

    const nextOccurrences = Number(current?.occurrences || 0) + 1;
    const nextConfirmed = Number(current?.confirmedOutcomes || 0) + (record.confirmed ? 1 : 0);
    const nextFailed = Number(current?.failedOutcomes || 0) + (record.failed ? 1 : 0);
    const nextInconclusive = Number(current?.inconclusiveOutcomes || 0) + (record.inconclusive ? 1 : 0);
    const nextSourceTimelineKeys = timelineKey ? [...sourceTimelineKeys, timelineKey].slice(-1000) : sourceTimelineKeys.slice(-1000);

    await AndrosIntelligentLearningStat.findOneAndUpdate(
      {
        market: record.market,
        symbol: record.symbol,
        timeframe: record.timeframe,
        eventType: record.eventType,
        indicator: record.indicator,
        role: record.role,
        regime: record.regime
      },
      {
        ...record,
        occurrences: nextOccurrences,
        confirmedOutcomes: nextConfirmed,
        failedOutcomes: nextFailed,
        inconclusiveOutcomes: nextInconclusive,
        avgMovePct: rollingAverage(current?.avgMovePct, current?.occurrences, record.movePct),
        avgMFEPct: rollingAverage(current?.avgMFEPct, current?.occurrences, record.mfePct),
        avgMAEPct: rollingAverage(current?.avgMAEPct, current?.occurrences, record.maePct),
        confirmationRate: nextOccurrences ? nextConfirmed / nextOccurrences : 0,
        failureRate: nextOccurrences ? nextFailed / nextOccurrences : 0,
        sampleStage: classifySampleStage(nextOccurrences),
        lastTimelineId: record.timelineId,
        sourceTimelineKeys: nextSourceTimelineKeys,
        lastUpdatedAt: new Date()
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    updated += 1;
  }
  return { updated, skipped };
}

export async function listLearningStats(query = {}) {
  const filter = {};
  if (query.market) filter.market = String(query.market).toLowerCase();
  if (query.symbol) filter.symbol = String(query.symbol).trim().toUpperCase();
  if (query.timeframe) filter.timeframe = String(query.timeframe);
  if (query.eventType) filter.eventType = String(query.eventType);
  if (query.indicator) filter.indicator = String(query.indicator);
  return AndrosIntelligentLearningStat.find(filter)
    .sort({ occurrences: -1, confirmationRate: -1, lastUpdatedAt: -1 })
    .limit(Number(query.limit || 100))
    .lean();
}

export function classifySampleStage(occurrences) {
  if (occurrences < 10) return 'initial_observation';
  if (occurrences < 30) return 'forming_hypothesis';
  if (occurrences < 100) return 'probable_pattern';
  if (occurrences < 300) return 'strong_pattern';
  return 'consolidated_pattern';
}

function rollingAverage(previousAvg, previousCount, nextValue) {
  const prevCount = Number(previousCount || 0);
  const prevAvg = Number(previousAvg || 0);
  const value = Number(nextValue || 0);
  return ((prevAvg * prevCount) + value) / (prevCount + 1);
}

function inferRegime(timeline) {
  const anchor = (timeline.windows || []).find(w => w.offsetMinutes === 0 && w.available)
    || (timeline.windows || []).find(w => w.available);
  if (!anchor) return 'unknown';
  if (anchor.trend === 'range') return 'range';
  if (anchor.volatility === 'expanding') return 'high_volatility';
  if (anchor.volatility === 'compressed') return 'low_volatility';
  if (/bullish/.test(String(anchor.trend))) return 'bullish_trend';
  if (/bearish/.test(String(anchor.trend))) return 'bearish_trend';
  return 'mixed';
}
