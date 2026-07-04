const EMA_STATE = { bearish: -1, mixed: 0, unknown: 0, bullish: 1 };
const STRUCTURE_STATE = { bearish: -1, mixed: 0, unknown: 0, neutral: 0, bullish: 1 };
const TREND_STATE = { bearish: -1, bearish_context: -0.7, range: 0, unknown: 0, bullish_context: 0.7, bullish: 1 };
const VOLATILITY_STATE = { compressed: -1, normal: 0, unknown: 0, expanding: 1 };
const CANDLE_DIRECTION = { bearish: -1, doji: 0, unknown: 0, bullish: 1 };

export function buildTimelineVector(timeline = {}) {
  const windows = Array.isArray(timeline.windows) ? timeline.windows.filter(window => window.available) : [];
  const before = pickWindow(windows, window => window.offsetMinutes < 0, 'closest');
  const anchor = pickWindow(windows, window => window.offsetMinutes === 0, 'closest')
    || pickWindow(windows, window => window.offsetMinutes > 0, 'closest');

  const features = [
    ...windowFeatures(before, 'before'),
    ...windowFeatures(anchor, 'anchor'),
    diffFeature(anchor?.price, before?.price, 5),
    diffFeature(anchor?.rsi, before?.rsi, 30),
    diffFeature(anchor?.macdHistogram, before?.macdHistogram, 1),
    diffFeature(anchor?.adx, before?.adx, 30),
    diffFeature(anchor?.volumeRatio, before?.volumeRatio, 3),
    categoricalDelta(EMA_STATE, before?.emaState, anchor?.emaState),
    categoricalDelta(STRUCTURE_STATE, before?.structureBias, anchor?.structureBias),
    categoricalDelta(TREND_STATE, before?.trend, anchor?.trend),
    categoricalDelta(VOLATILITY_STATE, before?.volatility, anchor?.volatility)
  ];

  const vector = features.map(feature => normalizeFeature(feature.value));
  return {
    version: 'andros-timeline-vector-v1',
    source: 'before_anchor_only_no_outcome',
    timelineId: timeline._id ? String(timeline._id) : null,
    market: timeline.market,
    symbol: timeline.symbol,
    timeframe: timeline.primaryTimeframe,
    eventType: timeline.eventType,
    expectedDirection: timeline.expectedDirection || 'neutral',
    availableWindows: windows.length,
    labels: features.map(feature => feature.label),
    values: vector,
    raw: {
      before: compactWindow(before),
      anchor: compactWindow(anchor)
    }
  };
}

export function compareTimelineSimilarity(baseTimeline, candidateTimeline) {
  const base = buildTimelineVector(baseTimeline);
  const candidate = buildTimelineVector(candidateTimeline);
  if (!base.values.length || base.values.length !== candidate.values.length) {
    return null;
  }

  const cosine = cosineSimilarity(base.values, candidate.values);
  const euclidean = euclideanSimilarity(base.values, candidate.values);
  const score = clamp01((cosine * 0.65) + (euclidean * 0.35));
  return {
    score,
    cosine,
    euclidean,
    baseVector: base,
    candidateVector: candidate,
    distance: euclideanDistance(base.values, candidate.values)
  };
}

export function rankSimilarTimelines(baseTimeline, candidateTimelines = [], options = {}) {
  const minScore = Number.isFinite(Number(options.minScore)) ? Number(options.minScore) : 0.72;
  const limit = Math.max(1, Math.min(100, Number(options.limit || 20)));
  const baseId = baseTimeline?._id ? String(baseTimeline._id) : null;
  return (candidateTimelines || [])
    .filter(item => !baseId || String(item._id) !== baseId)
    .map(candidate => {
      const similarity = compareTimelineSimilarity(baseTimeline, candidate);
      if (!similarity) return null;
      return {
        timeline: candidate,
        score: similarity.score,
        cosine: similarity.cosine,
        euclidean: similarity.euclidean,
        distance: similarity.distance,
        vector: similarity.candidateVector
      };
    })
    .filter(Boolean)
    .filter(item => item.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function summarizeSimilarityOutcomes(matches = []) {
  const total = matches.length;
  const confirmed = matches.filter(item => item.timeline?.confirmed).length;
  const failed = matches.filter(item => item.timeline?.failed).length;
  const inconclusive = matches.filter(item => item.timeline?.inconclusive).length;
  const avgMovePct = average(matches.map(item => item.timeline?.movePct));
  const avgMFEPct = average(matches.map(item => item.timeline?.maxFavorableMovePct));
  const avgMAEPct = average(matches.map(item => item.timeline?.maxAdverseMovePct));
  return {
    total,
    confirmed,
    failed,
    inconclusive,
    confirmationRate: rate(confirmed, total),
    failureRate: rate(failed, total),
    inconclusiveRate: rate(inconclusive, total),
    avgMovePct,
    avgMFEPct,
    avgMAEPct,
    sampleStage: sampleStage(total)
  };
}

function windowFeatures(window = {}, prefix) {
  return [
    { label: `${prefix}.rsi`, value: scaled(window?.rsi, 100) },
    { label: `${prefix}.macdHistogram`, value: bounded(window?.macdHistogram, 2) },
    { label: `${prefix}.adx`, value: scaled(window?.adx, 60) },
    { label: `${prefix}.atrPct`, value: scaled(window?.atrPct, 6) },
    { label: `${prefix}.volumeRatio`, value: scaled(window?.volumeRatio, 4) },
    { label: `${prefix}.bodyPct`, value: scaled(window?.bodyPct, 4) },
    { label: `${prefix}.rangePct`, value: scaled(window?.rangePct, 8) },
    { label: `${prefix}.upperWickPct`, value: scaled(window?.upperWickPct, 4) },
    { label: `${prefix}.lowerWickPct`, value: scaled(window?.lowerWickPct, 4) },
    { label: `${prefix}.emaState`, value: categorical(EMA_STATE, window?.emaState) },
    { label: `${prefix}.structureBias`, value: categorical(STRUCTURE_STATE, window?.structureBias) },
    { label: `${prefix}.trend`, value: categorical(TREND_STATE, window?.trend) },
    { label: `${prefix}.volatility`, value: categorical(VOLATILITY_STATE, window?.volatility) },
    { label: `${prefix}.candleDirection`, value: categorical(CANDLE_DIRECTION, window?.candleDirection) }
  ];
}

function pickWindow(windows = [], predicate, mode = 'closest') {
  const items = windows.filter(predicate);
  if (!items.length) return null;
  return items.sort((a, b) => {
    if (mode === 'furthest') return Math.abs(b.offsetMinutes) - Math.abs(a.offsetMinutes);
    return Math.abs(a.offsetMinutes) - Math.abs(b.offsetMinutes);
  })[0];
}

function compactWindow(window = null) {
  if (!window) return null;
  return {
    offsetMinutes: window.offsetMinutes,
    price: numeric(window.price),
    rsi: numeric(window.rsi),
    macdHistogram: numeric(window.macdHistogram),
    adx: numeric(window.adx),
    atrPct: numeric(window.atrPct),
    volumeRatio: numeric(window.volumeRatio),
    emaState: window.emaState || 'unknown',
    structureBias: window.structureBias || 'unknown',
    trend: window.trend || 'unknown',
    volatility: window.volatility || 'unknown',
    candleMove: window.candleMove || 'unknown',
    candleDirection: window.candleDirection || 'unknown'
  };
}

function scaled(value, scale) {
  const n = numeric(value);
  if (n == null || !Number.isFinite(scale) || scale <= 0) return 0;
  return Math.max(-1, Math.min(1, n / scale));
}

function bounded(value, scale) {
  const n = numeric(value);
  if (n == null || !Number.isFinite(scale) || scale <= 0) return 0;
  return Math.max(-1, Math.min(1, n / scale));
}

function diffFeature(current, previous, scale) {
  const a = numeric(current);
  const b = numeric(previous);
  if (a == null || b == null) return { label: 'delta.unknown', value: 0 };
  return { label: 'delta', value: Math.max(-1, Math.min(1, (a - b) / scale)) };
}

function categorical(map, value) {
  return Number(map[String(value || 'unknown')] ?? 0);
}

function categoricalDelta(map, before, anchor) {
  return categorical(map, anchor) - categorical(map, before);
}

function normalizeFeature(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-1, Math.min(1, n));
}

function cosineSimilarity(a = [], b = []) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return clamp01((dot / (Math.sqrt(normA) * Math.sqrt(normB)) + 1) / 2);
}

function euclideanSimilarity(a = [], b = []) {
  const distance = euclideanDistance(a, b);
  return 1 / (1 + distance);
}

function euclideanDistance(a = [], b = []) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

function clamp01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function numeric(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function average(values = []) {
  const nums = values.map(Number).filter(Number.isFinite);
  return nums.length ? nums.reduce((sum, value) => sum + value, 0) / nums.length : 0;
}

function rate(part, total) {
  const denominator = Number(total || 0);
  return denominator > 0 ? Number((Number(part || 0) / denominator).toFixed(4)) : 0;
}

function sampleStage(total) {
  const n = Number(total || 0);
  if (n < 10) return 'initial_observation';
  if (n < 30) return 'forming_hypothesis';
  if (n < 100) return 'probable_pattern';
  if (n < 300) return 'strong_pattern';
  return 'consolidated_pattern';
}
