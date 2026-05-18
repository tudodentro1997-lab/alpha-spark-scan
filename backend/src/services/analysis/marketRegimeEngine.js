import * as indicators from './indicators.js';

const VERSION = 'market-regime-engine-v1';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round1 = (value) => Number((Number(value || 0)).toFixed(1));
const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const avg = (values = []) => {
  const clean = values.map(Number).filter(Number.isFinite);
  return clean.length ? clean.reduce((sum, value) => sum + value, 0) / clean.length : 0;
};
const lastFinite = (values = []) => [...values].reverse().find(isFiniteNumber);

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
  const score = clamp(filters.reduce((sum, filter) => sum + (filter.passed ? Number(filter.weight || 0) : 0), 0), 0, 10);
  const status = score >= 7 ? 'VALID' : score >= 4.5 ? 'WATCH' : 'INVALID';
  return {
    key,
    name,
    direction,
    action: status === 'INVALID' ? 'INVALID' : action,
    status,
    score: round1(score),
    score100: Math.round(score * 10),
    filters,
    invalidations,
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
    stage1,
    stage2,
    stage3,
    stage4,
    stage5,
    stage6,
    mtf: input.multiTimeframeComposite || {}
  };
}

function evaluateTrendContinuation(f) {
  const bullish = f.stage1.trend === 'bullish';
  const bearish = f.stage1.trend === 'bearish';
  const direction = bullish ? 'LONG' : bearish ? 'SHORT' : 'NEUTRAL';
  const macdOk = direction === 'LONG' ? f.macdHist > 0 : direction === 'SHORT' ? f.macdHist < 0 : false;
  const emaOk = direction === 'LONG' ? f.emaBullish : direction === 'SHORT' ? f.emaBearish : false;
  const candleOk = direction === 'LONG' ? f.bullishCandle : direction === 'SHORT' ? f.bearishCandle : false;
  const pullbackHealthy = f.stage1.phase === 'pullback' || f.stage1.phase === 'impulse';
  const htfAligned = direction !== 'NEUTRAL' && (f.mtf?.direction === direction || f.mtf?.agreement === 'aligned');

  return scoreModule({
    key: 'trend',
    name: 'Trend Continuation',
    direction,
    action: direction === 'LONG' ? 'LONG_CONTINUATION' : direction === 'SHORT' ? 'SHORT_CONTINUATION' : 'INVALID',
    filters: [
      { name: 'directional_structure', passed: bullish || bearish, weight: 1.5, value: f.stage1.trend, reason: 'directional_structure' },
      { name: 'adx_trend', passed: f.adxValue >= 20, weight: f.adxValue >= 25 ? 1.3 : 0.9, value: round1(f.adxValue), reason: 'adx_above_trend_floor' },
      { name: 'ema_stack', passed: emaOk, weight: 1.2, value: direction, reason: 'ema_stack_aligned' },
      { name: 'macd_favorable', passed: macdOk, weight: 1.0, value: round1(f.macdHist), reason: 'macd_favorable' },
      { name: 'volume_growing', passed: f.volumeExpansion, weight: 0.8, value: round1(f.volumeRelative), reason: 'volume_expansion_supports_continuation' },
      { name: 'bos_confirmed', passed: f.stage1.bos === true, weight: 1.1, value: !!f.stage1.bos, reason: 'bos_confirmed' },
      { name: 'healthy_pullback_or_impulse', passed: pullbackHealthy, weight: 1.0, value: f.stage1.phase, reason: 'healthy_trend_phase' },
      { name: 'clean_structure', passed: (bullish || bearish) && f.stage1.choch !== true, weight: 0.9, value: f.stage1.phase, reason: 'clean_structure_without_choch' },
      { name: 'mtf_alignment', passed: htfAligned, weight: 0.7, value: f.mtf?.agreement || 'unknown', reason: 'timeframes_do_not_fight_trend' },
      { name: 'continuation_candle', passed: candleOk && f.bodyRatio >= 0.45, weight: 0.5, value: round1(f.bodyRatio * 100), reason: 'continuation_candle' }
    ],
    invalidations: [
      ...(f.stage1.trend === 'ranging' ? ['RANGE_STRUCTURE'] : []),
      ...(f.stage1.choch ? ['CHOCH_AGAINST_CONTINUATION'] : []),
      ...(f.hasAdx && f.adxValue < 15 ? ['LOW_ADX'] : [])
    ]
  });
}

function evaluateReversal(f) {
  const rsi = f.stage6?.rsi ?? null;
  const rsiValue = Number(rsi);
  const hasRsi = Number.isFinite(rsiValue);
  const rsiLong = (hasRsi && rsiValue <= 32) || f.lowerWickRatio >= 0.55 || f.hasBullishSweep;
  const rsiShort = (hasRsi && rsiValue >= 68) || f.upperWickRatio >= 0.55 || f.hasBearishSweep;
  const chochDirection = String(f.stage1.chochDirection || '').toLowerCase();
  const direction = f.hasBullishSweep || chochDirection === 'bullish' || (rsiLong && !rsiShort)
    ? 'LONG'
    : f.hasBearishSweep || chochDirection === 'bearish' || (rsiShort && !rsiLong)
      ? 'SHORT'
      : 'NEUTRAL';
  const relevantSweep = direction === 'LONG' ? f.hasBullishSweep : direction === 'SHORT' ? f.hasBearishSweep : false;
  const rejection = direction === 'LONG' ? f.lowerWickRatio >= 0.45 : direction === 'SHORT' ? f.upperWickRatio >= 0.45 : false;
  const relevantFvg = f.fvgs.some(fvg => direction === 'LONG' ? fvg.type === 'bullish' : direction === 'SHORT' ? fvg.type === 'bearish' : false);
  const relevantOb = f.orderBlocks.some(ob => direction === 'LONG' ? ob.type === 'bullish' : direction === 'SHORT' ? ob.type === 'bearish' : false);
  const exhaustion = Number(f.stage6?.exhaustionLevel || f.stage6?.exhaustionScore || 0) >= 45 || f.stage6?.isWeakening === true;
  const divergence = f.stage6?.divergenceType && f.stage6.divergenceType !== 'none';

  return scoreModule({
    key: 'reversal',
    name: 'Reversal',
    direction,
    action: direction === 'LONG' ? 'LONG_REVERSAL' : direction === 'SHORT' ? 'SHORT_REVERSAL' : 'INVALID',
    filters: [
      { name: 'rsi_extreme', passed: hasRsi && (rsiValue <= 32 || rsiValue >= 68), weight: 1.2, value: rsi, reason: 'rsi_extreme' },
      { name: 'divergence', passed: !!divergence, weight: 1.2, value: f.stage6?.divergenceType || 'none', reason: 'momentum_divergence' },
      { name: 'liquidity_sweep', passed: relevantSweep, weight: 1.7, value: direction, reason: 'liquidity_sweep_in_reversal_direction' },
      { name: 'choch', passed: f.stage1.choch === true, weight: 1.3, value: f.stage1.chochDirection || true, reason: 'choch_detected' },
      { name: 'volume_exhaustion', passed: exhaustion, weight: 1.0, value: f.stage6?.exhaustionLevel || f.stage6?.exhaustionScore || 0, reason: 'volume_or_momentum_exhaustion' },
      { name: 'wick_rejection', passed: rejection, weight: 1.0, value: round1((direction === 'LONG' ? f.lowerWickRatio : f.upperWickRatio) * 100), reason: 'rejection_wick' },
      { name: 'fvg', passed: relevantFvg, weight: 0.8, value: direction, reason: 'relevant_fvg' },
      { name: 'failed_continuation', passed: f.stage1.phase === 'reversal_warning', weight: 1.0, value: f.stage1.phase, reason: 'failed_continuation_warning' },
      { name: 'order_block', passed: relevantOb, weight: 0.8, value: direction, reason: 'relevant_order_block' }
    ],
    invalidations: [
      ...(f.adxValue >= 35 && f.stage1.choch !== true ? ['STRONG_TREND_WITHOUT_CHOCH'] : []),
      ...(direction === 'NEUTRAL' ? ['NO_REVERSAL_DIRECTION'] : [])
    ]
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

  return scoreModule({
    key: 'breakout',
    name: 'Confirmed Breakout',
    direction,
    action: direction === 'LONG' ? 'LONG_BREAKOUT' : direction === 'SHORT' ? 'SHORT_BREAKOUT' : 'INVALID',
    filters: [
      { name: 'structure_break', passed: direction !== 'NEUTRAL', weight: 1.7, value: direction, reason: 'close_outside_prior_range' },
      { name: 'close_outside_range', passed: direction !== 'NEUTRAL', weight: 1.2, value: direction === 'LONG' ? f.range20High : f.range20Low, reason: 'confirmed_close_outside_range' },
      { name: 'relative_volume', passed: f.volumeRelative >= 1.5 || f.volumeImpulse, weight: 1.0, value: round1(f.volumeRelative), reason: 'relative_volume_above_average' },
      { name: 'retest_confirmed', passed: retest, weight: 1.1, value: f.stage1.phase, reason: 'retest_or_pullback_after_break' },
      { name: 'adx_expanding', passed: f.adxExpanding, weight: 1.0, value: `${round1(f.adxPrevValue)}>${round1(f.adxValue)}`, reason: 'adx_expansion_started' },
      { name: 'oi_growing', passed: oiExpanding, weight: 0.9, value: f.stage4?.oiConfirmation || null, reason: 'open_interest_expanding' },
      { name: 'momentum_accelerating', passed: macdAccel, weight: 1.0, value: round1(f.macdHist), reason: 'momentum_acceleration' },
      { name: 'impulsive_candle', passed: f.impulsiveCandle && candleDirection, weight: 1.1, value: round1(f.bodyRatio * 100), reason: 'impulsive_breakout_candle' },
      { name: 'bos', passed: f.stage1.bos === true, weight: 1.0, value: !!f.stage1.bos, reason: 'bos_confirms_breakout' }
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
  const adjustedScore = clamp(module.score + adjustment, 0, 10);
  return {
    ...module,
    score: round1(adjustedScore),
    score100: Math.round(adjustedScore * 10),
    timeframeAdjustment: round1(adjustment),
    timeframeNotes: notes,
    status: adjustedScore >= 7 ? 'VALID' : adjustedScore >= 4.5 ? 'WATCH' : 'INVALID'
  };
}

function resolveDominantRegime(modules, features) {
  const conflicts = [];
  const list = Object.values(modules).sort((a, b) => b.score - a.score);
  let dominant = list[0] || modules.range;

  const trend = modules.trend;
  const reversal = modules.reversal;
  const squeeze = modules.squeeze;
  const breakout = modules.breakout;
  const range = modules.range;

  if (breakout.score >= 7 && breakout.direction !== 'NEUTRAL') dominant = breakout;
  else if (range.score >= 7.5 && breakout.score < 7 && trend.score < 8) dominant = range;
  else if (squeeze.score >= 7 && breakout.score < 6.5 && range.score < 8) dominant = squeeze;

  if (trend.score >= 6.5 && reversal.score >= 6 && trend.direction !== 'NEUTRAL' && reversal.direction !== 'NEUTRAL' && trend.direction !== reversal.direction) {
    conflicts.push({
      type: 'TREND_WITH_REVERSAL_WARNING',
      severity: 'high',
      message: 'Trend continuation and reversal are both active in opposite directions.'
    });
  }
  if (squeeze.score >= 6.5 && breakout.score >= 6.5) {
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
    action = dominant.action;
    nextTrigger = 'Require 1m sweep/reclaim, CHOCH follow-through, and clean timing before execution.';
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
      mode: 'shadow',
      available: false,
      dominantRegime: 'UNKNOWN',
      action: 'WAIT_DATA',
      confidence: 0,
      reason: 'INSUFFICIENT_CLOSED_CANDLES',
      modules: {},
      conflicts: [],
      scoreVector: {
        trendScore: 0,
        reversalScore: 0,
        squeezeScore: 0,
        breakoutScore: 0,
        rangeScore: 0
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
  const executionPolicy = {
    mode: 'shadow',
    allowsAutoExecution: false,
    reason: 'REGIME_ENGINE_SHADOW_ONLY_DOES_NOT_OVERRIDE_NEXUS',
    suggestedRouter: dominantKey === 'trend'
      ? 'continuation_trigger'
      : dominantKey === 'reversal'
        ? 'reversal_sweep_reclaim_trigger'
        : dominantKey === 'breakout'
          ? 'breakout_retest_trigger'
          : dominantKey === 'squeeze'
            ? 'watchlist_pre_breakout'
            : 'no_trade_range_guard'
  };

  return {
    version: VERSION,
    mode: 'shadow',
    available: true,
    dominantRegime: dominantKey.toUpperCase(),
    dominantModule: dominantKey,
    action: resolved.action,
    confidence: resolved.confidence,
    direction: resolved.dominant.direction,
    nextTrigger: resolved.nextTrigger,
    conflicts: resolved.conflicts,
    modules,
    scoreVector: {
      trendScore: modules.trend.score,
      reversalScore: modules.reversal.score,
      squeezeScore: modules.squeeze.score,
      breakoutScore: modules.breakout.score,
      rangeScore: modules.range.score
    },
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
      modulesRunIndependently: true
    }
  };
}
