import { AndrosIntelligentMarketStatePattern } from '../../models/AndrosIntelligentMarketStatePattern.js';
import { AndrosIntelligentPatternAggregate } from '../../models/AndrosIntelligentPatternAggregate.js';

const NUMERIC_FIELDS = [
  'rsi',
  'deltaRsi',
  'macdHistogram',
  'deltaMacdHistogram',
  'adx',
  'atrPct',
  'volumeRatio',
  'bodyPct',
  'rangePct',
  'upperWickPct',
  'lowerWickPct'
];

const CATEGORICAL_FIELDS = [
  'rsiZone',
  'macdState',
  'emaState',
  'trend',
  'structureBias',
  'volatility',
  'candleMove',
  'candleDirection',
  'volumeState',
  'regime'
];

const TF_ORDER = ['1m', '3m', '5m', '15m', '30m', '1h', '4h', '1d'];

export function buildCurrentStateVector(snapshot = {}) {
  const timeframe = snapshot.primaryTimeframe || '15m';
  const anchor = snapshot.timeframes?.[timeframe] || snapshot.timeframes?.['15m'] || firstObjectValue(snapshot.timeframes);
  const previous = snapshot.previousSnapshot?.timeframes?.[timeframe]
    || snapshot.previousSnapshot?.timeframes?.['15m']
    || firstObjectValue(snapshot.previousSnapshot?.timeframes);

  const anchorState = normalizeTimeframeState(anchor, previous, snapshot.volatilityState);
  return {
    version: 'andros-state-vector-v1',
    source: 'current_snapshot',
    market: snapshot.market || null,
    symbol: snapshot.symbol || null,
    assetClass: classifyAssetClass(snapshot.market, snapshot.symbol),
    timeframe,
    timestamp: snapshot.timestamp || snapshot.createdAt || null,
    numeric: pickFields(anchorState, NUMERIC_FIELDS),
    categorical: pickFields(anchorState, CATEGORICAL_FIELDS),
    sequence: {
      leadLag: buildCurrentLeadLag(snapshot),
      mtfTurnOrder: detectMultiTimeframeTurnOrder(snapshot)
    },
    raw: {
      anchor: anchorState,
      previous: previous ? normalizeTimeframeState(previous, null, snapshot.previousSnapshot?.volatilityState) : null
    }
  };
}

export function buildHistoricalPatternVector(pattern = {}) {
  const anchorStats = pattern.indicatorStats?.anchor || {};
  const beforeStats = pattern.indicatorStats?.before || {};
  const state = pattern.state || {};
  const anchorState = {
    rsi: statValue(anchorStats.rsi),
    deltaRsi: diffStats(anchorStats.rsi, beforeStats.rsi),
    macdHistogram: statValue(anchorStats.macdHistogram),
    deltaMacdHistogram: diffStats(anchorStats.macdHistogram, beforeStats.macdHistogram),
    adx: statValue(anchorStats.adx),
    atrPct: statValue(anchorStats.atrPct),
    volumeRatio: statValue(anchorStats.volumeRatio),
    bodyPct: statValue(anchorStats.bodyPct),
    rangePct: statValue(anchorStats.rangePct),
    upperWickPct: statValue(anchorStats.upperWickPct),
    lowerWickPct: statValue(anchorStats.lowerWickPct),
    rsiZone: state.anchor?.rsiZone || modeValue(pattern.sequenceStats?.anchor?.rsiZone),
    macdState: state.anchor?.macdState || modeValue(pattern.sequenceStats?.anchor?.macdState),
    emaState: state.anchor?.emaState || modeValue(pattern.sequenceStats?.anchor?.emaState),
    trend: state.anchor?.trend || modeValue(pattern.sequenceStats?.anchor?.trend),
    structureBias: state.anchor?.structureBias || modeValue(pattern.sequenceStats?.anchor?.structureBias),
    volatility: state.anchor?.volatility || pattern.regime || modeValue(pattern.sequenceStats?.anchor?.volatility),
    candleMove: state.anchor?.candleMove || modeValue(pattern.sequenceStats?.anchor?.candleMove),
    candleDirection: state.anchor?.candleDirection || modeValue(pattern.sequenceStats?.anchor?.candleDirection),
    volumeState: state.anchor?.volumeState || modeValue(pattern.sequenceStats?.anchor?.volumeState),
    regime: pattern.regime || state.anchor?.regime || state.regime || 'unknown'
  };

  return {
    version: 'andros-state-vector-v1',
    source: pattern.scopeType ? 'pattern_aggregate' : 'market_state_pattern',
    id: pattern._id ? String(pattern._id) : null,
    market: pattern.market || null,
    symbol: pattern.symbol || null,
    assetClass: pattern.assetClass || classifyAssetClass(pattern.market, pattern.symbol),
    timeframe: pattern.timeframe || null,
    eventType: pattern.eventType || null,
    expectedDirection: pattern.expectedDirection || 'neutral',
    scopeType: pattern.scopeType || 'symbol_pattern',
    occurrences: Number(pattern.occurrences || 0),
    confirmedOutcomes: Number(pattern.confirmedOutcomes || 0),
    failedOutcomes: Number(pattern.failedOutcomes || 0),
    inconclusiveOutcomes: Number(pattern.inconclusiveOutcomes || 0),
    confirmationRate: Number(pattern.confirmationRate || 0),
    failureRate: Number(pattern.failureRate || 0),
    avgMovePct: numberOrNull(pattern.avgMovePct),
    avgMFEPct: numberOrNull(pattern.avgMFEPct),
    avgMAEPct: numberOrNull(pattern.avgMAEPct),
    adaptiveStatus: pattern.adaptiveStatus || pattern.confidence || 'collecting',
    sampleStage: pattern.sampleStage || classifySampleStage(pattern.occurrences),
    numeric: pickFields(anchorState, NUMERIC_FIELDS),
    categorical: pickFields(anchorState, CATEGORICAL_FIELDS),
    sequence: {
      leadLag: normalizeLeadLag(pattern.sequenceStats?.leadLag),
      variants: pattern.sequenceVariants || pattern.sequenceSamples || []
    },
    raw: {
      anchor: anchorState,
      beforeStats,
      anchorStats
    }
  };
}

export function compareStateVectors(currentVector = {}, historicalVector = {}) {
  const numericScore = compareNumeric(currentVector.numeric || {}, historicalVector.numeric || {});
  const categoricalScore = compareCategorical(currentVector.categorical || {}, historicalVector.categorical || {});
  const sequenceScore = compareSequence(currentVector.sequence || {}, historicalVector.sequence || {});
  const baseScore = clamp01((numericScore * 0.48) + (categoricalScore * 0.34) + (sequenceScore * 0.18));
  const samplePenalty = sampleMultiplier(historicalVector.occurrences);
  const priorityScore = priorityMultiplier(currentVector, historicalVector);
  const similarityScore = clamp01(baseScore * samplePenalty * priorityScore);

  return {
    similarityScore,
    numericScore,
    categoricalScore,
    sequenceScore,
    samplePenalty,
    priorityScore
  };
}

export async function findSimilarHistoricalPatterns(snapshot = {}, options = {}) {
  const previousSnapshot = options.previousSnapshot || null;
  const currentSnapshot = previousSnapshot ? { ...snapshot, previousSnapshot } : snapshot;
  const currentVector = buildCurrentStateVector(currentSnapshot);
  const limit = clampInt(options.limit, 1, 50, 10);
  const candidateLimit = clampInt(options.candidateLimit, 50, 3000, 900);
  const minSimilarity = Number.isFinite(Number(options.minSimilarity))
    ? clamp01(Number(options.minSimilarity))
    : Number.isFinite(Number(options.minScore))
      ? clamp01(Number(options.minScore))
      : 0.55;
  const minOccurrences = clampInt(options.minOccurrences, 1, 10000, 1);
  const filter = buildPatternFilter(currentVector, options);

  const [symbolPatterns, aggregatePatterns] = await Promise.all([
    AndrosIntelligentMarketStatePattern.find(filter.marketStateFilter)
      .sort({ occurrences: -1, confirmationRate: -1, lastUpdatedAt: -1 })
      .limit(candidateLimit)
      .lean(),
    AndrosIntelligentPatternAggregate.find(filter.aggregateFilter)
      .sort({ occurrences: -1, confirmationRate: -1, lastUpdatedAt: -1 })
      .limit(candidateLimit)
      .lean()
  ]);

  const candidates = [...symbolPatterns, ...aggregatePatterns]
    .filter(pattern => Number(pattern.occurrences || 0) >= minOccurrences);

  const matches = candidates
    .map(pattern => {
      const vector = buildHistoricalPatternVector(pattern);
      const scores = compareStateVectors(currentVector, vector);
      return {
        ...scores,
        vector,
        pattern: sanitizePattern(pattern)
      };
    })
    .filter(match => match.similarityScore >= minSimilarity)
    .sort((a, b) => b.similarityScore - a.similarityScore)
    .slice(0, limit);

  return {
    available: Boolean(matches.length),
    version: 'andros-historical-similarity-v2',
    generatedAt: new Date(),
    source: 'current_snapshot_vs_market_state_patterns',
    privateOnly: true,
    operationalUse: 'forbidden',
    filters: {
      market: options.market || currentVector.market,
      symbol: options.symbol || currentVector.symbol,
      timeframe: options.timeframe || currentVector.timeframe,
      eventType: options.eventType || null,
      expectedDirection: options.expectedDirection || null,
      minOccurrences,
      minSimilarity,
      limit
    },
    current: {
      market: currentVector.market,
      symbol: currentVector.symbol,
      assetClass: currentVector.assetClass,
      timeframe: currentVector.timeframe,
      timestamp: currentVector.timestamp,
      vector: currentVector
    },
    candidatesScanned: candidates.length,
    ...summarizeSimilarityResult(matches)
  };
}

export function summarizeSimilarityResult(matches = []) {
  const sample = matches.reduce((total, item) => total + Number(item.vector?.occurrences || 0), 0);
  const confirmed = matches.reduce((total, item) => total + Number(item.vector?.confirmedOutcomes || 0), 0);
  const failed = matches.reduce((total, item) => total + Number(item.vector?.failedOutcomes || 0), 0);
  const inconclusive = matches.reduce((total, item) => total + Number(item.vector?.inconclusiveOutcomes || 0), 0);
  const totalOutcomes = confirmed + failed + inconclusive;
  const top = matches[0];
  const indicatorRoles = summarizeIndicatorRoles(matches);
  const sampleStage = classifySampleStage(sample);

  return {
    similarityScore: round4(top?.similarityScore || 0),
    numericScore: round4(top?.numericScore || 0),
    categoricalScore: round4(top?.categoricalScore || 0),
    sequenceScore: round4(top?.sequenceScore || 0),
    historicalSample: sample,
    sampleStage,
    sampleWarning: sampleWarning(sample),
    confirmationRate: round4(safeRate(confirmed, totalOutcomes)),
    failureRate: round4(safeRate(failed, totalOutcomes)),
    inconclusiveRate: round4(safeRate(inconclusive, totalOutcomes)),
    adaptiveStatus: top?.vector?.adaptiveStatus || 'collecting',
    indicatorsThatUsuallyAnticipate: indicatorRoles.anticipated,
    indicatorsThatUsuallyConfirm: indicatorRoles.confirmed,
    indicatorsThatUsuallyLag: indicatorRoles.lagged,
    indicatorsThatUsuallyFail: indicatorRoles.failed,
    reasons: buildSimilarityReasons(matches),
    bestMatches: matches.map(compactMatch),
    topMatches: matches.map(compactMatch),
    outcomeStats: {
      total: matches.length,
      historicalSample: sample,
      confirmed,
      failed,
      inconclusive,
      confirmationRate: round4(safeRate(confirmed, totalOutcomes)),
      failureRate: round4(safeRate(failed, totalOutcomes)),
      inconclusiveRate: round4(safeRate(inconclusive, totalOutcomes)),
      sampleStage
    },
    interpretation: buildInterpretation({ matches, sample, confirmed, failed, inconclusive })
  };
}

export function detectMultiTimeframeTurnOrder(snapshot = {}) {
  const previous = snapshot.previousSnapshot || null;
  return TF_ORDER
    .filter(timeframe => snapshot.timeframes?.[timeframe])
    .map(timeframe => {
      const current = snapshot.timeframes[timeframe];
      const previousTf = previous?.timeframes?.[timeframe] || null;
      const currentBias = timeframeBias(current);
      const previousBias = previousTf ? timeframeBias(previousTf) : 'unknown';
      const changed = previousBias !== 'unknown' && currentBias !== previousBias;
      return {
        timeframe,
        status: changed ? `turned_${currentBias}` : currentBias,
        previousStatus: previousBias,
        rsi: numberOrNull(current.rsi),
        macdHistogram: numberOrNull(current.macd?.histogram),
        trend: current.trend || 'unknown',
        structureBias: current.structure?.bias || 'unknown',
        offsetMinutes: changed ? 0 : null,
        evidence: previousTf ? 'current_vs_previous_snapshot' : 'current_snapshot_only'
      };
    });
}

function buildPatternFilter(currentVector, options = {}) {
  const market = String(options.market || currentVector.market || '').toLowerCase();
  const symbol = normalizeSymbol(options.symbol || currentVector.symbol);
  const timeframe = String(options.timeframe || currentVector.timeframe || '');
  const eventType = options.eventType ? String(options.eventType) : null;
  const expectedDirection = options.expectedDirection ? String(options.expectedDirection) : null;
  const assetClass = currentVector.assetClass;

  const marketStateFilter = {};
  if (market) marketStateFilter.market = market;
  if (timeframe) marketStateFilter.timeframe = timeframe;
  if (eventType) marketStateFilter.eventType = eventType;
  if (expectedDirection) marketStateFilter.expectedDirection = expectedDirection;
  if (symbol && String(options.scope || '').toLowerCase() === 'symbol') marketStateFilter.symbol = symbol;

  const aggregateFilter = {};
  if (market) aggregateFilter.market = market;
  if (timeframe && String(options.scope || '').toLowerCase() !== 'global') {
    aggregateFilter.$or = [{ timeframe }, { timeframe: null }];
  }
  if (eventType) aggregateFilter.eventType = eventType;
  if (expectedDirection) aggregateFilter.expectedDirection = expectedDirection;
  if (symbol || assetClass) {
    aggregateFilter.$and = [
      {
        $or: [
          symbol ? { scopeType: 'symbol', symbol } : null,
          assetClass ? { scopeType: 'asset_class', assetClass } : null,
          { scopeType: 'market' },
          { scopeType: 'global_event' }
        ].filter(Boolean)
      }
    ];
  }

  return { marketStateFilter, aggregateFilter };
}

function normalizeTimeframeState(tf = {}, previous = null, fallbackVolatility = 'unknown') {
  const candle = tf.ohlcv || {};
  const open = Number(candle.open);
  const high = Number(candle.high);
  const low = Number(candle.low);
  const close = Number(candle.close ?? tf.price);
  const range = Number.isFinite(high - low) && high !== low ? high - low : null;
  const body = Number.isFinite(open) && Number.isFinite(close) ? Math.abs(close - open) : null;
  const upper = Number.isFinite(high) && Number.isFinite(open) && Number.isFinite(close) ? high - Math.max(open, close) : null;
  const lower = Number.isFinite(low) && Number.isFinite(open) && Number.isFinite(close) ? Math.min(open, close) - low : null;
  const rsi = numberOrNull(tf.rsi);
  const previousRsi = numberOrNull(previous?.rsi);
  const macdHistogram = numberOrNull(tf.macd?.histogram);
  const previousMacd = numberOrNull(previous?.macd?.histogram);
  const atr = numberOrNull(tf.atr);
  const atrPct = Number.isFinite(atr) && Number.isFinite(close) && close !== 0 ? (atr / close) * 100 : numberOrNull(tf.atrPct);
  const volumeRatio = numberOrNull(tf.volumeRatio);
  const candleDirection = Number.isFinite(open) && Number.isFinite(close)
    ? close > open ? 'bullish' : close < open ? 'bearish' : 'neutral'
    : 'unknown';

  return {
    rsi,
    deltaRsi: previousRsi != null && rsi != null ? rsi - previousRsi : 0,
    macdHistogram,
    deltaMacdHistogram: previousMacd != null && macdHistogram != null ? macdHistogram - previousMacd : 0,
    adx: numberOrNull(tf.adx?.value ?? tf.adx),
    atrPct,
    volumeRatio,
    bodyPct: ratioPct(body, close),
    rangePct: ratioPct(range, close),
    upperWickPct: ratioPct(upper, close),
    lowerWickPct: ratioPct(lower, close),
    rsiZone: classifyRsiZone(rsi),
    macdState: classifyMacdState(macdHistogram),
    emaState: classifyEmaState(tf.emas, close),
    trend: tf.trend || 'unknown',
    structureBias: tf.structure?.bias || 'unknown',
    volatility: tf.volatility || fallbackVolatility || 'unknown',
    candleMove: tf.candlePattern?.type || tf.pattern?.name || 'unknown',
    candleDirection,
    volumeState: classifyVolumeState(volumeRatio),
    regime: tf.volatility || tf.trend || fallbackVolatility || 'unknown'
  };
}

function buildCurrentLeadLag(snapshot = {}) {
  const primary = snapshot.timeframes?.[snapshot.primaryTimeframe || '15m'] || firstObjectValue(snapshot.timeframes) || {};
  const direction = timeframeBias(primary);
  return {
    rsi: { status: indicatorTurnStatus('rsi', primary, direction), timeframe: snapshot.primaryTimeframe || '15m' },
    macd: { status: indicatorTurnStatus('macd', primary, direction), timeframe: snapshot.primaryTimeframe || '15m' },
    ema: { status: indicatorTurnStatus('ema', primary, direction), timeframe: snapshot.primaryTimeframe || '15m' },
    volume: { status: indicatorTurnStatus('volume', primary, direction), timeframe: snapshot.primaryTimeframe || '15m' },
    structure: { status: indicatorTurnStatus('structure', primary, direction), timeframe: snapshot.primaryTimeframe || '15m' }
  };
}

function indicatorTurnStatus(indicator, tf = {}, direction) {
  if (direction === 'unknown' || direction === 'neutral') return 'neutral';
  if (indicator === 'rsi') {
    const rsi = Number(tf.rsi);
    if (direction === 'up' && rsi > 50) return 'anticipated';
    if (direction === 'down' && rsi < 50) return 'anticipated';
  }
  if (indicator === 'macd') {
    const hist = Number(tf.macd?.histogram);
    if (direction === 'up' && hist > 0) return 'confirmed';
    if (direction === 'down' && hist < 0) return 'confirmed';
  }
  if (indicator === 'ema') {
    const ema = classifyEmaState(tf.emas, tf.price || tf.ohlcv?.close);
    if ((direction === 'up' && ema === 'bullish') || (direction === 'down' && ema === 'bearish')) return 'confirmed';
  }
  if (indicator === 'volume') return Number(tf.volumeRatio || 0) >= 1.25 ? 'confirmed' : 'lagged';
  if (indicator === 'structure') {
    const bias = tf.structure?.bias;
    if ((direction === 'up' && bias === 'bullish') || (direction === 'down' && bias === 'bearish')) return 'confirmed';
  }
  return 'neutral';
}

function compareNumeric(current = {}, historical = {}) {
  let total = 0;
  let count = 0;
  for (const field of NUMERIC_FIELDS) {
    const a = Number(current[field]);
    const b = Number(historical[field]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    const tolerance = numericTolerance(field);
    total += Math.max(0, 1 - Math.abs(a - b) / tolerance);
    count += 1;
  }
  return count ? clamp01(total / count) : 0.5;
}

function compareCategorical(current = {}, historical = {}) {
  let total = 0;
  let count = 0;
  for (const field of CATEGORICAL_FIELDS) {
    const a = String(current[field] || 'unknown');
    const b = String(historical[field] || 'unknown');
    if (a === 'unknown' && b === 'unknown') continue;
    total += a === b ? 1 : relatedCategoryScore(field, a, b);
    count += 1;
  }
  return count ? clamp01(total / count) : 0.5;
}

function compareSequence(current = {}, historical = {}) {
  const currentLeadLag = normalizeLeadLag(current.leadLag || {});
  const historicalLeadLag = normalizeLeadLag(historical.leadLag || {});
  const statuses = ['anticipated', 'confirmed', 'lagged', 'failed', 'neutral'];
  let total = 0;
  let count = 0;
  for (const indicator of Object.keys({ ...currentLeadLag, ...historicalLeadLag })) {
    const a = currentLeadLag[indicator]?.status || 'neutral';
    const b = historicalLeadLag[indicator]?.status || 'neutral';
    if (!statuses.includes(a) || !statuses.includes(b)) continue;
    total += a === b ? 1 : (a === 'neutral' || b === 'neutral' ? 0.55 : 0.25);
    count += 1;
  }
  return count ? clamp01(total / count) : 0.5;
}

function summarizeIndicatorRoles(matches = []) {
  const roles = { anticipated: {}, confirmed: {}, lagged: {}, failed: {} };
  for (const match of matches) {
    const leadLag = match.vector?.sequence?.leadLag || {};
    const weight = Math.max(1, Number(match.vector?.occurrences || 1)) * Number(match.similarityScore || 0);
    for (const [indicator, data] of Object.entries(leadLag)) {
      const status = String(data?.status || 'neutral');
      if (!roles[status]) continue;
      roles[status][indicator] = Number(roles[status][indicator] || 0) + weight;
    }
  }
  return Object.fromEntries(Object.entries(roles).map(([role, values]) => [role, rankRoleMap(values)]));
}

function rankRoleMap(values = {}) {
  return Object.entries(values)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([indicator, weight]) => ({ indicator, weight: round4(weight) }));
}

function compactMatch(match = {}) {
  const vector = match.vector || {};
  return {
    id: vector.id,
    source: vector.source,
    scopeType: vector.scopeType,
    market: vector.market,
    symbol: vector.symbol,
    assetClass: vector.assetClass,
    timeframe: vector.timeframe,
    eventType: vector.eventType,
    expectedDirection: vector.expectedDirection,
    similarityScore: round4(match.similarityScore),
    numericScore: round4(match.numericScore),
    categoricalScore: round4(match.categoricalScore),
    sequenceScore: round4(match.sequenceScore),
    occurrences: vector.occurrences,
    confirmationRate: round4(vector.confirmationRate),
    failureRate: round4(vector.failureRate),
    avgMovePct: vector.avgMovePct,
    avgMFEPct: vector.avgMFEPct,
    avgMAEPct: vector.avgMAEPct,
    adaptiveStatus: vector.adaptiveStatus,
    sampleStage: vector.sampleStage,
    sampleWarning: sampleWarning(vector.occurrences),
    indicatorRoles: vector.sequence?.leadLag || {},
    reasons: buildMatchReasons(match)
  };
}

function sanitizePattern(pattern = {}) {
  return {
    id: pattern._id ? String(pattern._id) : null,
    scopeType: pattern.scopeType || 'symbol_pattern',
    market: pattern.market,
    symbol: pattern.symbol,
    assetClass: pattern.assetClass,
    timeframe: pattern.timeframe,
    eventType: pattern.eventType,
    expectedDirection: pattern.expectedDirection,
    occurrences: Number(pattern.occurrences || 0),
    confirmationRate: Number(pattern.confirmationRate || 0),
    failureRate: Number(pattern.failureRate || 0),
    sampleStage: pattern.sampleStage || classifySampleStage(pattern.occurrences)
  };
}

function buildSimilarityReasons(matches = []) {
  const top = matches[0];
  if (!top) return ['Sem padroes historicos suficientemente parecidos.'];
  return [
    `Maior similaridade: ${Math.round(top.similarityScore * 100)}% (${top.vector?.source}).`,
    `Amostra do melhor padrao: ${top.vector?.occurrences || 0} ocorrencias.`,
    `Score numerico ${Math.round(top.numericScore * 100)}%, categorico ${Math.round(top.categoricalScore * 100)}%, sequencial ${Math.round(top.sequenceScore * 100)}%.`
  ];
}

function buildMatchReasons(match = {}) {
  return [
    `Numerico ${Math.round(Number(match.numericScore || 0) * 100)}%`,
    `Categorias ${Math.round(Number(match.categoricalScore || 0) * 100)}%`,
    `Sequencia ${Math.round(Number(match.sequenceScore || 0) * 100)}%`
  ];
}

function buildInterpretation({ matches, sample, confirmed, failed, inconclusive }) {
  if (!matches.length) {
    return 'Nenhum padrao historico ficou parecido o suficiente. O Andros IA deve continuar apenas observando.';
  }
  const total = confirmed + failed + inconclusive;
  return `Memoria estatistica encontrou ${matches.length} padroes similares com ${sample} ocorrencias agregadas. Confirmou ${Math.round(safeRate(confirmed, total) * 100)}%, falhou ${Math.round(safeRate(failed, total) * 100)}% e ficou inconclusivo ${Math.round(safeRate(inconclusive, total) * 100)}%. Uso privado: estudo estatistico, sem sinal operacional.`;
}

function normalizeLeadLag(value = {}) {
  if (Array.isArray(value)) {
    return Object.fromEntries(value.map(item => [item.indicator, { status: item.status || 'neutral', timeframe: item.timeframe || null }]));
  }
  const output = {};
  for (const [indicator, raw] of Object.entries(value || {})) {
    if (typeof raw === 'string') output[indicator] = { status: raw };
    else if (raw && typeof raw === 'object') {
      output[indicator] = {
        status: raw.status || raw.role || modeValue(raw) || 'neutral',
        timeframe: raw.timeframe || raw.firstTimeframe || null
      };
    }
  }
  return output;
}

function pickFields(source = {}, fields = []) {
  return Object.fromEntries(fields.map(field => [field, source[field]]));
}

function statValue(stat) {
  if (typeof stat === 'number') return stat;
  if (!stat || typeof stat !== 'object') return null;
  return numberOrNull(stat.median ?? stat.avg ?? stat.mean ?? stat.value ?? stat.last);
}

function diffStats(anchor, before) {
  const a = statValue(anchor);
  const b = statValue(before);
  return a != null && b != null ? a - b : 0;
}

function modeValue(value) {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value[0] || null;
  if (typeof value === 'object') {
    if (value.mode) return value.mode;
    const entries = Object.entries(value).filter(([, count]) => Number.isFinite(Number(count)));
    if (entries.length) return entries.sort((a, b) => Number(b[1]) - Number(a[1]))[0][0];
  }
  return null;
}

function numericTolerance(field) {
  if (field.includes('rsi')) return 22;
  if (field.includes('macd')) return 0.8;
  if (field === 'adx') return 22;
  if (field === 'volumeRatio') return 2.2;
  if (field === 'atrPct') return 2.5;
  return 3.5;
}

function relatedCategoryScore(field, a, b) {
  if (field === 'rsiZone' && ['neutral_low', 'neutral_high'].includes(a) && ['neutral_low', 'neutral_high'].includes(b)) return 0.65;
  if (field === 'trend' && ['range', 'neutral', 'mixed'].includes(a) && ['range', 'neutral', 'mixed'].includes(b)) return 0.65;
  if (field === 'structureBias' && ['neutral', 'mixed', 'range'].includes(a) && ['neutral', 'mixed', 'range'].includes(b)) return 0.65;
  if (a === 'unknown' || b === 'unknown') return 0.45;
  return 0.15;
}

function sampleMultiplier(occurrences) {
  const n = Number(occurrences || 0);
  if (n >= 300) return 1;
  if (n >= 100) return 0.97;
  if (n >= 30) return 0.92;
  if (n >= 10) return 0.86;
  if (n >= 3) return 0.78;
  return 0.66;
}

function priorityMultiplier(current, historical) {
  let score = 0.9;
  if (current.symbol && historical.symbol && normalizeSymbol(current.symbol) === normalizeSymbol(historical.symbol)) score += 0.08;
  if (current.assetClass && historical.assetClass && current.assetClass === historical.assetClass) score += 0.04;
  if (current.market && historical.market && current.market === historical.market) score += 0.03;
  if (current.timeframe && historical.timeframe && current.timeframe === historical.timeframe) score += 0.03;
  return clamp01(score);
}

function sampleWarning(occurrences) {
  const n = Number(occurrences || 0);
  if (n < 10) return 'amostra_inicial_nao_usar_como_regra';
  if (n < 30) return 'hipotese_em_formacao';
  if (n < 100) return 'padrao_provavel_ainda_validar';
  if (n < 300) return 'padrao_forte_ainda_nao_operacional';
  return 'padrao_consolidado_estatistico';
}

function classifySampleStage(occurrences) {
  const n = Number(occurrences || 0);
  if (n < 10) return 'initial_observation';
  if (n < 30) return 'forming_hypothesis';
  if (n < 100) return 'probable_pattern';
  if (n < 300) return 'strong_pattern';
  return 'consolidated_pattern';
}

function classifyRsiZone(rsi) {
  const n = Number(rsi);
  if (!Number.isFinite(n)) return 'unknown';
  if (n >= 70) return 'overbought';
  if (n >= 55) return 'bullish';
  if (n >= 45) return 'neutral';
  if (n >= 30) return 'bearish';
  return 'oversold';
}

function classifyMacdState(histogram) {
  const n = Number(histogram);
  if (!Number.isFinite(n)) return 'unknown';
  if (n > 0.02) return 'bullish';
  if (n < -0.02) return 'bearish';
  return 'neutral';
}

function classifyEmaState(emas = {}, price) {
  const close = Number(price);
  const ema21 = Number(emas?.ema21);
  const ema50 = Number(emas?.ema50);
  if (!Number.isFinite(close) || !Number.isFinite(ema21)) return 'unknown';
  if (close > ema21 && (!Number.isFinite(ema50) || ema21 >= ema50)) return 'bullish';
  if (close < ema21 && (!Number.isFinite(ema50) || ema21 <= ema50)) return 'bearish';
  return 'mixed';
}

function classifyVolumeState(volumeRatio) {
  const n = Number(volumeRatio);
  if (!Number.isFinite(n)) return 'unknown';
  if (n >= 1.8) return 'climax';
  if (n >= 1.25) return 'strong';
  if (n <= 0.65) return 'dry';
  return 'normal';
}

function timeframeBias(tf = {}) {
  const rsi = Number(tf.rsi);
  const macd = Number(tf.macd?.histogram);
  const trend = String(tf.trend || '');
  const structure = String(tf.structure?.bias || '');
  let up = 0;
  let down = 0;
  if (rsi > 52) up += 1;
  if (rsi < 48) down += 1;
  if (macd > 0) up += 1;
  if (macd < 0) down += 1;
  if (/bullish/.test(trend) || /bullish/.test(structure)) up += 1;
  if (/bearish/.test(trend) || /bearish/.test(structure)) down += 1;
  if (up > down) return 'up';
  if (down > up) return 'down';
  return 'neutral';
}

function ratioPct(value, base) {
  const v = Number(value);
  const b = Number(base);
  return Number.isFinite(v) && Number.isFinite(b) && b !== 0 ? Math.abs(v / b) * 100 : null;
}

function classifyAssetClass(market, symbol) {
  const normalizedMarket = String(market || 'unknown').toLowerCase();
  const value = normalizeSymbol(symbol);
  if (normalizedMarket !== 'crypto') return normalizedMarket;
  if (value === 'BTC/USDT') return 'crypto_btc';
  if (value === 'ETH/USDT') return 'crypto_eth';
  if (['DOGE/USDT', 'WIF/USDT', 'PEPE/USDT', 'FLOKI/USDT'].includes(value)) return 'crypto_memecoin';
  if (['BTC/USDT', 'ETH/USDT', 'BNB/USDT', 'SOL/USDT'].includes(value)) return 'crypto_large_cap';
  if (value === 'FET/USDT') return 'crypto_ai';
  return 'crypto_altcoin';
}

function firstObjectValue(value) {
  return value && typeof value === 'object' ? Object.values(value)[0] : null;
}

function numberOrNull(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function safeRate(part, total) {
  const p = Number(part || 0);
  const t = Number(total || 0);
  return t > 0 ? p / t : 0;
}

function clamp01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function round4(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Number(n.toFixed(4)) : 0;
}

function normalizeSymbol(symbol) {
  return String(symbol || '').trim().toUpperCase();
}
