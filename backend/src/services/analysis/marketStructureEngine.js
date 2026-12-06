import { CANDLE_TIMEFRAME_MS, getCandleCloseTime, getCandleOpenTime, inspectCandleSeries } from './candleIntegrity.js';

const LOOKBACK_BY_TF = {
  '1m': 3,
  '5m': 4,
  '15m': 4,
  '1h': 5,
  '4h': 7,
  '1d': 10,
  '1w': 12
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function numberOr(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function getTime(candle) {
  return candle?.time ?? candle?.openTime ?? candle?.timestamp ?? null;
}

function calcATR(klines, period = 14) {
  if (!Array.isArray(klines) || klines.length < period + 1) return 0;
  const tr = [];
  for (let i = 1; i < klines.length; i++) {
    const current = klines[i];
    const previous = klines[i - 1];
    tr.push(Math.max(
      numberOr(current.high) - numberOr(current.low),
      Math.abs(numberOr(current.high) - numberOr(previous.close)),
      Math.abs(numberOr(current.low) - numberOr(previous.close))
    ));
  }
  const recent = tr.slice(-period);
  return recent.reduce((sum, value) => sum + value, 0) / recent.length;
}

export function findConfirmedSwings(klines, lookback = 5) {
  const highs = [];
  const lows = [];
  if (!Array.isArray(klines) || klines.length < (lookback * 2) + 1) {
    return { highs, lows, combined: [] };
  }

  for (let i = lookback; i < klines.length - lookback; i++) {
    const candle = klines[i];
    const high = numberOr(candle.high);
    const low = numberOr(candle.low);
    let isHigh = true;
    let isLow = true;

    for (let j = 1; j <= lookback; j++) {
      if (numberOr(klines[i - j].high) >= high || numberOr(klines[i + j].high) > high) {
        isHigh = false;
      }
      if (numberOr(klines[i - j].low) <= low || numberOr(klines[i + j].low) < low) {
        isLow = false;
      }
    }

    if (isHigh) highs.push({ type: 'high', price: high, index: i, time: getTime(candle) });
    if (isLow) lows.push({ type: 'low', price: low, index: i, time: getTime(candle) });
  }

  const combined = [...highs, ...lows]
    .sort((a, b) => a.index === b.index ? a.type.localeCompare(b.type) : a.index - b.index);
  return { highs, lows, combined };
}

// This is a causal pivot reference, not proof of the origin of an impulse.
export function buildConfirmedPivotReference({ candles, timeframe, direction, asOf, atr } = {}) {
  const unavailable = reason => ({ status: 'UNAVAILABLE', reason, isProvenImpulseOrigin: false });
  const lookback = LOOKBACK_BY_TF[timeframe];
  if (!Number.isFinite(asOf) || !lookback || !CANDLE_TIMEFRAME_MS[timeframe] || !['LONG', 'SHORT'].includes(direction) ||
      !Array.isArray(candles) || candles.length < lookback * 2 + 1 || candles.some(c => c?.isClosed !== true)) {
    return unavailable('INPUT_INSUFFICIENT_OR_UNVERIFIED');
  }
  const integrity = inspectCandleSeries(candles, timeframe, asOf);
  if (!integrity.executionSafe || candles.some(c => getCandleCloseTime(c, timeframe) - getCandleOpenTime(c) !== CANDLE_TIMEFRAME_MS[timeframe])) {
    return unavailable('CANDLES_INVALID_OR_STALE');
  }
  const swings = findConfirmedSwings(candles, lookback);
  const pivot = (direction === 'LONG' ? swings.lows : swings.highs).at(-1);
  if (!pivot || !Number.isInteger(pivot.index) || !Number.isFinite(pivot.price) || pivot.price <= 0) return unavailable('CONFIRMED_PIVOT_NOT_FOUND');
  const pivotOpenTime = getCandleOpenTime(candles[pivot.index]);
  const confirmedAt = getCandleCloseTime(candles[pivot.index + lookback], timeframe);
  const referencePrice = Number(candles.at(-1).close);
  if (!Number.isFinite(pivotOpenTime) || !Number.isFinite(confirmedAt) || confirmedAt > asOf || !Number.isFinite(referencePrice) || referencePrice <= 0) {
    return unavailable('PIVOT_TIME_OR_PRICE_INVALID');
  }
  const directionalDistance = direction === 'LONG' ? referencePrice - pivot.price : pivot.price - referencePrice;
  return { status: 'AVAILABLE', candidateType: 'CONFIRMED_PIVOT_REFERENCE', isProvenImpulseOrigin: false,
    rule: 'LATEST_CONFIRMED_OPPOSITE_SWING', timeframe, direction, pivotType: direction === 'LONG' ? 'LOW' : 'HIGH',
    pivotPrice: pivot.price, pivotOpenTime, confirmedAt, confirmationCandles: lookback,
    referencePrice, referenceClosedAt: integrity.lastCloseTime, displacementPct: directionalDistance / pivot.price * 100,
    displacementAtr: Number.isFinite(atr) && atr > 0 ? directionalDistance / atr : null };
}

function lastTwo(items) {
  if (!Array.isArray(items) || items.length < 2) return [null, null];
  return [items[items.length - 2], items[items.length - 1]];
}

function classifySwingBias(highs, lows, tolerance) {
  const [prevHigh, lastHigh] = lastTwo(highs);
  const [prevLow, lastLow] = lastTwo(lows);
  if (!prevHigh || !lastHigh || !prevLow || !lastLow) return 'unknown';

  const highsRising = lastHigh.price > prevHigh.price + tolerance;
  const highsFalling = lastHigh.price < prevHigh.price - tolerance;
  const lowsRising = lastLow.price > prevLow.price + tolerance;
  const lowsFalling = lastLow.price < prevLow.price - tolerance;

  if (highsRising && lowsRising) return 'bullish';
  if (highsFalling && lowsFalling) return 'bearish';
  if (lowsRising && !highsFalling) return 'bullish';
  if (highsFalling && !lowsRising) return 'bearish';
  return 'ranging';
}

function classifyRecentSlope(klines, tolerancePct = 0.015) {
  const recent = klines.slice(-Math.min(klines.length, 30));
  if (recent.length < 10) return 'unknown';
  const start = numberOr(recent[0].close);
  const end = numberOr(recent[recent.length - 1].close);
  if (start <= 0) return 'unknown';
  const pct = (end - start) / start;
  if (pct > tolerancePct) return 'bullish';
  if (pct < -tolerancePct) return 'bearish';
  return 'ranging';
}

function getStructureLabels(highs, lows, tolerance) {
  const [prevHigh, lastHigh] = lastTwo(highs);
  const [prevLow, lastLow] = lastTwo(lows);
  const labels = {
    lastHH: null,
    lastHL: null,
    lastLH: null,
    lastLL: null
  };

  if (prevHigh && lastHigh) {
    if (lastHigh.price > prevHigh.price + tolerance) labels.lastHH = lastHigh;
    else if (lastHigh.price < prevHigh.price - tolerance) labels.lastLH = lastHigh;
  }

  if (prevLow && lastLow) {
    if (lastLow.price > prevLow.price + tolerance) labels.lastHL = lastLow;
    else if (lastLow.price < prevLow.price - tolerance) labels.lastLL = lastLow;
  }

  return labels;
}

function calculateRangeState(klines, swings, atr, currentPrice, positionInZone, swingBias) {
  const recent = klines.slice(-Math.min(klines.length, 48));
  const rangeHigh = Math.max(...recent.map(k => numberOr(k.high)));
  const rangeLow = Math.min(...recent.map(k => numberOr(k.low)));
  const rangeWidth = Math.max(rangeHigh - rangeLow, 0);
  const rangeWidthPct = currentPrice > 0 ? rangeWidth / currentPrice : 0;
  const startClose = numberOr(recent[0]?.close, currentPrice);
  const directionalProgress = rangeWidth > 0 ? Math.abs(currentPrice - startClose) / rangeWidth : 0;
  const candleRanges = recent.map(k => Math.max(numberOr(k.high) - numberOr(k.low), 0));
  const avgRange = candleRanges.length
    ? candleRanges.reduce((sum, value) => sum + value, 0) / candleRanges.length
    : 0;
  const avgRangePct = currentPrice > 0 ? avgRange / currentPrice : 0;
  const middleZone = positionInZone >= 0.25 && positionInZone <= 0.75;
  const enoughAlternation = swings.combined.slice(-8).length >= 5;
  const compressed = atr > 0
    ? rangeWidth <= atr * 10
    : rangeWidthPct < 0.035;
  const lowProgress = directionalProgress < 0.42;
  const mixedSwings = swingBias === 'ranging' || swingBias === 'unknown';

  const confidence = [
    mixedSwings,
    middleZone,
    compressed,
    lowProgress,
    enoughAlternation,
    avgRangePct > 0 && avgRangePct < 0.012
  ].filter(Boolean).length;

  return {
    isRange: confidence >= 4,
    confidence,
    rangeHigh,
    rangeLow,
    rangeWidthPct,
    directionalProgress,
    avgRangePct,
    middleZone,
    compressed,
    lowProgress,
    enoughAlternation
  };
}

function buildFallbackStructure(klines, timeframe) {
  const last = klines[klines.length - 1];
  const currentPrice = numberOr(last?.close);
  const recentRange = klines.slice(-Math.min(klines.length, 100));
  const rangeHigh = Math.max(...recentRange.map(k => numberOr(k.high)));
  const rangeLow = Math.min(...recentRange.map(k => numberOr(k.low)));
  const positionInZone = clamp((currentPrice - rangeLow) / (rangeHigh - rangeLow || 0.0001), 0, 1);
  const slopeBias = classifyRecentSlope(klines);
  const trend = slopeBias === 'unknown' ? 'ranging' : slopeBias;
  return {
    version: 'market-structure-v1',
    timeframe,
    trend,
    phase: trend === 'ranging' ? 'range' : 'impulse',
    regime: trend === 'ranging' ? 'range' : 'trend',
    bos: false,
    bosDirection: null,
    choch: false,
    chochDirection: null,
    positionInZone,
    rangeHigh,
    rangeLow,
    lastHigh: rangeHigh,
    lastLow: rangeLow,
    protectedHigh: trend === 'bearish' ? rangeHigh : null,
    protectedLow: trend === 'bullish' ? rangeLow : null,
    isPullback: false,
    isReversalWarning: false,
    isRange: trend === 'ranging',
    events: trend === 'ranging' ? ['RANGE_LOW_STRUCTURE_DATA'] : ['SLOPE_TREND_LOW_STRUCTURE_DATA'],
    swings: { highs: [], lows: [], combined: [] },
    externalStructure: {},
    internalStructure: {},
    rangeState: { isRange: trend === 'ranging', confidence: trend === 'ranging' ? 4 : 0 }
  };
}

export function analyzeMarketStructure(klines, timeframe = '1h', options = {}) {
  if (!Array.isArray(klines) || klines.length < 12) {
    return {
      version: 'market-structure-v1',
      timeframe,
      trend: 'ranging',
      phase: 'range',
      regime: 'range',
      bos: false,
      choch: false,
      positionInZone: 0.5,
      rangeHigh: 0,
      rangeLow: 0,
      lastHigh: 0,
      lastLow: 0,
      protectedHigh: null,
      protectedLow: null,
      isPullback: false,
      isReversalWarning: false,
      isRange: true,
      events: ['INSUFFICIENT_STRUCTURE_DATA'],
      swings: { highs: [], lows: [], combined: [] },
      externalStructure: {},
      internalStructure: {},
      rangeState: { isRange: true, confidence: 5 }
    };
  }

  const lookback = Number(options.lookback || LOOKBACK_BY_TF[timeframe] || 5);
  const last = klines[klines.length - 1];
  const currentPrice = numberOr(last.close);
  const recentRange = klines.slice(-Math.min(klines.length, 100));
  const rangeHigh = Math.max(...recentRange.map(k => numberOr(k.high)));
  const rangeLow = Math.min(...recentRange.map(k => numberOr(k.low)));
  const positionInZone = clamp((currentPrice - rangeLow) / (rangeHigh - rangeLow || 0.0001), 0, 1);
  const atr = calcATR(klines, 14);
  const breakBuffer = Math.max(atr * 0.05, currentPrice * 0.0003);
  const swingTolerance = Math.max(atr * 0.12, currentPrice * 0.001);
  const swings = findConfirmedSwings(klines, lookback);

  if (swings.highs.length < 2 || swings.lows.length < 2) {
    return buildFallbackStructure(klines, timeframe);
  }

  const lastHighSwing = swings.highs[swings.highs.length - 1];
  const lastLowSwing = swings.lows[swings.lows.length - 1];
  const labels = getStructureLabels(swings.highs, swings.lows, swingTolerance);
  const swingBias = classifySwingBias(swings.highs, swings.lows, swingTolerance);
  const rangeState = calculateRangeState(klines, swings, atr, currentPrice, positionInZone, swingBias);

  let trend = swingBias === 'unknown' ? classifyRecentSlope(klines) : swingBias;
  if (trend === 'unknown') trend = 'ranging';

  let protectedLow = trend === 'bullish'
    ? numberOr((labels.lastHL || lastLowSwing)?.price, null)
    : null;
  let protectedHigh = trend === 'bearish'
    ? numberOr((labels.lastLH || lastHighSwing)?.price, null)
    : null;

  // VALIDAÇÃO DE DESLOCAMENTO (Displacement): Rompimento exige corpo de vela decisivo e volume, não apenas pavio ou micropreço
  const breakoutBody = Math.abs(last.close - last.open);
  const breakoutRange = Math.max(last.high - last.low, 0.0001);
  const bodyRatio = breakoutBody / breakoutRange;
  const avgVol = klines.slice(-20).reduce((sum, k) => sum + numberOr(k.volume), 0) / 20;
  const hasVolume = numberOr(last.volume) > avgVol * 0.8;
  const hasDisplacement = bodyRatio >= 0.55 && hasVolume;

  const bullishBreak = !!lastHighSwing && currentPrice > lastHighSwing.price + breakBuffer && hasDisplacement;
  const bearishBreak = !!lastLowSwing && currentPrice < lastLowSwing.price - breakBuffer && hasDisplacement;
  const bullishProtectedBreak = protectedHigh !== null && currentPrice > protectedHigh + breakBuffer && hasDisplacement;
  const bearishProtectedBreak = protectedLow !== null && currentPrice < protectedLow - breakBuffer && hasDisplacement;

  let bos = false;
  let bosDirection = null;
  let choch = false;
  let chochDirection = null;
  let phase = 'range';
  let regime = 'range';
  const events = [];

  if (trend === 'bullish' && bearishProtectedBreak) {
    choch = true;
    chochDirection = 'bearish';
    trend = 'bearish';
    phase = 'reversal_warning';
    regime = 'transition';
    protectedHigh = lastHighSwing?.price ?? rangeHigh;
    events.push('BEARISH_CHOCH_PROTECTED_LOW_LOST');
  } else if (trend === 'bearish' && bullishProtectedBreak) {
    choch = true;
    chochDirection = 'bullish';
    trend = 'bullish';
    phase = 'reversal_warning';
    regime = 'transition';
    protectedLow = lastLowSwing?.price ?? rangeLow;
    events.push('BULLISH_CHOCH_PROTECTED_HIGH_BROKEN');
  } else if (bullishBreak) {
    bos = true;
    bosDirection = 'bullish';
    trend = 'bullish';
    phase = 'impulse';
    regime = 'trend';
    protectedLow = lastLowSwing?.price ?? protectedLow;
    events.push(swingBias === 'bearish' ? 'BULLISH_REVERSAL_BREAK' : 'BULLISH_BOS_CONTINUATION');
  } else if (bearishBreak) {
    bos = true;
    bosDirection = 'bearish';
    trend = 'bearish';
    phase = 'impulse';
    regime = 'trend';
    protectedHigh = lastHighSwing?.price ?? protectedHigh;
    events.push(swingBias === 'bullish' ? 'BEARISH_REVERSAL_BREAK' : 'BEARISH_BOS_CONTINUATION');
  } else if (rangeState.isRange && !bullishBreak && !bearishBreak && !bullishProtectedBreak && !bearishProtectedBreak) {
    const rangeOverride =
      rangeState.confidence >= 5 ||
      (rangeState.confidence >= 4 && rangeState.middleZone && rangeState.compressed && rangeState.enoughAlternation) ||
      (rangeState.directionalProgress < 0.28 && rangeState.enoughAlternation);
    if (rangeOverride) {
      trend = 'ranging';
      phase = 'range';
      regime = 'range';
      protectedLow = null;
      protectedHigh = null;
      events.push('RANGE_COMPRESSION_NO_STRUCTURAL_ADVANCE');
    } else {
      // 🚀 UPGRADE SMC: Persistência de Tendência (Trend Memory)
      // Impede que pullbacks saudáveis sejam lidos cegamente como "ranging", matando o trade prematuramente.
      if (trend === 'bullish' && (protectedLow === null || currentPrice > protectedLow + breakBuffer)) {
        phase = 'pullback';
        regime = 'trend';
        events.push('BULLISH_CONSOLIDATION_PULLBACK');
      } else if (trend === 'bearish' && (protectedHigh === null || currentPrice < protectedHigh - breakBuffer)) {
        phase = 'pullback';
        regime = 'trend';
        events.push('BEARISH_CONSOLIDATION_PULLBACK');
      } else {
        trend = 'ranging';
        phase = 'range';
        regime = 'range';
        events.push('RANGE_COMPRESSION_NO_STRUCTURAL_ADVANCE');
      }
    }
  } else if (!hasDisplacement && (currentPrice > (lastHighSwing?.price || Infinity) || currentPrice < (lastLowSwing?.price || 0))) {
    // Se passou do nível mas não teve deslocamento de corpo, é Liquidity Sweep (Fakeout) e mantemos a estrutura intacta
    trend = swingBias === 'unknown' ? 'ranging' : swingBias;
    phase = 'range';
    regime = trend === 'ranging' ? 'range' : 'trend';
    events.push('LIQUIDITY_SWEEP_REJECTION');
  } else if (trend === 'bullish') {
    regime = 'trend';
    const drawdownFromHigh = lastHighSwing?.price ? lastHighSwing.price - currentPrice : 0;
    const pullbackDepthOk = protectedLow === null || currentPrice > protectedLow + breakBuffer;
    phase = drawdownFromHigh > Math.max(atr * 0.35, currentPrice * 0.0025) && pullbackDepthOk
      ? 'pullback'
      : 'impulse';
    events.push(phase === 'pullback' ? 'BULLISH_PULLBACK_PROTECTED_LOW_INTACT' : 'BULLISH_TREND_INTACT');
  } else if (trend === 'bearish') {
    regime = 'trend';
    const bounceFromLow = lastLowSwing?.price ? currentPrice - lastLowSwing.price : 0;
    const pullbackDepthOk = protectedHigh === null || currentPrice < protectedHigh - breakBuffer;
    phase = bounceFromLow > Math.max(atr * 0.35, currentPrice * 0.0025) && pullbackDepthOk
      ? 'pullback'
      : 'impulse';
    events.push(phase === 'pullback' ? 'BEARISH_PULLBACK_PROTECTED_HIGH_INTACT' : 'BEARISH_TREND_INTACT');
  } else {
    trend = 'ranging';
    phase = 'range';
    regime = 'range';
    events.push('RANGE_NO_DIRECTIONAL_STRUCTURE');
  }

  const isPullback = phase === 'pullback';
  const isReversalWarning = phase === 'reversal_warning';
  const isRange = regime === 'range';

  return {
    version: 'market-structure-v1',
    timeframe,
    trend,
    phase,
    regime,
    bos,
    bosDirection,
    choch,
    chochDirection,
    positionInZone,
    rangeHigh,
    rangeLow,
    lastHigh: lastHighSwing?.price ?? rangeHigh,
    lastLow: lastLowSwing?.price ?? rangeLow,
    protectedHigh,
    protectedLow,
    isPullback,
    isReversalWarning,
    isRange,
    events,
    swings,
    externalStructure: {
      ...labels,
      protectedHigh,
      protectedLow,
      swingBias
    },
    internalStructure: {
      lastHigh: lastHighSwing,
      lastLow: lastLowSwing,
      bullishBreak,
      bearishBreak,
      breakBuffer,
      swingTolerance
    },
    rangeState,
    quality: {
      atr,
      breakBuffer,
      swingTolerance,
      swingCount: swings.combined.length,
      rangeConfidence: rangeState.confidence
    }
  };
}
