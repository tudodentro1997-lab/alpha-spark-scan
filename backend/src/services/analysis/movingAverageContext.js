import { calcATR, calcEMA, calcSMA } from './indicators.js';

export const MA_PROFILES = {
  RADAR_PRE_MOVEMENT: {
    ema: [9, 21, 50, 200],
    sma: []
  },
  CONFIRMED_SIGNAL: {
    ema: [21, 50, 200],
    sma: []
  },
  PULLBACK: {
    ema: [21, 50, 200],
    sma: []
  },
  CONTINUATION: {
    ema: [9, 21, 50],
    sma: []
  },
  BREAKOUT_RETEST: {
    ema: [21, 50, 200],
    sma: []
  },
  REVERSAL: {
    ema: [21, 50, 200],
    sma: []
  },
  LIQUIDITY_SWEEP: {
    ema: [21, 50],
    sma: []
  },
  FALSE_BREAKOUT: {
    ema: [21, 50, 200],
    sma: []
  },
  MULTI_TIMEFRAME_BIAS: {
    ema: [21, 50, 200],
    sma: []
  },
  MACRO_BIAS: {
    ema: [50, 200],
    sma: [200]
  }
};

const VALUE_ZONE_ATR = 0.8;
const VALUE_ZONE_PCT = 0.8;
const EXTENDED_ATR = 1.8;
const VERY_EXTENDED_ATR = 2.6;
const EXTENDED_PCT = 2.0;
const VERY_EXTENDED_PCT = 4.0;

export function getMAProfile(profileName) {
  if (profileName && typeof profileName === 'object') {
    return normalizeProfile(profileName.name || profileName.profileName || 'CUSTOM', profileName);
  }
  const name = String(profileName || 'RADAR_PRE_MOVEMENT').toUpperCase();
  return normalizeProfile(name, MA_PROFILES[name] || MA_PROFILES.RADAR_PRE_MOVEMENT);
}

export function buildMovingAverageContext(candles = [], profileNameOrConfig = 'RADAR_PRE_MOVEMENT') {
  const profile = getMAProfile(profileNameOrConfig);
  const safeCandles = normalizeCandles(candles);
  const closes = safeCandles.map(candle => candle.close);
  const candleCount = safeCandles.length;
  const warnings = [];
  const reasons = [];
  const values = emptyValues();

  if (!candleCount || closes.length !== candleCount) {
    return buildUnavailable(profile.name, candleCount, values, ['NO_CLOSED_CANDLES'], ['no_closed_candles']);
  }

  const emaArrays = new Map();
  const smaArrays = new Map();
  for (const period of profile.ema) {
    const array = calcEMA(closes, period);
    emaArrays.set(period, array);
    values[`ema${period}`] = lastFinite(array);
    if (!array) warnings.push(`EMA${period}_INSUFFICIENT_DATA`);
  }
  for (const period of profile.sma) {
    const array = calcSMA(closes, period);
    smaArrays.set(period, array);
    values[`sma${period}`] = lastFinite(array);
    if (!array) warnings.push(`SMA${period}_INSUFFICIENT_DATA`);
  }

  const requiredAvailable = [
    ...profile.ema.map(period => values[`ema${period}`]),
    ...profile.sma.map(period => values[`sma${period}`])
  ].every(isFiniteNumber);
  const available = profile.ema.length + profile.sma.length > 0 && requiredAvailable;
  if (available) reasons.push('all_profile_mas_available');
  else reasons.push('profile_ma_data_incomplete');

  const currentPrice = closes.at(-1);
  const atrArray = calcATR(safeCandles, 14, true);
  const atr = lastFinite(atrArray);
  const pricePosition = buildPricePosition(currentPrice, values);
  const stack = buildStack(currentPrice, values);
  const distance = buildDistance(currentPrice, atr, values);
  const slope = buildSlope({ emaArrays, values });
  const state = buildState({ stack, distance, slope, pricePosition, values });

  if (state.isExtended) warnings.push('PRICE_EXTENDED_FROM_EMA21');
  if (state.isVeryExtended) warnings.push('PRICE_VERY_EXTENDED_FROM_EMA21');
  if (state.isPullbackToValue) reasons.push('price_in_ma_value_zone');
  if (state.isCompressionCandidate) reasons.push('ma_compression_candidate');

  return {
    available,
    candleCount,
    profileName: profile.name,
    values,
    pricePosition,
    stack,
    distance,
    slope,
    state,
    warnings: uniqueStrings(warnings),
    reasons: uniqueStrings(reasons)
  };
}

export function buildMultiTimeframeMAContext({
  closed5m = [],
  closed15m = [],
  closed1h = [],
  closed4h = [],
  closed1d = [],
  selectedTimeframe = '1h',
  executionTimeframe = '1h'
} = {}) {
  const timeframes = {
    '5m': buildMovingAverageContext(closed5m, 'MULTI_TIMEFRAME_BIAS'),
    '15m': buildMovingAverageContext(closed15m, 'MULTI_TIMEFRAME_BIAS'),
    '1h': buildMovingAverageContext(closed1h, 'MULTI_TIMEFRAME_BIAS'),
    '4h': buildMovingAverageContext(closed4h, 'MULTI_TIMEFRAME_BIAS'),
    '1d': buildMovingAverageContext(closed1d, 'MULTI_TIMEFRAME_BIAS')
  };
  const availableFrames = Object.entries(timeframes).filter(([, ctx]) => ctx.available);
  const directions = Object.fromEntries(
    Object.entries(timeframes).map(([tf, ctx]) => [tf, ctx.state?.trendDirection || 'MIXED'])
  );
  const bullishCount = availableFrames.filter(([, ctx]) => ctx.state.trendDirection === 'BULLISH').length;
  const bearishCount = availableFrames.filter(([, ctx]) => ctx.state.trendDirection === 'BEARISH').length;
  const executionDirection = directions[executionTimeframe] || 'MIXED';
  const htfDirections = [directions['4h'], directions['1d']].filter(direction => direction && direction !== 'MIXED');
  const htfDirection = !htfDirections.length
    ? 'MIXED'
    : htfDirections.length === 1
      ? htfDirections[0]
      : htfDirections.every(d => d === 'BULLISH')
        ? 'BULLISH'
        : htfDirections.every(d => d === 'BEARISH')
          ? 'BEARISH'
          : 'MIXED';
  const conflicts = [];
  for (const tf of ['4h', '1d']) {
    const direction = directions[tf];
    if (
      executionDirection !== 'MIXED' &&
      direction !== 'MIXED' &&
      executionDirection !== direction
    ) {
      conflicts.push(`${executionTimeframe}_vs_${tf}`);
    }
  }

  const direction = bullishCount > bearishCount
    ? 'BULLISH'
    : bearishCount > bullishCount
      ? 'BEARISH'
      : 'MIXED';
  const warnings = availableFrames.length ? [] : ['NO_TIMEFRAME_MA_CONTEXT_AVAILABLE'];
  if (conflicts.length) warnings.push('MULTI_TIMEFRAME_MA_CONFLICT');

  return {
    available: availableFrames.length > 0,
    profileName: 'MULTI_TIMEFRAME_BIAS',
    selectedTimeframe,
    executionTimeframe,
    timeframes,
    alignment: {
      direction,
      aligned: conflicts.length === 0 && direction !== 'MIXED',
      bullishCount,
      bearishCount,
      mixedCount: availableFrames.length - bullishCount - bearishCount,
      conflicts,
      executionDirection,
      htfDirection
    },
    warnings,
    reasons: conflicts.length ? ['execution_tf_conflicts_with_htf_ma'] : ['multi_timeframe_ma_context_built']
  };
}

function normalizeProfile(name, profile = {}) {
  return {
    name,
    ema: uniqueNumbers(profile.ema),
    sma: uniqueNumbers(profile.sma)
  };
}

function normalizeCandles(candles) {
  if (!Array.isArray(candles)) return [];
  return candles
    .filter(candle => candle?.isClosed !== false && candle?.closed !== false && candle?.isFinal !== false)
    .map(candle => ({
      open: Number(candle?.open),
      high: Number(candle?.high),
      low: Number(candle?.low),
      close: Number(candle?.close),
      volume: Number(candle?.volume ?? 0)
    }))
    .filter(candle =>
      isFiniteNumber(candle.open) &&
      isFiniteNumber(candle.high) &&
      isFiniteNumber(candle.low) &&
      isFiniteNumber(candle.close) &&
      isFiniteNumber(candle.volume) &&
      candle.volume >= 0
    );
}

function emptyValues() {
  return {
    ema9: null,
    ema21: null,
    ema50: null,
    ema100: null,
    ema200: null,
    sma200: null
  };
}

function buildUnavailable(profileName, candleCount, values, warnings, reasons) {
  return {
    available: false,
    candleCount,
    profileName,
    values,
    pricePosition: buildPricePosition(null, values),
    stack: { bullishFast: false, bearishFast: false, bullishTrend: false, bearishTrend: false, bullishMacro: false, bearishMacro: false, label: 'INSUFFICIENT_DATA' },
    distance: { fromEma21Pct: null, fromEma50Pct: null, fromEma200Pct: null, fromEma21Atr: null, fromEma50Atr: null },
    slope: { ema9: null, ema21: null, ema50: null, ema200: null, label: 'UNKNOWN' },
    state: {
      trendDirection: 'MIXED',
      trendStrength: 'INSUFFICIENT',
      valueZone: 'UNKNOWN',
      isExtended: false,
      isVeryExtended: false,
      isPullbackToValue: false,
      isCompressionCandidate: false
    },
    warnings,
    reasons
  };
}

function buildPricePosition(price, values) {
  return {
    aboveEma21: compare(price, values.ema21, '>'),
    aboveEma50: compare(price, values.ema50, '>'),
    aboveEma200: compare(price, values.ema200, '>'),
    aboveSma200: compare(price, values.sma200, '>'),
    belowEma21: compare(price, values.ema21, '<'),
    belowEma50: compare(price, values.ema50, '<'),
    belowEma200: compare(price, values.ema200, '<'),
    belowSma200: compare(price, values.sma200, '<')
  };
}

function buildStack(price, values) {
  const bullishFast = isFiniteNumber(values.ema9) && isFiniteNumber(values.ema21) && values.ema9 > values.ema21 && compare(price, values.ema21, '>');
  const bearishFast = isFiniteNumber(values.ema9) && isFiniteNumber(values.ema21) && values.ema9 < values.ema21 && compare(price, values.ema21, '<');
  const bullishTrend = isFiniteNumber(values.ema21) && isFiniteNumber(values.ema50) && values.ema21 > values.ema50 && compare(price, values.ema21, '>');
  const bearishTrend = isFiniteNumber(values.ema21) && isFiniteNumber(values.ema50) && values.ema21 < values.ema50 && compare(price, values.ema21, '<');
  const bullishMacro = isFiniteNumber(values.ema50) && isFiniteNumber(values.ema200) && values.ema50 > values.ema200 && compare(price, values.ema200, '>');
  const bearishMacro = isFiniteNumber(values.ema50) && isFiniteNumber(values.ema200) && values.ema50 < values.ema200 && compare(price, values.ema200, '<');
  const label = bullishMacro
    ? 'BULLISH_MACRO'
    : bearishMacro
      ? 'BEARISH_MACRO'
      : bullishTrend
        ? 'BULLISH_TREND'
        : bearishTrend
          ? 'BEARISH_TREND'
          : bullishFast
            ? 'BULLISH_FAST'
            : bearishFast
              ? 'BEARISH_FAST'
              : 'MIXED';
  return { bullishFast, bearishFast, bullishTrend, bearishTrend, bullishMacro, bearishMacro, label };
}

function buildDistance(price, atr, values) {
  return {
    fromEma21Pct: pctDistance(price, values.ema21),
    fromEma50Pct: pctDistance(price, values.ema50),
    fromEma200Pct: pctDistance(price, values.ema200),
    fromEma21Atr: atrDistance(price, values.ema21, atr),
    fromEma50Atr: atrDistance(price, values.ema50, atr)
  };
}

function buildSlope({ emaArrays }) {
  const slopes = {
    ema9: slopePct(emaArrays.get(9)),
    ema21: slopePct(emaArrays.get(21)),
    ema50: slopePct(emaArrays.get(50)),
    ema200: slopePct(emaArrays.get(200))
  };
  const available = Object.values(slopes).filter(isFiniteNumber);
  const rising = available.filter(value => value > 0.03).length;
  const falling = available.filter(value => value < -0.03).length;
  const label = !available.length
    ? 'UNKNOWN'
    : rising && !falling
      ? 'RISING'
      : falling && !rising
        ? 'FALLING'
        : Math.max(rising, falling) === 0
          ? 'FLAT'
          : 'MIXED';
  return { ...slopes, label };
}

function buildState({ stack, distance, slope, values }) {
  const trendDirection = stack.bullishMacro || stack.bullishTrend || stack.bullishFast
    ? 'BULLISH'
    : stack.bearishMacro || stack.bearishTrend || stack.bearishFast
      ? 'BEARISH'
      : 'MIXED';
  const trendStrength = stack.bullishMacro || stack.bearishMacro
    ? 'MACRO'
    : stack.bullishTrend || stack.bearishTrend
      ? 'TREND'
      : stack.bullishFast || stack.bearishFast
        ? 'FAST'
        : 'MIXED';
  const nearEma21 = isNear(distance.fromEma21Atr, VALUE_ZONE_ATR) || isNear(distance.fromEma21Pct, VALUE_ZONE_PCT);
  const nearEma50 = isNear(distance.fromEma50Atr, VALUE_ZONE_ATR) || isNear(distance.fromEma50Pct, VALUE_ZONE_PCT);
  const isExtended = isFar(distance.fromEma21Atr, EXTENDED_ATR) || isFar(distance.fromEma21Pct, EXTENDED_PCT);
  const isVeryExtended = isFar(distance.fromEma21Atr, VERY_EXTENDED_ATR) || isFar(distance.fromEma21Pct, VERY_EXTENDED_PCT);
  const isPullbackToValue = trendDirection !== 'MIXED' && (nearEma21 || nearEma50);
  const fastValues = [values.ema9, values.ema21, values.ema50].filter(isFiniteNumber);
  const fastCompressionPct = fastValues.length >= 2
    ? ((Math.max(...fastValues) - Math.min(...fastValues)) / Math.min(...fastValues)) * 100
    : null;
  const isCompressionCandidate = !isExtended && (
    nearEma21 ||
    nearEma50 ||
    (isFiniteNumber(fastCompressionPct) && fastCompressionPct <= 0.8)
  );
  const valueZone = isPullbackToValue
    ? 'AT_VALUE'
    : distance.fromEma21Pct == null
      ? 'UNKNOWN'
      : distance.fromEma21Pct > 0
        ? 'ABOVE_VALUE'
        : 'BELOW_VALUE';

  return {
    trendDirection,
    trendStrength,
    valueZone,
    isExtended,
    isVeryExtended,
    isPullbackToValue,
    isCompressionCandidate,
    slopeLabel: slope.label
  };
}

function lastFinite(values) {
  if (!Array.isArray(values)) return null;
  for (let i = values.length - 1; i >= 0; i -= 1) {
    if (isFiniteNumber(values[i])) return values[i];
  }
  return null;
}

function slopePct(values) {
  if (!Array.isArray(values)) return null;
  const lastIndex = values.length - 1;
  const last = values[lastIndex];
  if (!isFiniteNumber(last)) return null;
  for (let i = Math.max(0, lastIndex - 5); i < lastIndex; i += 1) {
    const previous = values[i];
    if (isFiniteNumber(previous) && previous !== 0) return ((last - previous) / previous) * 100;
  }
  return null;
}

function pctDistance(price, ma) {
  if (!isFiniteNumber(price) || !isFiniteNumber(ma) || ma === 0) return null;
  return ((price - ma) / ma) * 100;
}

function atrDistance(price, ma, atr) {
  if (!isFiniteNumber(price) || !isFiniteNumber(ma) || !isFiniteNumber(atr) || atr <= 0) return null;
  return (price - ma) / atr;
}

function compare(a, b, op) {
  if (!isFiniteNumber(a) || !isFiniteNumber(b)) return false;
  return op === '>' ? a > b : a < b;
}

function isNear(value, threshold) {
  return isFiniteNumber(value) && Math.abs(value) <= threshold;
}

function isFar(value, threshold) {
  return isFiniteNumber(value) && Math.abs(value) >= threshold;
}

function uniqueNumbers(values) {
  return [...new Set((Array.isArray(values) ? values : [])
    .map(Number)
    .filter(value => Number.isInteger(value) && value > 0))]
    .sort((a, b) => a - b);
}

function uniqueStrings(values) {
  return [...new Set((Array.isArray(values) ? values : [])
    .map(value => String(value || '').trim())
    .filter(Boolean))];
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}
