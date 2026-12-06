import * as indicators from './indicators.js';
import { usableCvdEvidence } from './cvdEvidence.js';

const VERSION = 'market-regime-engine-v2';
const POLICY_VERSION = 'regime-policy-v1';

const STATUS_RANK = { INVALID: 0, WATCH: 1, VALID: 2 };
const INVALIDATION_RULES = {
  RANGE_STRUCTURE: { cap: 4.4, status: 'INVALID', hard: true },
  CHOCH_AGAINST_CONTINUATION: { cap: 5.9, status: 'WATCH' },
  LOW_ADX: { cap: 6.4, status: 'WATCH' },
  STRONG_TREND_WITHOUT_CHOCH: { cap: 5.5, status: 'WATCH' },
  NO_REVERSAL_DIRECTION: { cap: 4.4, status: 'INVALID', hard: true },
  EXPANSION_ALREADY_STARTED: { cap: 5.9, status: 'WATCH' },
  BREAKOUT_ALREADY_ACTIVE: { cap: 4.4, status: 'INVALID', hard: true },
  NO_CLOSE_OUTSIDE_RANGE: { cap: 4.4, status: 'INVALID', hard: true },
  NO_RETEST_YET: { cap: 6.9, status: 'WATCH' },
  BREAKOUT_ACTIVE: { cap: 4.4, status: 'INVALID', hard: true },
  TREND_ADX_ACTIVE: { cap: 5.4, status: 'WATCH' }
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round1 = (value) => Number((Number(value || 0)).toFixed(1));
const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const avg = (values = []) => {
  const clean = values.map(Number).filter(Number.isFinite);
  return clean.length ? clean.reduce((sum, value) => sum + value, 0) / clean.length : 0;
};
const lastFinite = (values = []) => [...values].reverse().find(isFiniteNumber);

function statusFromScore(score) {
  return score >= 7 ? 'VALID' : score >= 4.5 ? 'WATCH' : 'INVALID';
}

function minStatus(a, b) {
  return STATUS_RANK[a] <= STATUS_RANK[b] ? a : b;
}

function applyInvalidationRules(rawScore, invalidations = []) {
  let score = rawScore;
  let status = statusFromScore(rawScore);
  const appliedInvalidations = [];

  for (const reason of invalidations) {
    const rule = INVALIDATION_RULES[reason];
    if (!rule) continue;
    if (Number.isFinite(rule.cap)) score = Math.min(score, rule.cap);
    status = minStatus(status, rule.status || status);
    appliedInvalidations.push({ reason, cap: rule.cap, status: rule.status, hard: rule.hard === true });
  }

  status = minStatus(statusFromScore(score), status);
  return { score, status, appliedInvalidations };
}

function normalizeCandles(klines = []) {
  return Array.isArray(klines)
    ? klines.map(k => ({
        open: Number(k.open),
        high: Number(k.high),
        low: Number(k.low),
        close: Number(k.close),
        volume: Number(k.volume || 0),
        time: k.time ?? k.openTime ?? k.timestamp ?? null
      })).filter(k => [k.open, k.high, k.low, k.close, k.volume].every(Number.isFinite))
    : [];
}

function scoreModule({ key, name, direction = 'NEUTRAL', action = 'INVALID', filters = [], invalidations = [], metadata = {} }) {
  const rawScore = clamp(filters.reduce((sum, filter) => sum + (filter.passed ? Number(filter.weight || 0) : 0), 0), 0, 10);
  const { score, status, appliedInvalidations } = applyInvalidationRules(rawScore, invalidations);
  return {
    key,
    name,
    direction,
    action: status === 'INVALID' ? 'INVALID' : action,
    status,
    rawScore: round1(rawScore),
    score: round1(score),
    regimeScore: round1(score),
    score100: Math.round(score * 10),
    filters,
    invalidations,
    appliedInvalidations,
    reasons: filters.filter(f => f.passed).map(f => f.reason || f.name),
    metadata
  };
}

function buildFeatures(input = {}) {
  const candles = normalizeCandles(input.klines);
  const closes = candles.map(k => k.close);
  const highs = candles.map(k => k.high);
  const lows = candles.map(k => k.low);
  const volumes = candles.map(k => k.volume);
  const last = candles[candles.length - 1] || {};
  const prev = candles[candles.length - 2] || {};
  const prior20 = candles.slice(-21, -1);
  const prior10 = candles.slice(-11, -1);
  const last20 = candles.slice(-20);
  const last50 = candles.slice(-50);
  const currentPrice = Number(input.currentPrice || last.close || 0);
  const range20High = prior20.length ? Math.max(...prior20.map(k => k.high)) : null;
  const range20Low = prior20.length ? Math.min(...prior20.map(k => k.low)) : null;
  const range10High = prior10.length ? Math.max(...prior10.map(k => k.high)) : null;
  const range10Low = prior10.length ? Math.min(...prior10.map(k => k.low)) : null;
  const range20 = range20High != null && range20Low != null ? range20High - range20Low : 0;
  const range10 = range10High != null && range10Low != null ? range10High - range10Low : 0;
  const fullRange20 = last20.length ? Math.max(...last20.map(k => k.high)) - Math.min(...last20.map(k => k.low)) : 0;
  const fullRange50 = last50.length ? Math.max(...last50.map(k => k.high)) - Math.min(...last50.map(k => k.low)) : 0;
  const candleRange = Math.max(0, Number(last.high || 0) - Number(last.low || 0));
  const candleBody = Math.abs(Number(last.close || 0) - Number(last.open || 0));
  const bodyRatio = candleRange > 0 ? candleBody / candleRange : 0;
  const upperWickRatio = candleRange > 0 ? (Number(last.high || 0) - Math.max(Number(last.open || 0), Number(last.close || 0))) / candleRange : 0;
  const lowerWickRatio = candleRange > 0 ? (Math.min(Number(last.open || 0), Number(last.close || 0)) - Number(last.low || 0)) / candleRange : 0;
  const avgRange20 = avg(last20.map(k => k.high - k.low));
  const avgVolume20 = avg(volumes.slice(-20));
  const avgVolume5 = avg(volumes.slice(-5));
  const volumeRelative = avgVolume20 > 0 ? Number(last.volume || 0) / avgVolume20 : 0;
  const volumeDry = avgVolume20 > 0 && avgVolume5 > 0 && avgVolume5 < avgVolume20 * 0.75;
  const volumeExpansion = volumeRelative >= 1.25 || input.stage4?.volumeSpike === true;
  const volumeImpulse = volumeRelative >= 1.5 || input.stage4?.volumeStrength === 'STRONG';
  const volumeCv = avgVolume20 > 0
    ? Math.sqrt(avg(volumes.slice(-20).map(v => (v - avgVolume20) ** 2))) / avgVolume20
    : 0;
  const ema21 = lastFinite(indicators.calcEMA(closes, 21) || []);
  const ema50 = lastFinite(indicators.calcEMA(closes, 50) || []);
  const ema200 = lastFinite(indicators.calcEMA(closes, 200) || []);
  const macdArrays = indicators.calcMACD(closes, true);
  const macdHistogram = macdArrays?.histogram || [];
  const macd = input.macdData || indicators.calcMACD(closes);
  const macdHist = isFiniteNumber(macd?.histogram) ? macd.histogram : lastFinite(macdHistogram);
  const macdPrevHist = lastFinite(macdHistogram.slice(0, -1));
  const inputRsi = Number(input.rsi ?? input.rsiValue ?? input.stage6?.rsi);
  const calculatedRsi = indicators.calcRSI(closes);
  const rsiValue = Number.isFinite(inputRsi) ? inputRsi : Number(calculatedRsi);
  const adx = input.adxData || indicators.calcADX(candles);
  const hasAdx = Number.isFinite(Number(adx?.value));
  const adxValue = hasAdx ? Number(adx.value) : 0;
  const adxPrevValue = Number.isFinite(Number(adx?.prevValue)) ? Number(adx.prevValue) : 0;
  const atrArray = indicators.calcATR(candles, 14, true) || [];
  const atr = lastFinite(atrArray) || 0;
  const avgAtr50 = avg(atrArray.slice(-50).filter(Number.isFinite));
  const bbArrays = indicators.calcBollingerBands(closes, 20, true);
  const bbLastUpper = lastFinite(bbArrays?.upper || []);
  const bbLastMiddle = lastFinite(bbArrays?.middle || []);
  const bbLastLower = lastFinite(bbArrays?.lower || []);
  const bbBandwidth = bbLastMiddle > 0 ? ((bbLastUpper - bbLastLower) / bbLastMiddle) * 100 : null;
  const bbWidths = (bbArrays?.upper || []).map((upper, index) => {
    const middle = bbArrays?.middle?.[index];
    const lower = bbArrays?.lower?.[index];
    return isFiniteNumber(upper) && isFiniteNumber(middle) && middle > 0 && isFiniteNumber(lower)
      ? ((upper - lower) / middle) * 100
      : null;
  }).filter(Number.isFinite);
  const avgBbWidth50 = avg(bbWidths.slice(-50));
  const stage1 = input.stage1 || {};
  const stage2 = input.stage2 || {};
  const stage3 = input.stage3 || {};
  const stage4 = input.stage4 || {};
  const stage5 = input.stage5 || {};
  const stage6 = input.stage6 || {};
  const sweeps = Array.isArray(stage2.sweeps) ? stage2.sweeps : [];
  const hasBullishSweep = sweeps.some(sweep => String(sweep.type || '').includes('BULLISH'));
  const hasBearishSweep = sweeps.some(sweep => String(sweep.type || '').includes('BEARISH'));
  const orderBlocks = Array.isArray(stage3.orderBlocks) ? stage3.orderBlocks : [];
  const fvgs = Array.isArray(stage3.fairValueGaps) ? stage3.fairValueGaps : [];
  const patterns = Array.isArray(stage5.patterns) ? stage5.patterns : [];
  const candlestickPatterns = Array.isArray(stage5.candlestickPatterns)
    ? stage5.candlestickPatterns
    : Array.isArray(input.candlestickPatterns)
      ? input.candlestickPatterns
      : [];
  const rangePosition = range20 > 0 && range20Low != null ? (currentPrice - range20Low) / range20 : 0.5;

  return {
    candles,
    closes,
    highs,
    lows,
    volumes,
    last,
    prev,
    currentPrice,
    range20High,
    range20Low,
    range20,
    range10,
    fullRange20,
    fullRange50,
    rangePosition: clamp(rangePosition, 0, 1),
    nearRangeHigh: range20 > 0 && rangePosition >= 0.78,
    nearRangeLow: range20 > 0 && rangePosition <= 0.22,
    candleRange,
    candleBody,
    bodyRatio,
    upperWickRatio,
    lowerWickRatio,
    avgRange20,
    avgVolume20,
    volumeRelative,
    volumeDry,
    volumeExpansion,
    volumeImpulse,
    volumeCv,
    ema21,
    ema50,
    ema200,
    emaBullish: currentPrice > ema21 && ema21 > ema50 && (!ema200 || ema50 > ema200),
    emaBearish: currentPrice < ema21 && ema21 < ema50 && (!ema200 || ema50 < ema200),
    macdHist,
    macdPrevHist,
    macdAcceleratingUp: isFiniteNumber(macdHist) && isFiniteNumber(macdPrevHist) && macdHist > macdPrevHist,
    macdAcceleratingDown: isFiniteNumber(macdHist) && isFiniteNumber(macdPrevHist) && macdHist < macdPrevHist,
    hasAdx,
    adxValue,
    adxPrevValue,
    hasRsi: Number.isFinite(rsiValue),
    rsi: Number.isFinite(rsiValue) ? rsiValue : null,
    adxExpanding: adxValue >= 18 && adxValue > adxPrevValue,
    atr,
    avgAtr50,
    atrCompressed: avgAtr50 > 0 && atr < avgAtr50 * 0.78,
    bbBandwidth,
    avgBbWidth50,
    bbCompressed: avgBbWidth50 > 0 && bbBandwidth != null && bbBandwidth < avgBbWidth50 * 0.72,
    lowRecentExpansion: fullRange50 > 0 && fullRange20 < fullRange50 * 0.58,
    rangeContracting: range20 > 0 && range10 > 0 && range10 < range20 * 0.68,
    smallCandle: avgRange20 > 0 && candleRange < avgRange20 * 0.72 && bodyRatio < 0.45,
    impulsiveCandle: avgRange20 > 0 && candleRange > avgRange20 * 1.15 && bodyRatio >= 0.58,
    bullishCandle: Number(last.close || 0) > Number(last.open || 0),
    bearishCandle: Number(last.close || 0) < Number(last.open || 0),
    breakoutUp: range20High != null && currentPrice > range20High,
    breakoutDown: range20Low != null && currentPrice < range20Low,
    hasBullishSweep,
    hasBearishSweep,
    orderBlocks,
    fvgs,
    patterns,
    candlestickPatterns,
    stage1,
    stage2,
    stage3,
    stage4,
    stage5,
    stage6,
    mtf: input.multiTimeframeComposite || {},
    earlyMove: input.earlyMove || null,
    movementLifecycle: input.movementLifecycle || null,
    realCvd: usableCvdEvidence(input.realCvd, { now: input.asOfTime ?? Date.now() }),
    orderFlow: input.derivatives?.orderFlow || {}
  };
}

function bestCandlestick(f, direction, type, options = {}) {
  if (!direction || direction === 'NEUTRAL') return null;
  const minConfidence = Number.isFinite(options.minConfidence) ? options.minConfidence : 0;
  const candidates = (f.candlestickPatterns || []).filter(pattern =>
    pattern.direction === direction &&
    (!type || pattern.type === type) &&
    Number(pattern.confidence || 0) >= minConfidence &&
    (options.requireConfirmed !== true || pattern.confirmed === true)
  );
  if (!candidates.length) return null;
  return [...candidates].sort((a, b) => Number(b.confidence || 0) - Number(a.confidence || 0))[0];
}

function bestReversalPatternHypothesis(f, direction) {
  if (!direction || direction === 'NEUTRAL') return null;
  return (f.patterns || [])
    .filter(pattern =>
      pattern?.type === 'reversal' &&
      pattern?.direction === direction &&
      Number(pattern?.confidence || 0) >= 4.8
    )
    .sort((a, b) => Number(b.confidence || 0) - Number(a.confidence || 0))[0] || null;
}

function evaluateTurningPointFormation(f) {
  const trend = String(f.stage1?.trend || '').toLowerCase();
  const direction = trend === 'bullish' ? 'SHORT' : trend === 'bearish' ? 'LONG' : 'NEUTRAL';
  const expectedDivergence = direction === 'LONG' ? 'bullish' : direction === 'SHORT' ? 'bearish' : 'none';
  const divergence = direction !== 'NEUTRAL' && f.stage6?.divergenceType === expectedDivergence;
  const exhaustion = Number(f.stage6?.exhaustionLevel || f.stage6?.exhaustionScore || 0) >= 0.45 ||
    f.stage6?.isWeakening === true;
  const rejection = direction === 'LONG' ? f.lowerWickRatio >= 0.42 : direction === 'SHORT' ? f.upperWickRatio >= 0.42 : false;
  const firstResponse = direction === 'LONG'
    ? f.bullishCandle && f.bodyRatio >= 0.32
    : direction === 'SHORT'
      ? f.bearishCandle && f.bodyRatio >= 0.32
      : false;
  const stage6DirectionMatches = f.stage6?.turningPointDirection === direction;
  const fastResponse = stage6DirectionMatches &&
    Math.max(
      Number(f.stage6?.timeframeEvidence?.response5m || 0),
      Number(f.stage6?.timeframeEvidence?.response15m || 0)
    ) >= 0.55;
  const momentumLosing = direction === 'LONG'
    ? isFiniteNumber(f.macdHist) && isFiniteNumber(f.macdPrevHist) && f.macdHist > f.macdPrevHist
    : direction === 'SHORT'
      ? isFiniteNumber(f.macdHist) && isFiniteNumber(f.macdPrevHist) && f.macdHist < f.macdPrevHist
      : false;
  const flowDeterioration = stage6DirectionMatches && f.stage6?.timeframeEvidence?.obvDeterioration === true;
  const adxLosing = f.hasAdx && f.adxPrevValue > 0 && f.adxValue < f.adxPrevValue - 1;
  const reversalPattern = bestReversalPatternHypothesis(f, direction);
  const patternHypothesis = !!reversalPattern;
  const patternConfirmed = reversalPattern?.confirmed === true;
  const distanceFromEmaAtr = f.atr > 0 && Number.isFinite(f.ema21)
    ? Math.abs(f.currentPrice - f.ema21) / f.atr
    : 0;
  const extended = direction === 'LONG'
    ? f.currentPrice < f.ema21 && distanceFromEmaAtr >= 1.2
    : direction === 'SHORT'
      ? f.currentPrice > f.ema21 && distanceFromEmaAtr >= 1.2
      : false;
  const evidenceCount = [divergence, exhaustion, rejection, firstResponse, fastResponse, momentumLosing, flowDeterioration, adxLosing, extended, patternHypothesis]
    .filter(Boolean).length;
  const forming = direction !== 'NEUTRAL' && evidenceCount >= 3 && (
    (divergence && (rejection || momentumLosing || firstResponse || fastResponse)) ||
    (exhaustion && (momentumLosing || flowDeterioration) && (rejection || firstResponse || fastResponse || adxLosing)) ||
    (extended && rejection && (firstResponse || fastResponse)) ||
    (patternHypothesis && exhaustion && (momentumLosing || rejection || firstResponse || fastResponse || divergence))
  );

  return {
    direction,
    priorTrend: trend || 'unknown',
    forming,
    evidenceCount,
    divergence,
    exhaustion,
    rejection,
    firstResponse,
    fastResponse,
    momentumLosing,
    flowDeterioration,
    adxLosing,
    patternHypothesis,
    patternConfirmed,
    patternName: reversalPattern?.name || null,
    patternState: reversalPattern?.lifecycle?.state || (patternConfirmed ? 'BREAK_CONFIRMED' : 'FORMING'),
    extended,
    distanceFromEmaAtr: round1(distanceFromEmaAtr)
  };
}

function evaluateTrendContinuation(f) {
  const bullish = f.stage1.trend === 'bullish';
  const bearish = f.stage1.trend === 'bearish';
  const direction = bullish ? 'LONG' : bearish ? 'SHORT' : 'NEUTRAL';
  const macdOk = direction === 'LONG' ? f.macdHist > 0 : direction === 'SHORT' ? f.macdHist < 0 : false;
  const emaOk = direction === 'LONG' ? f.emaBullish : direction === 'SHORT' ? f.emaBearish : false;
  const candleOk = direction === 'LONG' ? f.bullishCandle : direction === 'SHORT' ? f.bearishCandle : false;
  const continuationCandlestick = bestCandlestick(f, direction, 'continuation', { requireConfirmed: true, minConfidence: 6.5 });
  const pullbackHealthy = f.stage1.phase === 'pullback' || f.stage1.phase === 'impulse';
  const htfAligned = direction !== 'NEUTRAL' && (f.mtf?.direction === direction || f.mtf?.agreement === 'aligned');

  return scoreModule({
    key: 'trend',
    name: 'Trend Continuation',
    direction,
    action: direction === 'LONG' ? 'LONG_CONTINUATION' : direction === 'SHORT' ? 'SHORT_CONTINUATION' : 'INVALID',
    filters: [
      { name: 'directional_structure', passed: bullish || bearish, weight: 1.5, value: f.stage1.trend, reason: 'directional_structure' },
      { name: 'adx_trend', passed: f.adxValue >= 20 || (f.adxValue >= 15 && f.adxExpanding), weight: f.adxValue >= 25 ? 1.3 : 0.9, value: round1(f.adxValue), reason: 'adx_above_trend_floor' },
      { name: 'ema_stack', passed: emaOk, weight: 1.2, value: direction, reason: 'ema_stack_aligned' },
      { name: 'macd_favorable', passed: macdOk, weight: 1.0, value: round1(f.macdHist), reason: 'macd_favorable' },
      { name: 'volume_growing', passed: f.volumeExpansion, weight: 0.8, value: round1(f.volumeRelative), reason: 'volume_expansion_supports_continuation' },
      { name: 'bos_confirmed', passed: f.stage1.bos === true, weight: 1.1, value: !!f.stage1.bos, reason: 'bos_confirmed' },
      { name: 'healthy_pullback_or_impulse', passed: pullbackHealthy, weight: 1.0, value: f.stage1.phase, reason: 'healthy_trend_phase' },
      { name: 'clean_structure', passed: (bullish || bearish) && f.stage1.choch !== true, weight: 0.9, value: f.stage1.phase, reason: 'clean_structure_without_choch' },
      { name: 'mtf_alignment', passed: htfAligned, weight: 0.7, value: f.mtf?.agreement || 'unknown', reason: 'timeframes_do_not_fight_trend' },
      { name: 'continuation_candle', passed: candleOk && f.bodyRatio >= 0.45, weight: 0.5, value: round1(f.bodyRatio * 100), reason: 'continuation_candle' },
      { name: 'continuation_candlestick_pattern', passed: !!continuationCandlestick, weight: 0.4, value: continuationCandlestick?.name || null, reason: 'confirmed_continuation_candlestick' }
    ],
    invalidations: [
      ...(f.stage1.trend === 'ranging' ? ['RANGE_STRUCTURE'] : []),
      ...(f.stage1.choch ? ['CHOCH_AGAINST_CONTINUATION'] : []),
      ...(f.hasAdx && f.adxValue < 15 ? ['LOW_ADX'] : [])
    ]
  });
}

export function isSweepAligned(direction, sweeps = []) {
  const normalizedDirection = String(direction || '').toUpperCase();
  const types = Array.isArray(sweeps) ? sweeps.map(sweep => String(sweep?.type || '').toUpperCase()) : [];
  return (normalizedDirection === 'LONG' && types.some(type => type.includes('BULLISH'))) ||
    (normalizedDirection === 'SHORT' && types.some(type => type.includes('BEARISH')));
}

function evaluateReversal(f) {
  const rsiValue = Number(f.rsi);
  const hasRsi = f.hasRsi && Number.isFinite(rsiValue);
  const rsiLong = (hasRsi && rsiValue <= 32) || f.lowerWickRatio >= 0.55 || f.hasBullishSweep;
  const rsiShort = (hasRsi && rsiValue >= 68) || f.upperWickRatio >= 0.55 || f.hasBearishSweep;
  const chochDirection = String(f.stage1.chochDirection || '').toLowerCase();
  const bullishCandlestick = bestCandlestick(f, 'LONG', 'reversal', { minConfidence: 5.5 });
  const bearishCandlestick = bestCandlestick(f, 'SHORT', 'reversal', { minConfidence: 5.5 });
  const bullishCandlestickContext =
    !!bullishCandlestick &&
    (bullishCandlestick.confirmed === true || Number(bullishCandlestick.confidence || 0) >= 7) &&
    (f.nearRangeLow || f.lowerWickRatio >= 0.35 || f.hasBullishSweep || chochDirection === 'bullish' || (hasRsi && rsiValue <= 45));
  const bearishCandlestickContext =
    !!bearishCandlestick &&
    (bearishCandlestick.confirmed === true || Number(bearishCandlestick.confidence || 0) >= 7) &&
    (f.nearRangeHigh || f.upperWickRatio >= 0.35 || f.hasBearishSweep || chochDirection === 'bearish' || (hasRsi && rsiValue >= 55));
  const turningPoint = evaluateTurningPointFormation(f);
  const direction = f.hasBullishSweep || chochDirection === 'bullish'
    ? 'LONG'
    : f.hasBearishSweep || chochDirection === 'bearish'
      ? 'SHORT'
      : turningPoint.forming
        ? turningPoint.direction
        : (rsiLong && !rsiShort) || (bullishCandlestickContext && !bearishCandlestickContext)
          ? 'LONG'
          : (rsiShort && !rsiLong) || (bearishCandlestickContext && !bullishCandlestickContext)
            ? 'SHORT'
            : 'NEUTRAL';
  const relevantSweep = isSweepAligned(direction, f.stage2?.sweeps || []);
  const relevantChoch = f.stage1.choch === true &&
    (!chochDirection || chochDirection === String(direction || '').toLowerCase());
  const rejection = direction === 'LONG' ? f.lowerWickRatio >= 0.45 : direction === 'SHORT' ? f.upperWickRatio >= 0.45 : false;
  const relevantFvg = f.fvgs.some(fvg => direction === 'LONG' ? fvg.type === 'bullish' : direction === 'SHORT' ? fvg.type === 'bearish' : false);
  const relevantOb = f.orderBlocks.some(ob => direction === 'LONG' ? ob.type === 'bullish' : direction === 'SHORT' ? ob.type === 'bearish' : false);
  const relevantCandlestick = direction === 'LONG' ? bullishCandlestickContext : direction === 'SHORT' ? bearishCandlestickContext : false;
  const relevantCandlestickName = direction === 'LONG' ? bullishCandlestick?.name : direction === 'SHORT' ? bearishCandlestick?.name : null;
  const exhaustion = Number(f.stage6?.exhaustionLevel || f.stage6?.exhaustionScore || 0) >= 0.45 || f.stage6?.isWeakening === true;
  const expectedDivergence = direction === 'LONG' ? 'bullish' : direction === 'SHORT' ? 'bearish' : 'none';
  const divergence = direction !== 'NEUTRAL' && f.stage6?.divergenceType === expectedDivergence;
  const turningPointForDirection = turningPoint.forming && turningPoint.direction === direction;

  return scoreModule({
    key: 'reversal',
    name: 'Reversal',
    direction,
    action: turningPointForDirection && !(relevantSweep && relevantChoch)
      ? 'WATCH_REVERSAL_FORMING'
      : direction === 'LONG'
        ? 'LONG_REVERSAL'
        : direction === 'SHORT'
          ? 'SHORT_REVERSAL'
          : 'INVALID',
    filters: [
      { name: 'rsi_extreme', passed: hasRsi && (rsiValue <= 32 || rsiValue >= 68), weight: 1.2, value: hasRsi ? round1(rsiValue) : null, reason: 'rsi_extreme' },
      { name: 'divergence', passed: !!divergence, weight: 1.2, value: f.stage6?.divergenceType || 'none', reason: 'momentum_divergence' },
      { name: 'liquidity_sweep', passed: relevantSweep, weight: 1.7, value: direction, reason: 'liquidity_sweep_in_reversal_direction' },
      { name: 'choch', passed: relevantChoch, weight: 1.3, value: f.stage1.chochDirection || true, reason: 'choch_detected' },
      { name: 'volume_exhaustion', passed: exhaustion, weight: 1.0, value: f.stage6?.exhaustionLevel || f.stage6?.exhaustionScore || 0, reason: 'volume_or_momentum_exhaustion' },
      { name: 'wick_rejection', passed: rejection, weight: 1.0, value: round1((direction === 'LONG' ? f.lowerWickRatio : f.upperWickRatio) * 100), reason: 'rejection_wick' },
      { name: 'candlestick_reversal', passed: relevantCandlestick, weight: 0.9, value: relevantCandlestickName, reason: 'candlestick_reversal_with_context' },
      { name: 'fvg', passed: relevantFvg, weight: 0.8, value: direction, reason: 'relevant_fvg' },
      { name: 'failed_continuation', passed: f.stage1.phase === 'reversal_warning', weight: 1.0, value: f.stage1.phase, reason: 'failed_continuation_warning' },
      { name: 'order_block', passed: relevantOb, weight: 0.8, value: direction, reason: 'relevant_order_block' },
      { name: 'turning_point_forming', passed: turningPointForDirection, weight: 1.1, value: turningPoint.evidenceCount, reason: 'possible_turning_point_forming' },
      { name: 'momentum_losing_force', passed: turningPointForDirection && turningPoint.momentumLosing, weight: 0.9, value: direction, reason: 'trend_losing_force' },
      { name: 'first_counter_response', passed: turningPointForDirection && turningPoint.firstResponse, weight: 0.7, value: direction, reason: 'first_counter_reaction' },
      { name: 'adx_losing_force', passed: turningPointForDirection && turningPoint.adxLosing, weight: 0.5, value: round1(f.adxValue), reason: 'trend_strength_fading' },
      { name: 'reversal_pattern_hypothesis', passed: turningPointForDirection && turningPoint.patternHypothesis, weight: turningPoint.patternConfirmed ? 1.0 : 0.6, value: turningPoint.patternName, reason: 'reversal_pattern_forming_with_context' }
    ],
    invalidations: [
      ...(f.adxValue >= 35 && !relevantChoch && !turningPointForDirection ? ['STRONG_TREND_WITHOUT_CHOCH'] : []),
      ...(direction === 'NEUTRAL' ? ['NO_REVERSAL_DIRECTION'] : [])
    ],
    metadata: { turningPoint }
  });
}

function evaluateSqueeze(f) {
  const pressing = f.nearRangeHigh || f.nearRangeLow;
  const patternCompression = f.patterns.some(pattern => /triangle|rectangle|wedge|flag/i.test(String(pattern.name || '')));
  const score = scoreModule({
    key: 'squeeze',
    name: 'Squeeze / Pre Explosion',
    direction: f.nearRangeHigh ? 'LONG' : f.nearRangeLow ? 'SHORT' : 'NEUTRAL',
    action: pressing ? 'PRE_EXPLOSION' : 'WATCHLIST_PRE_BREAKOUT',
    filters: [
      { name: 'atr_compressed', passed: f.atrCompressed, weight: 1.5, value: round1(f.atr), reason: 'atr_compression' },
      { name: 'bollinger_narrow', passed: f.bbCompressed, weight: 1.4, value: f.bbBandwidth == null ? null : round1(f.bbBandwidth), reason: 'bollinger_bandwidth_compression' },
      { name: 'range_contracting', passed: f.rangeContracting, weight: 1.1, value: round1(f.range10), reason: 'range_contracting' },
      { name: 'compression_pattern', passed: patternCompression, weight: 0.8, value: f.patterns.map(p => p.name).join(','), reason: 'triangle_rectangle_or_flag_context' },
      { name: 'dry_volume', passed: f.volumeDry, weight: 1.1, value: round1(f.volumeRelative), reason: 'volume_dry_not_high_volume_required' },
      { name: 'small_candles', passed: f.smallCandle, weight: 0.8, value: round1(f.bodyRatio * 100), reason: 'small_body_compression' },
      { name: 'pressing_level', passed: pressing, weight: 1.0, value: round1(f.rangePosition * 100), reason: 'price_pressing_range_edge' },
      { name: 'low_recent_expansion', passed: f.lowRecentExpansion, weight: 1.0, value: round1(f.fullRange20), reason: 'low_recent_expansion' },
      { name: 'low_adx', passed: f.hasAdx && f.adxValue < 22, weight: 0.8, value: round1(f.adxValue), reason: 'adx_still_compressed' },
      { name: 'no_breakout_yet', passed: !f.breakoutUp && !f.breakoutDown, weight: 0.5, value: true, reason: 'pre_breakout_not_after_move' }
    ],
    invalidations: [
      ...(f.volumeImpulse && f.impulsiveCandle ? ['EXPANSION_ALREADY_STARTED'] : []),
      ...((f.breakoutUp || f.breakoutDown) ? ['BREAKOUT_ALREADY_ACTIVE'] : [])
    ],
    metadata: { highVolumeRequired: false, pressing }
  });

  if (score.score < 7.5) {
    score.action = score.status === 'INVALID' ? 'INVALID' : 'WATCHLIST_PRE_BREAKOUT';
  }
  return score;
}

function evaluateBreakout(f) {
  const direction = f.breakoutUp ? 'LONG' : f.breakoutDown ? 'SHORT' : 'NEUTRAL';
  const macdAccel = direction === 'LONG' ? f.macdAcceleratingUp : direction === 'SHORT' ? f.macdAcceleratingDown : false;
  const candleDirection = direction === 'LONG' ? f.bullishCandle : direction === 'SHORT' ? f.bearishCandle : false;
  const oiExpanding = f.stage4?.oiConfirmation === 'OI_EXPANDING' || Number(f.stage4?.oiChangePct || 0) > 0.8;
  const retest = f.stage1.phase === 'pullback' || f.stage1.phase === 'retest';
  const bodyAcceptedOutsideRange = direction === 'LONG'
    ? Math.min(Number(f.last.open || 0), Number(f.last.close || 0)) > Number(f.range20High || Infinity)
    : direction === 'SHORT'
      ? Math.max(Number(f.last.open || 0), Number(f.last.close || 0)) < Number(f.range20Low || -Infinity)
      : false;
  const lowFakeoutWick = direction === 'LONG'
    ? f.upperWickRatio <= 0.45
    : direction === 'SHORT'
      ? f.lowerWickRatio <= 0.45
      : false;

  return scoreModule({
    key: 'breakout',
    name: 'Confirmed Breakout',
    direction,
    action: direction === 'LONG' ? 'LONG_BREAKOUT' : direction === 'SHORT' ? 'SHORT_BREAKOUT' : 'INVALID',
    filters: [
      { name: 'structure_break', passed: direction !== 'NEUTRAL', weight: 1.2, value: direction, reason: 'close_outside_prior_range' },
      { name: 'body_acceptance_outside_range', passed: bodyAcceptedOutsideRange, weight: 0.9, value: direction === 'LONG' ? f.range20High : f.range20Low, reason: 'body_acceptance_outside_range' },
      { name: 'relative_volume', passed: f.volumeRelative >= 1.5 || f.volumeImpulse, weight: 1.0, value: round1(f.volumeRelative), reason: 'relative_volume_above_average' },
      { name: 'retest_confirmed', passed: retest, weight: 1.2, value: f.stage1.phase, reason: 'retest_or_pullback_after_break' },
      { name: 'adx_expanding', passed: f.adxExpanding, weight: 1.0, value: `${round1(f.adxPrevValue)}>${round1(f.adxValue)}`, reason: 'adx_expansion_started' },
      { name: 'oi_growing', passed: oiExpanding, weight: 0.9, value: f.stage4?.oiConfirmation || null, reason: 'open_interest_expanding' },
      { name: 'momentum_accelerating', passed: macdAccel, weight: 1.0, value: round1(f.macdHist), reason: 'momentum_acceleration' },
      { name: 'impulsive_candle', passed: f.impulsiveCandle && candleDirection, weight: 1.1, value: round1(f.bodyRatio * 100), reason: 'impulsive_breakout_candle' },
      { name: 'bos', passed: f.stage1.bos === true, weight: 0.8, value: !!f.stage1.bos, reason: 'bos_confirms_breakout' },
      { name: 'low_fakeout_wick', passed: lowFakeoutWick, weight: 0.6, value: direction === 'LONG' ? round1(f.upperWickRatio * 100) : round1(f.lowerWickRatio * 100), reason: 'breakout_wick_not_excessive' }
    ],
    invalidations: [
      ...(direction === 'NEUTRAL' ? ['NO_CLOSE_OUTSIDE_RANGE'] : []),
      ...(direction !== 'NEUTRAL' && !retest ? ['NO_RETEST_YET'] : [])
    ],
    metadata: { retestConfirmed: retest }
  });
}

function evaluateRange(f) {
  const noMomentum = Math.abs(Number(f.macdHist || 0)) < Math.max(0.0000001, f.currentPrice * 0.00002) || f.bodyRatio < 0.35;
  const manyRejections = f.upperWickRatio >= 0.38 && f.lowerWickRatio >= 0.25;
  const lackDirection = f.stage1.trend === 'ranging' || f.mtf?.direction === 'NEUTRAL' || f.mtf?.agreement === 'conflicted';

  const module = scoreModule({
    key: 'range',
    name: 'Sideways / Low Edge',
    direction: 'NEUTRAL',
    action: 'SIDEWAYS',
    filters: [
      { name: 'low_adx', passed: f.hasAdx && f.adxValue < 18, weight: 1.6, value: round1(f.adxValue), reason: 'adx_low' },
      { name: 'range_structure', passed: f.stage1.trend === 'ranging' || f.stage1.isRange === true, weight: 1.8, value: f.stage1.trend, reason: 'range_structure' },
      { name: 'no_momentum', passed: noMomentum, weight: 1.3, value: round1(f.macdHist), reason: 'no_directional_momentum' },
      { name: 'inconsistent_volume', passed: f.volumeCv > 0.55 && !f.volumeImpulse, weight: 1.0, value: round1(f.volumeCv), reason: 'inconsistent_volume' },
      { name: 'confused_structure', passed: f.stage1.phase === 'range' || f.stage1.regime === 'range', weight: 1.2, value: f.stage1.phase, reason: 'confused_structure' },
      { name: 'many_rejections', passed: manyRejections, weight: 0.9, value: `${round1(f.upperWickRatio * 100)}/${round1(f.lowerWickRatio * 100)}`, reason: 'two_sided_rejections' },
      { name: 'lack_of_direction', passed: lackDirection, weight: 1.2, value: f.mtf?.agreement || 'unknown', reason: 'lack_of_directional_consensus' },
      { name: 'compressed_without_edge', passed: f.rangeContracting && !f.nearRangeHigh && !f.nearRangeLow, weight: 0.8, value: round1(f.rangePosition * 100), reason: 'compression_without_edge_pressure' }
    ],
    invalidations: [
      ...(f.breakoutUp || f.breakoutDown ? ['BREAKOUT_ACTIVE'] : []),
      ...(f.adxValue >= 25 ? ['TREND_ADX_ACTIVE'] : [])
    ]
  });

  if (module.score >= 7.5) module.action = 'NO_TRADE';
  else if (module.score >= 5.5) module.action = 'LOW_PROBABILITY';
  return module;
}

function adjustForTimeframes(module, mtf = {}) {
  if (!module || !mtf || module.direction === 'NEUTRAL') return module;
  const direction = mtf.direction;
  const opposingPct = Number(mtf.opposingPct || 0);
  let adjustment = 0;
  const notes = [];
  if (direction === module.direction && mtf.agreement === 'aligned') {
    adjustment += 0.5;
    notes.push('MTF_ALIGNED_WITH_REGIME');
  }
  if (direction && direction !== 'NEUTRAL' && direction !== module.direction && opposingPct >= 35) {
    adjustment -= 0.8;
    notes.push('MTF_OPPOSES_REGIME');
  }
  if (adjustment === 0) return module;
  const invalidationLimited = Array.isArray(module.appliedInvalidations) && module.appliedInvalidations.length > 0;
  const invalidationCap = invalidationLimited
    ? Math.min(...module.appliedInvalidations.map(item => Number(item.cap)).filter(Number.isFinite))
    : null;
  const uncappedAdjustedScore = clamp(module.score + adjustment, 0, 10);
  const adjustedScore = invalidationLimited && Number.isFinite(invalidationCap)
    ? Math.min(uncappedAdjustedScore, invalidationCap)
    : uncappedAdjustedScore;
  const adjustedStatus = invalidationLimited
    ? minStatus(statusFromScore(adjustedScore), module.status)
    : statusFromScore(adjustedScore);
  return {
    ...module,
    action: adjustedStatus === 'INVALID' ? 'INVALID' : module.action,
    score: round1(adjustedScore),
    regimeScore: round1(adjustedScore),
    score100: Math.round(adjustedScore * 10),
    timeframeAdjustment: round1(adjustment),
    timeframeNotes: notes,
    status: adjustedStatus
  };
}

function filterPassed(module, name) {
  return Array.isArray(module?.filters) && module.filters.some(filter => filter.name === name && filter.passed === true);
}

function hasInvalidation(module, reason) {
  return Array.isArray(module?.invalidations) && module.invalidations.includes(reason);
}

function scoreWhenDirection(module, direction) {
  return module?.direction === direction ? Number(module.score || 0) : 0;
}

function buildDetailedScoreVector(modules = {}, features = {}) {
  const trend = modules.trend || {};
  const reversal = modules.reversal || {};
  const squeeze = modules.squeeze || {};
  const breakout = modules.breakout || {};
  const range = modules.range || {};
  const earlyMove = features.earlyMove || {};
  const movementLifecycle = features.movementLifecycle || {};
  const turningPoint = reversal.metadata?.turningPoint || {};
  const breakoutHasWeakFakeoutWick = breakout.direction !== 'NEUTRAL' &&
    !filterPassed(breakout, 'low_fakeout_wick');
  const breakoutWithoutRetest = breakout.direction !== 'NEUTRAL' &&
    !filterPassed(breakout, 'retest_confirmed');
  const oppositeReversalWarning = breakout.direction !== 'NEUTRAL' &&
    reversal.direction !== 'NEUTRAL' &&
    reversal.direction !== breakout.direction &&
    reversal.score >= 5.5;
  const fakeoutRisk = clamp(
    (breakoutHasWeakFakeoutWick ? 3 : 0) +
    (breakoutWithoutRetest ? 2 : 0) +
    (oppositeReversalWarning ? 2 : 0) +
    (range.score >= 6.5 ? 2 : 0) +
    (filterPassed(reversal, 'liquidity_sweep') ? 1 : 0),
    0,
    10
  );
  const manipulationScore = clamp(
    (filterPassed(reversal, 'liquidity_sweep') ? reversal.score : 0) +
    (filterPassed(reversal, 'wick_rejection') ? 1 : 0) +
    (breakoutHasWeakFakeoutWick ? 1.5 : 0),
    0,
    10
  );
  const earlyMoveScore = Number(earlyMove.score || 0) / 10;
  const lifecycleScores = movementLifecycle.scores || {};
  const lifecycleIgnitionScore = Number(lifecycleScores.ignitionScore || 0) / 10;
  const lifecycleContinuationScore = Number(lifecycleScores.continuationEntryScore || 0) / 10;
  const lifecycleReversalScore = Number(lifecycleScores.reversalFormationScore || 0) / 10;

  return {
    trendScore: trend.score || 0,
    trendLongScore: scoreWhenDirection(trend, 'LONG'),
    trendShortScore: scoreWhenDirection(trend, 'SHORT'),
    continuationLongScore: scoreWhenDirection(trend, 'LONG'),
    continuationShortScore: scoreWhenDirection(trend, 'SHORT'),
    reversalScore: reversal.score || 0,
    reversalLongScore: scoreWhenDirection(reversal, 'LONG'),
    reversalShortScore: scoreWhenDirection(reversal, 'SHORT'),
    turningPointLongScore: turningPoint.forming === true && reversal.direction === 'LONG' ? reversal.score || 0 : 0,
    turningPointShortScore: turningPoint.forming === true && reversal.direction === 'SHORT' ? reversal.score || 0 : 0,
    squeezeScore: squeeze.score || 0,
    squeezeLongScore: scoreWhenDirection(squeeze, 'LONG'),
    squeezeShortScore: scoreWhenDirection(squeeze, 'SHORT'),
    breakoutScore: breakout.score || 0,
    breakoutLongScore: scoreWhenDirection(breakout, 'LONG'),
    breakdownShortScore: scoreWhenDirection(breakout, 'SHORT'),
    rangeScore: range.score || 0,
    earlyMoveLongScore: earlyMove.direction === 'LONG' ? round1(earlyMoveScore) : 0,
    earlyMoveShortScore: earlyMove.direction === 'SHORT' ? round1(earlyMoveScore) : 0,
    movementIgnitionLongScore: movementLifecycle.direction === 'LONG' ? round1(lifecycleIgnitionScore) : 0,
    movementIgnitionShortScore: movementLifecycle.direction === 'SHORT' ? round1(lifecycleIgnitionScore) : 0,
    movementContinuationLongScore: movementLifecycle.direction === 'LONG' ? round1(lifecycleContinuationScore) : 0,
    movementContinuationShortScore: movementLifecycle.direction === 'SHORT' ? round1(lifecycleContinuationScore) : 0,
    movementReversalLongScore: movementLifecycle.direction === 'LONG' ? round1(lifecycleReversalScore) : 0,
    movementReversalShortScore: movementLifecycle.direction === 'SHORT' ? round1(lifecycleReversalScore) : 0,
    lateEntryRisk: round1(Number(lifecycleScores.lateEntryRisk || 0) / 10),
    manipulationScore: round1(manipulationScore),
    fakeoutRisk: round1(fakeoutRisk)
  };
}

function capExecutionScore(current, cap, blocker, policy, severity = 'soft') {
  policy.blockers.push(blocker);
  policy.scoreCaps.push({ cap, reason: blocker, severity });
  if (severity === 'hard') policy.hardBlockers.push(blocker);
  else policy.softBlockers.push(blocker);
  return Math.min(current, cap);
}

function buildRegimePolicy(modules, resolved, features) {
  const dominant = resolved.dominant || modules.range;
  const policy = {
    blockers: [],
    hardBlockers: [],
    softBlockers: [],
    scoreCaps: []
  };
  let executionScore = Math.round(Number(dominant.score || 0) * 10);
  let requiredTrigger = resolved.nextTrigger || 'Wait for cleaner structure.';
  const executableRegime = ['trend', 'reversal', 'breakout'].includes(dominant.key);

  if (dominant.status !== 'VALID') {
    executionScore = capExecutionScore(executionScore, 64, `${dominant.key.toUpperCase()}_NOT_VALIDATED`, policy, 'soft');
  }

  if (dominant.key === 'squeeze') {
    // 🚀 SQUEEZE BREAKOUT FLEXIVEL: Permite trade executável direto se houver volume e CVD com agressão direcional
    const realCvd = features.realCvd || null;
    const orderFlow = features.orderFlow || {};
    const deltaRatio = Number(orderFlow.deltaRatio || 0);
    const cvdDelta = realCvd ? Number(realCvd.delta || 0) : 0;
    const direction = resolved.dominant.direction || 'NEUTRAL';

    const bullishAggression = direction === 'LONG' && (cvdDelta > 0 || deltaRatio > 0.05 || realCvd?.absorption === 'BULLISH');
    const bearishAggression = direction === 'SHORT' && (cvdDelta < 0 || deltaRatio < -0.05 || realCvd?.absorption === 'BEARISH');
    const hasVolumeSpike = features.volumeExpansion || features.volumeImpulse;

    const allowedSqueezeBreakout = (bullishAggression || bearishAggression) && hasVolumeSpike;

    if (allowedSqueezeBreakout) {
      requiredTrigger = 'Squeeze breakout validado por volume e CVD com agressão direcional.';
      // Não capamos o score e não colocamos a barreira SQUEEZE_IS_WATCHLIST_ONLY!
    } else {
      executionScore = Math.min(executionScore, 20);
      policy.blockers.push('SQUEEZE_IS_WATCHLIST_ONLY');
      policy.hardBlockers.push('SQUEEZE_IS_WATCHLIST_ONLY');
      policy.scoreCaps.push({ cap: 20, reason: 'SQUEEZE_IS_WATCHLIST_ONLY', severity: 'hard' });
      requiredTrigger = 'Confirmed close outside compression edge plus expansion trigger.';
    }
  } else if (dominant.key === 'range') {
    executionScore = 0;
    policy.blockers.push('RANGE_OR_LOW_EDGE_NO_TRADE');
    policy.hardBlockers.push('RANGE_OR_LOW_EDGE_NO_TRADE');
    policy.scoreCaps.push({ cap: 0, reason: 'RANGE_OR_LOW_EDGE_NO_TRADE', severity: 'hard' });
    requiredTrigger = 'Wait for range expansion or sweep/reclaim at a defined boundary.';
  } else if (dominant.key === 'breakout') {
    if (!filterPassed(dominant, 'retest_confirmed')) {
      executionScore = capExecutionScore(executionScore, 68, 'BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED', policy, 'hard');
      requiredTrigger = 'Retest of broken level or second close outside range with momentum holding.';
    }
    if (!filterPassed(dominant, 'relative_volume')) {
      executionScore = capExecutionScore(executionScore, 72, 'BREAKOUT_VOLUME_CONFIRMATION_WEAK', policy, 'soft');
    }
  } else if (dominant.key === 'reversal') {
    const turningPointForming = dominant.metadata?.turningPoint?.forming === true;
    if (!filterPassed(dominant, 'liquidity_sweep')) {
      executionScore = capExecutionScore(executionScore, 62, 'REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION', policy, 'hard');
    }
    if (!filterPassed(dominant, 'choch')) {
      executionScore = capExecutionScore(executionScore, 68, 'REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION', policy, 'hard');
    }
    if (turningPointForming && (!filterPassed(dominant, 'liquidity_sweep') || !filterPassed(dominant, 'choch'))) {
      policy.blockers.push('REVERSAL_FORMING_WAIT_FIRST_REACTION');
      policy.hardBlockers.push('REVERSAL_FORMING_WAIT_FIRST_REACTION');
      requiredTrigger = 'Possivel virada se formando. Aguardar varredura e retomada do nivel, com primeira quebra de estrutura no 1m/5m.';
    } else {
      requiredTrigger = 'Aguardar varredura e retomada do nivel com continuidade da mudanca de estrutura no 1m/5m.';
    }
  } else if (dominant.key === 'trend') {
    if (!filterPassed(dominant, 'healthy_pullback_or_impulse')) {
      executionScore = capExecutionScore(executionScore, 70, 'TREND_PULLBACK_OR_IMPULSE_CONTEXT_REQUIRED', policy, 'soft');
    }
    if (!filterPassed(dominant, 'volume_growing')) {
      executionScore = capExecutionScore(executionScore, 76, 'TREND_VOLUME_CONFIRMATION_WEAK', policy, 'soft');
    }
  }

  if (features.mtf?.agreement === 'conflicted' && dominant.direction !== 'NEUTRAL') {
    executionScore = capExecutionScore(executionScore, 74, 'MTF_CONFLICT_EXECUTION_CAP', policy, 'soft');
  }

  return {
    version: POLICY_VERSION,
    mode: 'execution_guard',
    allowsAutoExecution: false,
    reason: 'REGIME_ENGINE_GATES_EXECUTION_BUT_DOES_NOT_CREATE_TRADES_ALONE',
    regimeAllowsExecution: executableRegime && dominant.status === 'VALID' && policy.hardBlockers.length === 0,
    executionScore: Math.round(clamp(executionScore, 0, 100)),
    requiredTrigger,
    blockers: [...new Set(policy.blockers)],
    hardBlockers: [...new Set(policy.hardBlockers)],
    softBlockers: [...new Set(policy.softBlockers)],
    scoreCaps: policy.scoreCaps,
    suggestedRouter: dominant.key === 'trend'
      ? 'continuation_trigger'
      : dominant.key === 'reversal'
        ? 'reversal_sweep_reclaim_trigger'
        : dominant.key === 'breakout'
          ? 'breakout_retest_trigger'
          : dominant.key === 'squeeze'
            ? 'watchlist_pre_breakout'
            : 'no_trade_range_guard'
  };
}

function resolveDominantRegime(modules, features) {
  const conflicts = [];
  const list = Object.values(modules).sort((a, b) => b.score - a.score);
  const eligible = list.filter(module => module.status !== 'INVALID');
  let dominant = list[0] || modules.range;

  const trend = modules.trend;
  const reversal = modules.reversal;
  const squeeze = modules.squeeze;
  const breakout = modules.breakout;
  const range = modules.range;
  const turningPointForming = reversal.metadata?.turningPoint?.forming === true &&
    reversal.direction !== 'NEUTRAL' &&
    reversal.score >= 5.5;

  if (eligible.length) dominant = eligible[0];
  const squeezeWithEdge =
    squeeze.status !== 'INVALID' &&
    squeeze.score >= 7 &&
    (squeeze.metadata?.pressing === true || filterPassed(squeeze, 'pressing_level')) &&
    (filterPassed(squeeze, 'range_contracting') || filterPassed(squeeze, 'atr_compressed') || filterPassed(squeeze, 'bollinger_narrow'));

  if (breakout.status === 'VALID' && breakout.score >= 7 && breakout.direction !== 'NEUTRAL') dominant = breakout;
  else if (squeezeWithEdge && breakout.status !== 'VALID') dominant = squeeze;
  else if (range.status !== 'INVALID' && range.score >= 7.5 && breakout.status !== 'VALID' && trend.score < 8) dominant = range;
  else if (squeeze.status !== 'INVALID' && squeeze.score >= 7 && breakout.status !== 'VALID' && range.score < 8) dominant = squeeze;

  const reversalHasHardConfirmation = filterPassed(reversal, 'liquidity_sweep') && filterPassed(reversal, 'choch');
  if (reversal.status === 'VALID' && reversalHasHardConfirmation && trend.direction !== reversal.direction) {
    dominant = reversal;
  } else if (
    turningPointForming &&
    trend.direction !== 'NEUTRAL' &&
    trend.direction !== reversal.direction
  ) {
    // Exaustao forte deve manter a hipotese de virada visivel, mas a policy ainda bloqueia entrada sem gatilho.
    dominant = reversal;
  } else if (
    trend.status === 'VALID' &&
    reversal.status !== 'INVALID' &&
    trend.direction !== 'NEUTRAL' &&
    reversal.direction !== 'NEUTRAL' &&
    trend.direction !== reversal.direction &&
    features.adxValue >= 25 &&
    !reversalHasHardConfirmation
  ) {
    dominant = trend;
  }

  if (trend.score >= 6.5 && reversal.score >= 6 && trend.direction !== 'NEUTRAL' && reversal.direction !== 'NEUTRAL' && trend.direction !== reversal.direction) {
    conflicts.push({
      type: 'TREND_WITH_REVERSAL_WARNING',
      severity: 'high',
      message: 'Trend continuation and reversal are both active in opposite directions.'
    });
  }
  if (squeeze.score >= 6.5 && breakout.score >= 6.5 && !hasInvalidation(squeeze, 'BREAKOUT_ALREADY_ACTIVE')) {
    conflicts.push({
      type: 'SQUEEZE_BREAKOUT_TRANSITION',
      severity: 'medium',
      message: 'Compression is transitioning into breakout; require close/retest quality.'
    });
  }
  if (range.score >= 7 && (trend.score >= 6 || breakout.score >= 6)) {
    conflicts.push({
      type: 'RANGE_BLOCKS_DIRECTIONAL_EDGE',
      severity: 'high',
      message: 'Sideways regime is strong enough to suppress directional confidence.'
    });
  }
  if (features.mtf?.agreement === 'conflicted' && dominant.direction !== 'NEUTRAL') {
    conflicts.push({
      type: 'MTF_CONFLICT',
      severity: 'medium',
      message: 'Timeframe stack is not clean for directional execution.'
    });
  }

  let action = dominant.action;
  let nextTrigger = 'Wait for cleaner structure.';
  if (dominant.key === 'trend') {
    action = conflicts.some(c => c.type === 'TREND_WITH_REVERSAL_WARNING')
      ? 'WAIT_PULLBACK_OR_CONFIRM_CONTINUATION'
      : dominant.action;
    nextTrigger = dominant.direction === 'LONG'
      ? 'Healthy pullback holding support/OB with continuation candle and volume expansion.'
      : 'Healthy pullback below resistance/OB with bearish continuation candle and volume expansion.';
  } else if (dominant.key === 'reversal') {
    action = dominant.metadata?.turningPoint?.forming === true && !reversalHasHardConfirmation
      ? 'WATCH_REVERSAL_FORMING'
      : dominant.action;
    nextTrigger = action === 'WATCH_REVERSAL_FORMING'
      ? 'Tendencia perdendo forca. Aguardar varredura/retomada do nivel e primeira mudanca estrutural no 1m/5m.'
      : 'Aguardar varredura e retomada do nivel com confirmacao da mudanca estrutural no 1m/5m.';
  } else if (dominant.key === 'squeeze') {
    action = dominant.score >= 7.5 ? 'PRE_EXPLOSION' : 'WATCHLIST_PRE_BREAKOUT';
    nextTrigger = 'Breakout above/below compression edge with close outside range and relative volume expansion.';
  } else if (dominant.key === 'breakout') {
    action = dominant.metadata?.retestConfirmed ? dominant.action : 'WAIT_RETEST_CONFIRMATION';
    nextTrigger = 'Retest of broken level holding with ADX/OI expansion and momentum acceleration.';
  } else if (dominant.key === 'range') {
    action = dominant.score >= 7.5 ? 'NO_TRADE' : 'LOW_PROBABILITY';
    nextTrigger = 'Wait for range expansion, regime shift, or sweep/reclaim at a defined boundary.';
  }

  const conflictPenalty = conflicts.reduce((sum, conflict) => sum + (conflict.severity === 'high' ? 8 : 4), 0);
  const confidence = clamp(Math.round((dominant.score * 10) - conflictPenalty), 0, 100);

  return {
    dominant,
    action,
    confidence,
    nextTrigger,
    conflicts
  };
}

export function analyzeMarketRegime(input = {}) {
  const features = buildFeatures(input);
  if (features.candles.length < 30) {
    return {
      version: VERSION,
      mode: 'execution_guard',
      available: false,
      dominantRegime: 'UNKNOWN',
      action: 'WAIT_DATA',
      confidence: 0,
      reason: 'INSUFFICIENT_CLOSED_CANDLES',
      modules: {},
      conflicts: [],
      earlyMove: null,
      regimeScore: 0,
      executionScore: 0,
      scoreVector: buildDetailedScoreVector({}, {}),
      executionPolicy: {
        version: POLICY_VERSION,
        mode: 'execution_guard',
        allowsAutoExecution: false,
        regimeAllowsExecution: false,
        executionScore: 0,
        requiredTrigger: 'Wait for enough closed candles.',
        blockers: ['INSUFFICIENT_CLOSED_CANDLES'],
        hardBlockers: ['INSUFFICIENT_CLOSED_CANDLES'],
        softBlockers: [],
        scoreCaps: [{ cap: 0, reason: 'INSUFFICIENT_CLOSED_CANDLES', severity: 'hard' }],
        suggestedRouter: 'wait_data'
      }
    };
  }

  const rawModules = {
    trend: evaluateTrendContinuation(features),
    reversal: evaluateReversal(features),
    squeeze: evaluateSqueeze(features),
    breakout: evaluateBreakout(features),
    range: evaluateRange(features)
  };
  const modules = Object.fromEntries(
    Object.entries(rawModules).map(([key, module]) => [key, adjustForTimeframes(module, features.mtf)])
  );
  const resolved = resolveDominantRegime(modules, features);
  const dominantKey = resolved.dominant.key;
  const executionPolicy = buildRegimePolicy(modules, resolved, features);

  return {
    version: VERSION,
    mode: 'execution_guard',
    available: true,
    dominantRegime: dominantKey.toUpperCase(),
    dominantModule: dominantKey,
    action: resolved.action,
    confidence: resolved.confidence,
    direction: resolved.dominant.direction,
    nextTrigger: resolved.nextTrigger,
    regimeScore: Math.round(Number(resolved.dominant.score || 0) * 10),
    executionScore: executionPolicy.executionScore,
    conflicts: resolved.conflicts,
    earlyMove: features.earlyMove ? {
      direction: features.earlyMove.direction || 'NEUTRAL',
      score: features.earlyMove.score || 0,
      phase: features.earlyMove.phase || null,
      shouldWatch: features.earlyMove.shouldWatch === true,
      scoutBias: features.earlyMove.scoutBias === true,
      reasons: features.earlyMove.reasons || []
    } : null,
    movementLifecycle: features.movementLifecycle ? {
      direction: features.movementLifecycle.direction || 'NEUTRAL',
      phase: features.movementLifecycle.phase || null,
      scores: features.movementLifecycle.scores || {},
      shouldWatch: features.movementLifecycle.shouldWatch === true,
      allowsScout: features.movementLifecycle.allowsScout === true,
      blocksChase: features.movementLifecycle.blocksChase === true,
      nextTrigger: features.movementLifecycle.nextTrigger || null
    } : null,
    modules,
    scoreVector: buildDetailedScoreVector(modules, features),
    timeframeContext: {
      agreement: features.mtf?.agreement || 'unknown',
      direction: features.mtf?.direction || 'NEUTRAL',
      alignmentPct: Number(features.mtf?.alignmentPct || 0),
      opposingPct: Number(features.mtf?.opposingPct || 0),
      dominantTimeframe: features.mtf?.dominantTimeframe || null
    },
    executionPolicy,
    dataPolicy: {
      usesClosedCandles: true,
      highVolumeIsGlobalRequirement: false,
      modulesRunIndependently: true,
      candlestickPatternsAreContextual: true,
      tracksFormingTurningPoints: true
    }
  };
}
