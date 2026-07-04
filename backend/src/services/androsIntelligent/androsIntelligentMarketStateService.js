import { AndrosIntelligentMarketStatePattern } from '../../models/AndrosIntelligentMarketStatePattern.js';
import { classifySampleStage } from './androsIntelligentStatsService.js';

export function buildMarketStatePatternRecord(timeline, observation = {}) {
  if (!timeline) return null;
  const anchor = pickAnchorWindow(timeline);
  const before = pickBeforeWindow(timeline);
  if (!anchor && !before) return null;

  const state = normalizeMarketState({ anchor, before });
  const numericSample = buildNumericIndicatorSample({ anchor, before });
  const sequenceSample = buildSequenceSample(timeline);
  const timeframeContext = normalizeTimeframeContext(observation?.evidence?.context);
  const assetTags = normalizeAssetTags(timeline.market, timeline.symbol, observation?.assetTags || observation?.evidence?.assetTags);
  const assetClass = classifyAssetClass(timeline.market, timeline.symbol, assetTags);
  const regime = inferStateRegime(state, timeframeContext);
  const stateSignature = buildMacroStateSignature({ state, timeframeContext, regime, assetClass });
  const detailedStateSignature = buildDetailedStateSignature({ state, timeframeContext, regime, assetClass });
  const sequenceSignature = buildSequenceSignature({ sequenceSample, state, timeframeContext, regime, assetClass });

  return {
    market: timeline.market,
    symbol: timeline.symbol,
    assetClass,
    assetTags,
    timeframe: timeline.primaryTimeframe,
    eventType: timeline.eventType,
    expectedDirection: timeline.expectedDirection || 'neutral',
    movementClass: timeline.movementClass || 'unknown',
    regime,
    signatureVersion: 'macro-v1',
    stateSignature,
    detailedStateSignature,
    sequenceSignature,
    state,
    numericSample,
    sequenceSample,
    timeframeContext,
    confirmed: Boolean(timeline.confirmed),
    failed: Boolean(timeline.failed),
    inconclusive: Boolean(timeline.inconclusive),
    movePct: Number(timeline.movePct || 0),
    mfePct: Number(timeline.maxFavorableMovePct || 0),
    maePct: Number(timeline.maxAdverseMovePct || 0),
    timelineId: timeline._id || null
  };
}

export async function updateMarketStatePatternsFromTimeline(timeline, observation = {}) {
  const record = buildMarketStatePatternRecord(timeline, observation);
  if (!record) return { updated: 0 };

  const filter = {
    market: record.market,
    symbol: record.symbol,
    assetClass: record.assetClass,
    signatureVersion: record.signatureVersion,
    timeframe: record.timeframe,
    eventType: record.eventType,
    expectedDirection: record.expectedDirection,
    stateSignature: record.stateSignature
  };
  const current = await AndrosIntelligentMarketStatePattern.findOne(filter).lean();
  const timelineKey = record.timelineId ? String(record.timelineId) : null;
  const sourceTimelineKeys = Array.isArray(current?.sourceTimelineKeys) ? current.sourceTimelineKeys : [];
  if (timelineKey && sourceTimelineKeys.includes(timelineKey)) {
    return { updated: 0, skipped: 1 };
  }

  const nextOccurrences = Number(current?.occurrences || 0) + 1;
  const nextConfirmed = Number(current?.confirmedOutcomes || 0) + (record.confirmed ? 1 : 0);
  const nextFailed = Number(current?.failedOutcomes || 0) + (record.failed ? 1 : 0);
  const nextInconclusive = Number(current?.inconclusiveOutcomes || 0) + (record.inconclusive ? 1 : 0);
  const confirmationRate = nextOccurrences ? nextConfirmed / nextOccurrences : 0;
  const failureRate = nextOccurrences ? nextFailed / nextOccurrences : 0;
  const sampleStage = classifySampleStage(nextOccurrences);
  const indicatorSamples = [...(current?.indicatorSamples || []), record.numericSample]
    .filter(Boolean)
    .slice(-300);
  const sequenceSamples = [...(current?.sequenceSamples || []), record.sequenceSample]
    .filter(Boolean)
    .slice(-300);
  const indicatorStats = buildIndicatorStats(indicatorSamples);
  const sequenceStats = buildSequenceStats(sequenceSamples);
  const sequenceVariants = updateSequenceVariants(current?.sequenceVariants || [], record);
  const mismatchRate = calculateMismatchRate({ sequenceVariants, nextOccurrences, nextFailed, nextInconclusive });
  const adaptiveStatus = classifyAdaptiveStatus({ nextOccurrences, confirmationRate, failureRate, mismatchRate });
  const lastReorganizationNote = buildReorganizationNote({ record, adaptiveStatus, mismatchRate, failureRate, sequenceVariants });
  const nextSourceTimelineKeys = timelineKey ? [...sourceTimelineKeys, timelineKey].slice(-1000) : sourceTimelineKeys.slice(-1000);

  await AndrosIntelligentMarketStatePattern.findOneAndUpdate(
    filter,
    {
      ...filter,
      assetTags: record.assetTags,
      signatureVersion: record.signatureVersion,
      movementClass: record.movementClass,
      regime: record.regime,
      detailedStateSignature: record.detailedStateSignature,
      sequenceSignature: record.sequenceSignature,
      state: record.state,
      indicatorSamples,
      indicatorStats,
      sequenceSamples,
      sequenceStats,
      sequenceVariants,
      timeframeContext: record.timeframeContext,
      occurrences: nextOccurrences,
      confirmedOutcomes: nextConfirmed,
      failedOutcomes: nextFailed,
      inconclusiveOutcomes: nextInconclusive,
      confirmationRate,
      failureRate,
      mismatchRate,
      adaptiveStatus,
      lastReorganizationNote,
      avgMovePct: rollingAverage(current?.avgMovePct, current?.occurrences, record.movePct),
      avgMFEPct: rollingAverage(current?.avgMFEPct, current?.occurrences, record.mfePct),
      avgMAEPct: rollingAverage(current?.avgMAEPct, current?.occurrences, record.maePct),
      sampleStage,
      learnedSummary: buildLearnedSummary({
        record,
        occurrences: nextOccurrences,
        confirmationRate,
        failureRate,
        sampleStage,
        adaptiveStatus,
        mismatchRate
      }),
      lastTimelineId: record.timelineId,
      sourceTimelineKeys: nextSourceTimelineKeys,
      lastUpdatedAt: new Date()
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  return { updated: 1, skipped: 0 };
}

export async function listMarketStatePatterns(query = {}) {
  const filter = {};
  if (query.market) filter.market = String(query.market).toLowerCase();
  if (query.assetClass) filter.assetClass = String(query.assetClass);
  if (query.assetTag) filter.assetTags = String(query.assetTag);
  if (query.symbol) filter.symbol = String(query.symbol).trim().toUpperCase();
  if (query.timeframe) filter.timeframe = String(query.timeframe);
  if (query.eventType) filter.eventType = String(query.eventType);
  if (query.expectedDirection) filter.expectedDirection = String(query.expectedDirection);
  if (query.regime) filter.regime = String(query.regime);

  return AndrosIntelligentMarketStatePattern.find(filter)
    .sort({ occurrences: -1, confirmationRate: -1, lastUpdatedAt: -1 })
    .limit(Number(query.limit || 100))
    .lean();
}

function pickAnchorWindow(timeline) {
  return (timeline.windows || []).find(window => window.available && window.offsetMinutes === 0)
    || (timeline.windows || []).find(window => window.available && window.offsetMinutes > 0)
    || null;
}

function pickBeforeWindow(timeline) {
  return (timeline.windows || [])
    .filter(window => window.available && window.offsetMinutes < 0)
    .sort((a, b) => Math.abs(a.offsetMinutes) - Math.abs(b.offsetMinutes))[0]
    || null;
}

function normalizeMarketState({ anchor, before }) {
  const reference = anchor || before || {};
  const previous = before || anchor || {};
  return {
    before: {
      candleMove: previous.candleMove || 'unknown',
      candleDirection: previous.candleDirection || 'unknown',
      rsiZone: rsiZone(previous.rsi),
      macdState: macdState(previous.macdHistogram),
      adxStrength: adxStrength(previous.adx),
      emaState: previous.emaState || 'unknown',
      volumeState: volumeState(previous.volumeRatio),
      structureBias: previous.structureBias || 'unknown',
      trend: previous.trend || 'unknown',
      volatility: previous.volatility || 'unknown'
    },
    anchor: {
      candleMove: reference.candleMove || 'unknown',
      candleDirection: reference.candleDirection || 'unknown',
      bodySize: bodySize(reference.bodyPct),
      rangeSize: rangeSize(reference.rangePct),
      wickProfile: wickProfile(reference),
      rsiZone: rsiZone(reference.rsi),
      macdState: macdState(reference.macdHistogram),
      adxStrength: adxStrength(reference.adx),
      atrState: atrState(reference.atrPct),
      emaState: reference.emaState || 'unknown',
      volumeState: volumeState(reference.volumeRatio),
      structureBias: reference.structureBias || 'unknown',
      trend: reference.trend || 'unknown',
      volatility: reference.volatility || 'unknown',
      candlePattern: reference.candlePattern || 'none',
      chartPattern: reference.chartPattern || 'none'
    }
  };
}

function buildNumericIndicatorSample({ anchor, before }) {
  const previous = before || anchor || {};
  const reference = anchor || before || {};
  return {
    before: numericWindow(previous),
    anchor: numericWindow(reference),
    delta: {
      pricePct: diff(reference.price, previous.price),
      rsi: diff(reference.rsi, previous.rsi),
      macdHistogram: diff(reference.macdHistogram, previous.macdHistogram),
      adx: diff(reference.adx, previous.adx),
      atrPct: diff(reference.atrPct, previous.atrPct),
      volumeRatio: diff(reference.volumeRatio, previous.volumeRatio),
      bodyPct: diff(reference.bodyPct, previous.bodyPct),
      rangePct: diff(reference.rangePct, previous.rangePct)
    }
  };
}

function buildSequenceSample(timeline = {}) {
  const windows = Array.isArray(timeline.windows) ? timeline.windows : [];
  const before = pickSequenceWindow(windows, window => window.offsetMinutes < 0, 'closest_to_anchor');
  const anchor = pickSequenceWindow(windows, window => window.offsetMinutes === 0, 'closest_to_anchor')
    || pickSequenceWindow(windows, window => window.offsetMinutes > 0, 'closest_to_anchor');
  const after = pickSequenceWindow(windows, window => window.offsetMinutes > 0, 'closest_to_anchor');
  const lateAfter = pickSequenceWindow(windows, window => window.offsetMinutes > 0, 'furthest_from_anchor');

  return {
    before: sequenceWindow(before),
    anchor: sequenceWindow(anchor),
    after: sequenceWindow(after),
    lateAfter: sequenceWindow(lateAfter),
    outcome: {
      label: timeline.outcomeLabel || null,
      confirmed: Boolean(timeline.confirmed),
      failed: Boolean(timeline.failed),
      inconclusive: Boolean(timeline.inconclusive),
      movePct: numberOrNull(timeline.movePct),
      maxFavorableMovePct: numberOrNull(timeline.maxFavorableMovePct),
      maxAdverseMovePct: numberOrNull(timeline.maxAdverseMovePct),
      movementClass: timeline.movementClass || 'unknown'
    },
    leadLag: (timeline.leadLag || []).map(item => ({
      indicator: item.indicator,
      status: item.status,
      firstOffsetMinutes: item.firstOffsetMinutes ?? null
    }))
  };
}

function pickSequenceWindow(windows, predicate, mode) {
  const available = windows.filter(window => window.available && predicate(window));
  if (!available.length) return null;
  return available.sort((a, b) => {
    if (mode === 'furthest_from_anchor') return Math.abs(b.offsetMinutes) - Math.abs(a.offsetMinutes);
    return Math.abs(a.offsetMinutes) - Math.abs(b.offsetMinutes);
  })[0];
}

function sequenceWindow(window = null) {
  if (!window) return null;
  return {
    offsetMinutes: window.offsetMinutes,
    price: numberOrNull(window.price),
    candleMove: window.candleMove || 'unknown',
    candleDirection: window.candleDirection || 'unknown',
    bodyPct: numberOrNull(window.bodyPct),
    rangePct: numberOrNull(window.rangePct),
    rsi: numberOrNull(window.rsi),
    rsiZone: rsiZone(window.rsi),
    macdHistogram: numberOrNull(window.macdHistogram),
    macdState: macdState(window.macdHistogram),
    adx: numberOrNull(window.adx),
    adxStrength: adxStrength(window.adx),
    atrPct: numberOrNull(window.atrPct),
    volumeRatio: numberOrNull(window.volumeRatio),
    volumeState: volumeState(window.volumeRatio),
    emaState: window.emaState || 'unknown',
    trend: window.trend || 'unknown',
    structureBias: window.structureBias || 'unknown',
    volatility: window.volatility || 'unknown',
    candlePattern: window.candlePattern || null,
    chartPattern: window.chartPattern || null
  };
}

function numericWindow(window = {}) {
  return {
    price: numberOrNull(window.price),
    rsi: numberOrNull(window.rsi),
    macdHistogram: numberOrNull(window.macdHistogram),
    adx: numberOrNull(window.adx),
    atrPct: numberOrNull(window.atrPct),
    volumeRatio: numberOrNull(window.volumeRatio),
    bodyPct: numberOrNull(window.bodyPct),
    rangePct: numberOrNull(window.rangePct),
    upperWickPct: numberOrNull(window.upperWickPct),
    lowerWickPct: numberOrNull(window.lowerWickPct)
  };
}

function buildIndicatorStats(samples = []) {
  return {
    before: buildStatsGroup(samples.map(sample => sample.before)),
    anchor: buildStatsGroup(samples.map(sample => sample.anchor)),
    delta: buildStatsGroup(samples.map(sample => sample.delta))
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

function buildStatsGroup(windows = []) {
  const fields = ['price', 'rsi', 'macdHistogram', 'adx', 'atrPct', 'volumeRatio', 'bodyPct', 'rangePct', 'upperWickPct', 'lowerWickPct', 'pricePct'];
  return fields.reduce((acc, field) => {
    const stats = statsFor(windows.map(window => window?.[field]));
    if (stats) acc[field] = stats;
    return acc;
  }, {});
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

function normalizeTimeframeContext(context = []) {
  const items = Array.isArray(context) ? context : [];
  const normalized = {};
  for (const item of items) {
    const timeframe = String(item?.timeframe || '').trim();
    if (!timeframe) continue;
    normalized[timeframe] = {
      trend: item.trend || 'unknown',
      rsiZone: rsiZone(item.rsi),
      structure: item.structure || 'unknown',
      volatility: item.volatility || 'unknown'
    };
  }
  return normalized;
}

function buildMacroStateSignature({ state, timeframeContext, regime, assetClass }) {
  const contextParts = ['15m', '1h', '4h', '1d']
    .filter(tf => timeframeContext[tf])
    .map(tf => `${tf}:${macroTrend(timeframeContext[tf].trend)}:${timeframeContext[tf].rsiZone}:${macroStructure(timeframeContext[tf].structure)}`);
  return [
    `assetClass=${assetClass || 'unknown'}`,
    `regime=${macroRegime(regime)}`,
    `before=${macroTrend(state.before.trend)}/${macroStructure(state.before.structureBias)}/${state.before.rsiZone}/${state.before.macdState}/${state.before.emaState}/${state.before.volumeState}`,
    `anchor=${macroTrend(state.anchor.trend)}/${macroStructure(state.anchor.structureBias)}/${state.anchor.rsiZone}/${state.anchor.macdState}/${state.anchor.emaState}/${state.anchor.adxStrength}/${state.anchor.volumeState}/${macroCandleMove(state.anchor.candleMove)}`,
    `mtf=${contextParts.join('|') || 'none'}`
  ].join(';');
}

function buildDetailedStateSignature({ state, timeframeContext, regime, assetClass }) {
  const contextParts = ['1m', '5m', '15m', '1h', '4h', '1d']
    .filter(tf => timeframeContext[tf])
    .map(tf => `${tf}:${timeframeContext[tf].trend}:${timeframeContext[tf].rsiZone}:${timeframeContext[tf].structure}`);
  return [
    `assetClass=${assetClass || 'unknown'}`,
    `regime=${regime}`,
    `before=${state.before.trend}/${state.before.structureBias}/${state.before.rsiZone}/${state.before.macdState}/${state.before.emaState}/${state.before.volumeState}`,
    `anchor=${state.anchor.trend}/${state.anchor.structureBias}/${state.anchor.rsiZone}/${state.anchor.macdState}/${state.anchor.emaState}/${state.anchor.adxStrength}/${state.anchor.volumeState}/${state.anchor.candleMove}`,
    `mtf=${contextParts.join('|') || 'none'}`
  ].join(';');
}

function macroRegime(regime = '') {
  const value = String(regime || 'unknown');
  if (value.includes('volatility')) return value;
  if (value.includes('range')) return 'range';
  if (value.includes('bullish')) return 'bullish_context';
  if (value.includes('bearish')) return 'bearish_context';
  return value || 'unknown';
}

function macroTrend(trend = '') {
  const value = String(trend || 'unknown');
  if (value.includes('bullish')) return 'bullish';
  if (value.includes('bearish')) return 'bearish';
  if (value.includes('range')) return 'range';
  return value || 'unknown';
}

function macroStructure(structure = '') {
  const value = String(structure || 'unknown');
  if (value.includes('bullish')) return 'bullish';
  if (value.includes('bearish')) return 'bearish';
  if (value.includes('mixed')) return 'mixed';
  if (value.includes('range')) return 'range';
  return value || 'unknown';
}

function macroCandleMove(move = '') {
  const value = String(move || 'unknown');
  if (value.includes('compression')) return 'compression';
  if (value.includes('rejection')) return value.includes('upper') ? 'upper_rejection' : value.includes('lower') ? 'lower_rejection' : 'rejection';
  if (value.includes('bullish')) return 'bullish';
  if (value.includes('bearish')) return 'bearish';
  return value || 'unknown';
}

function buildSequenceSignature({ sequenceSample, state, timeframeContext, regime, assetClass }) {
  const before = sequenceSample?.before || {};
  const anchor = sequenceSample?.anchor || {};
  const after = sequenceSample?.after || {};
  const leadLag = (sequenceSample?.leadLag || [])
    .filter(item => ['anticipated', 'confirmed'].includes(item.status))
    .map(item => `${item.indicator}:${item.status}:${item.firstOffsetMinutes ?? 'na'}`)
    .sort()
    .join('|') || 'none';
  const contextParts = ['15m', '1h', '4h', '1d']
    .filter(tf => timeframeContext[tf])
    .map(tf => `${tf}:${timeframeContext[tf].trend}:${timeframeContext[tf].rsiZone}`);
  return [
    `assetClass=${assetClass || 'unknown'}`,
    `regime=${regime || 'unknown'}`,
    `before=${before.trend || state.before.trend}/${before.structureBias || state.before.structureBias}/${before.rsiZone || state.before.rsiZone}/${before.macdState || state.before.macdState}/${before.volumeState || state.before.volumeState}`,
    `anchor=${anchor.candleMove || state.anchor.candleMove}/${anchor.rsiZone || state.anchor.rsiZone}/${anchor.macdState || state.anchor.macdState}/${anchor.emaState || state.anchor.emaState}/${anchor.adxStrength || state.anchor.adxStrength}`,
    `after=${after.candleMove || 'unknown'}/${after.rsiZone || 'unknown'}/${after.macdState || 'unknown'}/${after.volumeState || 'unknown'}`,
    `leadLag=${leadLag}`,
    `mtf=${contextParts.join('|') || 'none'}`
  ].join(';');
}

function updateSequenceVariants(existing = [], record) {
  const signature = record.sequenceSignature || 'unknown';
  const variants = Array.isArray(existing) ? [...existing] : [];
  const index = variants.findIndex(item => item.signature === signature);
  const current = index >= 0 ? variants[index] : {
    signature,
    occurrences: 0,
    confirmedOutcomes: 0,
    failedOutcomes: 0,
    inconclusiveOutcomes: 0,
    avgMovePct: 0,
    lastSeenAt: null,
    example: null
  };
  const nextOccurrences = Number(current.occurrences || 0) + 1;
  const next = {
    ...current,
    occurrences: nextOccurrences,
    confirmedOutcomes: Number(current.confirmedOutcomes || 0) + (record.confirmed ? 1 : 0),
    failedOutcomes: Number(current.failedOutcomes || 0) + (record.failed ? 1 : 0),
    inconclusiveOutcomes: Number(current.inconclusiveOutcomes || 0) + (record.inconclusive ? 1 : 0),
    avgMovePct: rollingAverage(current.avgMovePct, current.occurrences, record.movePct),
    confirmationRate: nextOccurrences ? (Number(current.confirmedOutcomes || 0) + (record.confirmed ? 1 : 0)) / nextOccurrences : 0,
    failureRate: nextOccurrences ? (Number(current.failedOutcomes || 0) + (record.failed ? 1 : 0)) / nextOccurrences : 0,
    lastSeenAt: new Date(),
    example: {
      before: record.sequenceSample?.before || null,
      anchor: record.sequenceSample?.anchor || null,
      after: record.sequenceSample?.after || null,
      outcome: record.sequenceSample?.outcome || null
    }
  };
  if (index >= 0) variants[index] = next;
  else variants.push(next);
  return variants
    .sort((a, b) => Number(b.occurrences || 0) - Number(a.occurrences || 0))
    .slice(0, 25);
}

function calculateMismatchRate({ sequenceVariants, nextOccurrences, nextFailed, nextInconclusive }) {
  const top = (sequenceVariants || [])[0];
  const variantMismatch = nextOccurrences ? 1 - (Number(top?.occurrences || 0) / nextOccurrences) : 0;
  const outcomeMismatch = nextOccurrences ? (Number(nextFailed || 0) + Number(nextInconclusive || 0) * 0.5) / nextOccurrences : 0;
  return Math.max(0, Math.min(1, Math.max(variantMismatch, outcomeMismatch)));
}

function classifyAdaptiveStatus({ nextOccurrences, confirmationRate, failureRate, mismatchRate }) {
  if (nextOccurrences < 10) return 'collecting';
  if (failureRate >= 0.45 || mismatchRate >= 0.55) return 'needs_reclustering';
  if (failureRate >= 0.3 || mismatchRate >= 0.4) return 'unstable';
  if (nextOccurrences >= 50 && confirmationRate >= 0.62 && mismatchRate < 0.28) return 'stable';
  return 'forming';
}

function buildReorganizationNote({ record, adaptiveStatus, mismatchRate, failureRate, sequenceVariants }) {
  if (!['unstable', 'needs_reclustering'].includes(adaptiveStatus)) return null;
  const top = (sequenceVariants || [])[0];
  const action = adaptiveStatus === 'needs_reclustering'
    ? 'reorganizar esta memoria em subpadroes'
    : 'manter como hipotese instavel ate mais amostras';
  return `${record.symbol} ${record.timeframe} ${record.eventType}: ${action}. A mesma leitura de indicadores/candles esta gerando outcomes diferentes. Mismatch ${Math.round(mismatchRate * 100)}%, falha ${Math.round(failureRate * 100)}%. Variante dominante tem ${top?.occurrences || 0} ocorrencias.`;
}

function inferStateRegime(state, timeframeContext) {
  if (state.anchor.trend === 'range') return 'range';
  if (state.anchor.volatility === 'expanding') return 'high_volatility';
  if (state.anchor.volatility === 'compressed') return 'low_volatility';
  const values = Object.values(timeframeContext || {});
  const bullish = values.filter(item => /bullish/.test(String(item.trend))).length;
  const bearish = values.filter(item => /bearish/.test(String(item.trend))).length;
  if (bullish > bearish) return 'bullish_mtf';
  if (bearish > bullish) return 'bearish_mtf';
  if (/bullish/.test(String(state.anchor.trend))) return 'bullish_primary';
  if (/bearish/.test(String(state.anchor.trend))) return 'bearish_primary';
  return 'mixed';
}

function buildLearnedSummary({ record, occurrences, confirmationRate, failureRate, sampleStage, adaptiveStatus, mismatchRate }) {
  const pct = Math.round(confirmationRate * 100);
  const failPct = Math.round(failureRate * 100);
  const mismatchPct = Math.round(Number(mismatchRate || 0) * 100);
  const stage = sampleStage === 'initial_observation' ? 'amostra inicial' : sampleStage;
  const sample = record.numericSample || {};
  const sequence = record.sequenceSample || {};
  const after = sequence.after || {};
  return `${record.symbol} (${record.assetClass}) ${record.timeframe} em ${record.eventType}: esta sequencia apareceu ${occurrences} vezes; confirmou ${pct}%, falhou ${failPct}% e tem divergencia ${mismatchPct}%. Antes: RSI ${record.state.before.rsiZone} (${formatNumber(sample.before?.rsi)}), MACD ${record.state.before.macdState} (${formatNumber(sample.before?.macdHistogram)}), EMA ${record.state.before.emaState}, volume ${record.state.before.volumeState} (${formatNumber(sample.before?.volumeRatio)}x). No evento: tendencia ${record.state.anchor.trend}, estrutura ${record.state.anchor.structureBias}, candle ${record.state.anchor.candleMove}, ADX ${formatNumber(sample.anchor?.adx)}, ATR ${formatNumber(sample.anchor?.atrPct)}%. Depois: candle ${after.candleMove || '-'}, RSI ${after.rsiZone || '-'}, MACD ${after.macdState || '-'}. Estagio: ${stage}; memoria adaptativa: ${adaptiveStatus || 'collecting'}.`;
}

function normalizeAssetTags(market, symbol, tags = []) {
  const fromPayload = Array.isArray(tags) ? tags.map(tag => String(tag).toLowerCase()).filter(Boolean) : [];
  if (fromPayload.length) return [...new Set(fromPayload)];
  const value = String(symbol || '').toUpperCase();
  if (market !== 'crypto') return [String(market || 'unknown').toLowerCase()];
  if (['BTC/USDT'].includes(value)) return ['crypto', 'btc'];
  if (['ETH/USDT'].includes(value)) return ['crypto', 'eth'];
  if (['BNB/USDT', 'SOL/USDT'].includes(value)) return ['crypto', 'large_cap'];
  if (['DOGE/USDT', 'WIF/USDT', 'PEPE/USDT', 'FLOKI/USDT'].includes(value)) return ['crypto', 'memecoin'];
  if (['FET/USDT'].includes(value)) return ['crypto', 'ai'];
  return ['crypto', 'altcoin'];
}

function classifyAssetClass(market, symbol, tags = []) {
  const normalizedMarket = String(market || 'unknown').toLowerCase();
  const value = String(symbol || '').toUpperCase();
  const tagSet = new Set((tags || []).map(tag => String(tag).toLowerCase()));
  if (normalizedMarket !== 'crypto') return normalizedMarket;
  if (value === 'BTC/USDT' || tagSet.has('btc')) return 'crypto_btc';
  if (value === 'ETH/USDT' || tagSet.has('eth')) return 'crypto_eth';
  if (tagSet.has('memecoin')) return 'crypto_memecoin';
  if (tagSet.has('large_cap')) return 'crypto_large_cap';
  if (tagSet.has('ai')) return 'crypto_ai';
  return 'crypto_altcoin';
}

function rsiZone(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 'unknown';
  if (n < 30) return 'oversold';
  if (n < 45) return 'weak';
  if (n <= 55) return 'neutral';
  if (n <= 70) return 'strong';
  return 'overbought';
}

function macdState(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 'unknown';
  if (n > 0.02) return 'positive';
  if (n < -0.02) return 'negative';
  return 'flat';
}

function adxStrength(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 'unknown';
  if (n < 18) return 'weak';
  if (n < 25) return 'developing';
  if (n < 35) return 'strong';
  return 'very_strong';
}

function volumeState(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 'unknown';
  if (n < 0.8) return 'below_average';
  if (n < 1.2) return 'normal';
  if (n < 1.8) return 'above_average';
  return 'surge';
}

function atrState(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 'unknown';
  if (n < 0.35) return 'compressed';
  if (n < 1.2) return 'normal';
  return 'expanded';
}

function bodySize(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 'unknown';
  if (n < 0.15) return 'small';
  if (n < 0.45) return 'medium';
  return 'large';
}

function rangeSize(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 'unknown';
  if (n < 0.35) return 'tight';
  if (n < 0.9) return 'normal';
  return 'wide';
}

function wickProfile(window) {
  const upper = Number(window?.upperWickPct);
  const lower = Number(window?.lowerWickPct);
  const body = Math.max(0.0001, Number(window?.bodyPct || 0));
  if (Number.isFinite(upper) && upper > body * 1.4) return 'upper_rejection';
  if (Number.isFinite(lower) && lower > body * 1.4) return 'lower_rejection';
  return 'balanced';
}

function rollingAverage(previousAvg, previousCount, nextValue) {
  const prevCount = Number(previousCount || 0);
  const prevAvg = Number(previousAvg || 0);
  const value = Number(nextValue || 0);
  return ((prevAvg * prevCount) + value) / (prevCount + 1);
}

function diff(current, previous) {
  const a = numberOrNull(current);
  const b = numberOrNull(previous);
  if (a == null || b == null) return null;
  return a - b;
}

function numberOrNull(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function formatNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(2) : '-';
}
