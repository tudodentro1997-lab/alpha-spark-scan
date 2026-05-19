const VERSION = 'candlestick-engine-v1';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round1 = (value) => Number(Number(value || 0).toFixed(1));

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function normalizeCandles(candles = []) {
  return Array.isArray(candles)
    ? candles.map(candle => ({
        open: Number(candle.open),
        high: Number(candle.high),
        low: Number(candle.low),
        close: Number(candle.close),
        volume: Number(candle.volume || 0),
        time: candle.time ?? candle.openTime ?? candle.timestamp ?? null
      })).filter(candle => [candle.open, candle.high, candle.low, candle.close, candle.volume].every(Number.isFinite))
    : [];
}

function average(values = []) {
  const clean = values.map(Number).filter(Number.isFinite);
  return clean.length ? clean.reduce((sum, value) => sum + value, 0) / clean.length : 0;
}

function bodyTop(candle) {
  return Math.max(candle.open, candle.close);
}

function bodyBottom(candle) {
  return Math.min(candle.open, candle.close);
}

function candleStats(candle) {
  const range = Math.max(candle.high - candle.low, 0);
  const body = Math.abs(candle.close - candle.open);
  const upperWick = candle.high - bodyTop(candle);
  const lowerWick = bodyBottom(candle) - candle.low;
  return {
    range,
    body,
    upperWick,
    lowerWick,
    bodyRatio: range > 0 ? body / range : 0,
    upperWickRatio: range > 0 ? upperWick / range : 0,
    lowerWickRatio: range > 0 ? lowerWick / range : 0,
    isBullish: candle.close > candle.open,
    isBearish: candle.close < candle.open,
    isDoji: range > 0 && body / range <= 0.08
  };
}

function trendBefore(candles, endIndex, lookback = 7) {
  const start = Math.max(0, endIndex - lookback);
  const sample = candles.slice(start, endIndex);
  if (sample.length < 4) return 'neutral';

  const first = sample[0].close;
  const last = sample[sample.length - 1].close;
  const change = first > 0 ? (last - first) / first : 0;
  let up = 0;
  let down = 0;
  for (let i = 1; i < sample.length; i += 1) {
    if (sample[i].close > sample[i - 1].close) up += 1;
    if (sample[i].close < sample[i - 1].close) down += 1;
  }

  if (change <= -0.012 || down >= Math.ceil((sample.length - 1) * 0.6)) return 'down';
  if (change >= 0.012 || up >= Math.ceil((sample.length - 1) * 0.6)) return 'up';
  return 'neutral';
}

function rangePosition(candles, index, lookback = 24) {
  const start = Math.max(0, index - lookback + 1);
  const sample = candles.slice(start, index + 1);
  if (sample.length < 5) return 0.5;
  const high = Math.max(...sample.map(candle => candle.high));
  const low = Math.min(...sample.map(candle => candle.low));
  const range = high - low;
  if (range <= 0) return 0.5;
  return clamp((candles[index].close - low) / range, 0, 1);
}

function isNearLow(candles, index) {
  return rangePosition(candles, index) <= 0.28;
}

function isNearHigh(candles, index) {
  return rangePosition(candles, index) >= 0.72;
}

function hasTrueGapUp(prev, current) {
  return current.low > prev.high;
}

function hasTrueGapDown(prev, current) {
  return current.high < prev.low;
}

function hasBodyGapUp(prev, current) {
  return bodyBottom(current) > bodyTop(prev);
}

function hasBodyGapDown(prev, current) {
  return bodyTop(current) < bodyBottom(prev);
}

function confirmationCandle(candles, patternIndex, direction) {
  const next = candles[patternIndex + 1];
  const pattern = candles[patternIndex];
  if (!next || !pattern) return false;
  return direction === 'LONG'
    ? next.close > pattern.high && next.close > next.open
    : next.close < pattern.low && next.close < next.open;
}

function buildPattern({
  name,
  type = 'reversal',
  direction,
  confidence,
  confirmed,
  requiresConfirmation = false,
  index,
  candles,
  trigger,
  invalidation,
  reasons = [],
  details = {}
}) {
  const candle = candles[index] || candles[candles.length - 1] || {};
  return {
    version: VERSION,
    family: 'candlestick',
    name,
    type,
    direction,
    confidence: round1(clamp(confidence, 0, 10)),
    confirmed: confirmed === true,
    requiresConfirmation: requiresConfirmation === true,
    trigger,
    invalidation,
    description: describePattern(name, direction, confirmed, requiresConfirmation, reasons),
    reasons,
    details: {
      ...details,
      index,
      time: candle.time ?? null,
      candle: {
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close
      }
    }
  };
}

function describePattern(name, direction, confirmed, requiresConfirmation, reasons) {
  const side = direction === 'LONG' ? 'alta' : direction === 'SHORT' ? 'baixa' : 'indecisao';
  const state = confirmed
    ? 'confirmado por fechamento'
    : requiresConfirmation
      ? 'ainda exige candle de confirmacao'
      : 'detectado no candle fechado';
  const reasonText = reasons.length ? ` Evidencias: ${reasons.join(', ')}.` : '';
  return `${name}: padrao de ${side} ${state}. Nao deve ser usado isoladamente; precisa bater com zona, estrutura e fluxo.${reasonText}`;
}

function confidenceBonus({ candles, index, expectedTrend, direction, base = 0 }) {
  let bonus = base;
  const trend = trendBefore(candles, index);
  if (trend === expectedTrend) bonus += 0.7;
  if (direction === 'LONG' && isNearLow(candles, index)) bonus += 0.5;
  if (direction === 'SHORT' && isNearHigh(candles, index)) bonus += 0.5;

  const current = candles[index];
  const avgVolume = average(candles.slice(Math.max(0, index - 20), index).map(candle => candle.volume));
  if (avgVolume > 0 && current.volume > avgVolume * 1.2) bonus += 0.3;
  return bonus;
}

function detectEngulfing(candles, context) {
  if (candles.length < 2) return [];
  const i = candles.length - 1;
  const prev = candles[i - 1];
  const curr = candles[i];
  const prevStats = candleStats(prev);
  const currStats = candleStats(curr);
  const avgBody = average(candles.slice(Math.max(0, i - 20), i).map(candle => candleStats(candle).body));
  const results = [];

  const bullishEngulfing =
    prevStats.isBearish &&
    currStats.isBullish &&
    currStats.body >= Math.max(prevStats.body * 1.05, avgBody * 0.8) &&
    bodyBottom(curr) <= bodyBottom(prev) &&
    bodyTop(curr) >= bodyTop(prev) &&
    (trendBefore(candles, i - 1) === 'down' || isNearLow(candles, i));

  if (bullishEngulfing) {
    results.push(buildPattern({
      name: 'Bullish Engulfing (Engolfo de Alta)',
      direction: 'LONG',
      confidence: 6.6 + confidenceBonus({ candles, index: i, expectedTrend: 'down', direction: 'LONG' }),
      confirmed: true,
      index: i,
      candles,
      trigger: curr.high,
      invalidation: Math.min(curr.low, prev.low),
      reasons: ['bearish_body_engulfed', 'downtrend_or_discount_context'],
      details: { previousBody: round1(prevStats.body), currentBody: round1(currStats.body), timeframe: context.timeframe }
    }));
  }

  const bearishEngulfing =
    prevStats.isBullish &&
    currStats.isBearish &&
    currStats.body >= Math.max(prevStats.body * 1.05, avgBody * 0.8) &&
    bodyTop(curr) >= bodyTop(prev) &&
    bodyBottom(curr) <= bodyBottom(prev) &&
    (trendBefore(candles, i - 1) === 'up' || isNearHigh(candles, i));

  if (bearishEngulfing) {
    results.push(buildPattern({
      name: 'Bearish Engulfing (Engolfo de Baixa)',
      direction: 'SHORT',
      confidence: 6.6 + confidenceBonus({ candles, index: i, expectedTrend: 'up', direction: 'SHORT' }),
      confirmed: true,
      index: i,
      candles,
      trigger: curr.low,
      invalidation: Math.max(curr.high, prev.high),
      reasons: ['bullish_body_engulfed', 'uptrend_or_premium_context'],
      details: { previousBody: round1(prevStats.body), currentBody: round1(currStats.body), timeframe: context.timeframe }
    }));
  }

  return results;
}

function detectMorningEveningStar(candles, context) {
  if (candles.length < 3) return [];
  const i = candles.length - 1;
  const c1 = candles[i - 2];
  const c2 = candles[i - 1];
  const c3 = candles[i];
  const s1 = candleStats(c1);
  const s2 = candleStats(c2);
  const s3 = candleStats(c3);
  const avgBody = average(candles.slice(Math.max(0, i - 24), i - 2).map(candle => candleStats(candle).body));
  const midpointC1 = (c1.open + c1.close) / 2;
  const results = [];

  const morningStar =
    s1.isBearish &&
    s1.body >= avgBody * 0.85 &&
    s1.bodyRatio >= 0.45 &&
    s2.body <= s1.body * 0.45 &&
    s3.isBullish &&
    s3.bodyRatio >= 0.42 &&
    c3.close > midpointC1 &&
    (trendBefore(candles, i - 2) === 'down' || isNearLow(candles, i - 1));

  if (morningStar) {
    results.push(buildPattern({
      name: 'Morning Star (Estrela da Manha)',
      direction: 'LONG',
      confidence: 7.4 + confidenceBonus({ candles, index: i, expectedTrend: 'down', direction: 'LONG' }),
      confirmed: true,
      index: i,
      candles,
      trigger: c3.high,
      invalidation: Math.min(c1.low, c2.low, c3.low),
      reasons: ['large_bearish_candle', 'small_indecision_body', 'bullish_close_above_midpoint'],
      details: { midpoint: midpointC1, middleBodyRatio: round1(s2.bodyRatio * 100), timeframe: context.timeframe }
    }));
  }

  const eveningStar =
    s1.isBullish &&
    s1.body >= avgBody * 0.85 &&
    s1.bodyRatio >= 0.45 &&
    s2.body <= s1.body * 0.45 &&
    s3.isBearish &&
    s3.bodyRatio >= 0.42 &&
    c3.close < midpointC1 &&
    (trendBefore(candles, i - 2) === 'up' || isNearHigh(candles, i - 1));

  if (eveningStar) {
    results.push(buildPattern({
      name: 'Evening Star (Estrela da Tarde)',
      direction: 'SHORT',
      confidence: 7.4 + confidenceBonus({ candles, index: i, expectedTrend: 'up', direction: 'SHORT' }),
      confirmed: true,
      index: i,
      candles,
      trigger: c3.low,
      invalidation: Math.max(c1.high, c2.high, c3.high),
      reasons: ['large_bullish_candle', 'small_indecision_body', 'bearish_close_below_midpoint'],
      details: { midpoint: midpointC1, middleBodyRatio: round1(s2.bodyRatio * 100), timeframe: context.timeframe }
    }));
  }

  return results;
}

function detectHarami(candles, context) {
  const results = [];
  for (const secondIndex of [candles.length - 1, candles.length - 2]) {
    if (secondIndex < 1 || secondIndex >= candles.length) continue;
    const first = candles[secondIndex - 1];
    const second = candles[secondIndex];
    const confirmation = candles[secondIndex + 1];
    const s1 = candleStats(first);
    const s2 = candleStats(second);
    const secondInsideFirstBody = bodyTop(second) <= bodyTop(first) && bodyBottom(second) >= bodyBottom(first);
    const avgBody = average(candles.slice(Math.max(0, secondIndex - 20), secondIndex).map(candle => candleStats(candle).body));

    const bullishHarami =
      s1.isBearish &&
      s1.body >= avgBody * 0.9 &&
      s2.isBullish &&
      s2.body <= s1.body * 0.5 &&
      secondInsideFirstBody &&
      (trendBefore(candles, secondIndex - 1) === 'down' || isNearLow(candles, secondIndex));

    if (bullishHarami) {
      const confirmed = !!confirmation && confirmation.close > Math.max(second.high, (first.open + first.close) / 2) && confirmation.close > confirmation.open;
      results.push(buildPattern({
        name: 'Bullish Harami (Harami de Alta)',
        direction: 'LONG',
        confidence: 5.7 + confidenceBonus({ candles, index: secondIndex, expectedTrend: 'down', direction: 'LONG', base: confirmed ? 0.8 : 0 }),
        confirmed,
        requiresConfirmation: !confirmed,
        index: secondIndex,
        candles,
        trigger: second.high,
        invalidation: Math.min(first.low, second.low),
        reasons: ['small_bullish_body_inside_large_bearish_body', confirmed ? 'next_candle_confirmed' : 'confirmation_pending'],
        details: { previousBody: round1(s1.body), haramiBody: round1(s2.body), timeframe: context.timeframe }
      }));
    }

    const bearishHaramiCross =
      s1.isBullish &&
      s1.body >= avgBody * 0.9 &&
      s2.isDoji &&
      secondInsideFirstBody &&
      (trendBefore(candles, secondIndex - 1) === 'up' || isNearHigh(candles, secondIndex));

    if (bearishHaramiCross) {
      const confirmed = !!confirmation && confirmation.close < Math.min(second.low, (first.open + first.close) / 2) && confirmation.close < confirmation.open;
      results.push(buildPattern({
        name: 'Bearish Harami Cross (Harami de Baixa em Cruz)',
        direction: 'SHORT',
        confidence: 5.9 + confidenceBonus({ candles, index: secondIndex, expectedTrend: 'up', direction: 'SHORT', base: confirmed ? 0.8 : 0 }),
        confirmed,
        requiresConfirmation: !confirmed,
        index: secondIndex,
        candles,
        trigger: second.low,
        invalidation: Math.max(first.high, second.high),
        reasons: ['doji_inside_large_bullish_body', confirmed ? 'next_candle_confirmed' : 'confirmation_pending'],
        details: { previousBody: round1(s1.body), dojiBodyRatio: round1(s2.bodyRatio * 100), timeframe: context.timeframe }
      }));
    }
  }

  return results;
}

function detectSingleCandleReversals(candles, context) {
  const results = [];
  for (const index of [candles.length - 1, candles.length - 2]) {
    if (index < 4 || index >= candles.length) continue;
    const candle = candles[index];
    const stats = candleStats(candle);
    const body = Math.max(stats.body, stats.range * 0.03);
    const trend = trendBefore(candles, index);
    const nextConfirmedLong = confirmationCandle(candles, index, 'LONG');
    const nextConfirmedShort = confirmationCandle(candles, index, 'SHORT');
    const nearLow = isNearLow(candles, index);
    const nearHigh = isNearHigh(candles, index);

    const hammer =
      stats.bodyRatio <= 0.35 &&
      stats.lowerWick >= body * 2 &&
      stats.upperWick <= body * 1.25 &&
      (trend === 'down' || nearLow);

    if (hammer) {
      results.push(buildPattern({
        name: 'Hammer (Martelo)',
        direction: 'LONG',
        confidence: 5.8 + confidenceBonus({ candles, index, expectedTrend: 'down', direction: 'LONG', base: nextConfirmedLong ? 0.9 : 0 }),
        confirmed: nextConfirmedLong,
        requiresConfirmation: !nextConfirmedLong,
        index,
        candles,
        trigger: candle.high,
        invalidation: candle.low,
        reasons: ['long_lower_shadow', trend === 'down' ? 'after_downtrend' : 'near_range_low', nextConfirmedLong ? 'next_candle_confirmed' : 'confirmation_pending'],
        details: { lowerWickRatio: round1(stats.lowerWickRatio * 100), timeframe: context.timeframe }
      }));
    }

    const invertedHammer =
      stats.bodyRatio <= 0.35 &&
      stats.upperWick >= body * 2 &&
      stats.lowerWick <= body * 1.25 &&
      (trend === 'down' || nearLow);

    if (invertedHammer) {
      results.push(buildPattern({
        name: 'Inverted Hammer (Martelo Invertido)',
        direction: 'LONG',
        confidence: 5.4 + confidenceBonus({ candles, index, expectedTrend: 'down', direction: 'LONG', base: nextConfirmedLong ? 0.9 : 0 }),
        confirmed: nextConfirmedLong,
        requiresConfirmation: !nextConfirmedLong,
        index,
        candles,
        trigger: candle.high,
        invalidation: candle.low,
        reasons: ['long_upper_shadow_after_drop', nextConfirmedLong ? 'next_candle_confirmed' : 'confirmation_pending'],
        details: { upperWickRatio: round1(stats.upperWickRatio * 100), timeframe: context.timeframe }
      }));
    }

    const shootingStar =
      stats.bodyRatio <= 0.35 &&
      stats.upperWick >= body * 2 &&
      stats.lowerWick <= body * 1.25 &&
      (trend === 'up' || nearHigh);

    if (shootingStar) {
      results.push(buildPattern({
        name: 'Shooting Star (Estrela Cadente)',
        direction: 'SHORT',
        confidence: 5.8 + confidenceBonus({ candles, index, expectedTrend: 'up', direction: 'SHORT', base: nextConfirmedShort ? 0.9 : 0 }),
        confirmed: nextConfirmedShort,
        requiresConfirmation: !nextConfirmedShort,
        index,
        candles,
        trigger: candle.low,
        invalidation: candle.high,
        reasons: ['long_upper_shadow', trend === 'up' ? 'after_uptrend' : 'near_range_high', nextConfirmedShort ? 'next_candle_confirmed' : 'confirmation_pending'],
        details: { upperWickRatio: round1(stats.upperWickRatio * 100), timeframe: context.timeframe }
      }));
    }
  }

  return results;
}

function detectAbandonedBaby(candles, context) {
  if (candles.length < 3) return [];
  const i = candles.length - 1;
  const c1 = candles[i - 2];
  const c2 = candles[i - 1];
  const c3 = candles[i];
  const s1 = candleStats(c1);
  const s2 = candleStats(c2);
  const s3 = candleStats(c3);
  const results = [];

  const bullish =
    s1.isBearish &&
    s2.isDoji &&
    s3.isBullish &&
    hasTrueGapDown(c1, c2) &&
    hasTrueGapUp(c2, c3) &&
    (trendBefore(candles, i - 2) === 'down' || isNearLow(candles, i - 1));

  if (bullish) {
    results.push(buildPattern({
      name: 'Abandoned Baby Bullish (Bebe Abandonado)',
      direction: 'LONG',
      confidence: 8.2 + confidenceBonus({ candles, index: i, expectedTrend: 'down', direction: 'LONG' }),
      confirmed: true,
      index: i,
      candles,
      trigger: c3.high,
      invalidation: c2.low,
      reasons: ['true_gap_down', 'isolated_doji', 'true_gap_up'],
      details: { gapSensitive: true, cryptoNote: 'true_gaps_are_rare_in_24_7_crypto', timeframe: context.timeframe }
    }));
  }

  const bearish =
    s1.isBullish &&
    s2.isDoji &&
    s3.isBearish &&
    hasTrueGapUp(c1, c2) &&
    hasTrueGapDown(c2, c3) &&
    (trendBefore(candles, i - 2) === 'up' || isNearHigh(candles, i - 1));

  if (bearish) {
    results.push(buildPattern({
      name: 'Abandoned Baby Bearish (Bebe Abandonado)',
      direction: 'SHORT',
      confidence: 8.2 + confidenceBonus({ candles, index: i, expectedTrend: 'up', direction: 'SHORT' }),
      confirmed: true,
      index: i,
      candles,
      trigger: c3.low,
      invalidation: c2.high,
      reasons: ['true_gap_up', 'isolated_doji', 'true_gap_down'],
      details: { gapSensitive: true, cryptoNote: 'true_gaps_are_rare_in_24_7_crypto', timeframe: context.timeframe }
    }));
  }

  return results;
}

function detectThreeMethods(candles, context) {
  if (candles.length < 5) return [];
  const i = candles.length - 1;
  const c1 = candles[i - 4];
  const middle = candles.slice(i - 3, i);
  const c5 = candles[i];
  const s1 = candleStats(c1);
  const s5 = candleStats(c5);
  const avgBody = average(candles.slice(Math.max(0, i - 24), i - 4).map(candle => candleStats(candle).body));
  const middleSmallInside = middle.every(candle => {
    const stats = candleStats(candle);
    return stats.body <= s1.body * 0.55 && candle.high <= c1.high && candle.low >= c1.low;
  });
  const results = [];

  const fallingThree =
    s1.isBearish &&
    s1.body >= avgBody * 0.9 &&
    s5.isBearish &&
    s5.body >= avgBody * 0.9 &&
    middleSmallInside &&
    middle.filter(candle => candle.close > candle.open).length >= 2 &&
    c5.close < c1.close;

  if (fallingThree) {
    results.push(buildPattern({
      name: 'Falling Three Methods',
      type: 'continuation',
      direction: 'SHORT',
      confidence: 7.2 + confidenceBonus({ candles, index: i, expectedTrend: 'down', direction: 'SHORT' }),
      confirmed: true,
      index: i,
      candles,
      trigger: c5.low,
      invalidation: c1.high,
      reasons: ['bearish_impulse', 'three_small_countertrend_candles_inside_range', 'bearish_close_continuation'],
      details: { methodCandles: 5, timeframe: context.timeframe }
    }));
  }

  const risingThree =
    s1.isBullish &&
    s1.body >= avgBody * 0.9 &&
    s5.isBullish &&
    s5.body >= avgBody * 0.9 &&
    middleSmallInside &&
    middle.filter(candle => candle.close < candle.open).length >= 2 &&
    c5.close > c1.close;

  if (risingThree) {
    results.push(buildPattern({
      name: 'Rising Three Methods',
      type: 'continuation',
      direction: 'LONG',
      confidence: 7.2 + confidenceBonus({ candles, index: i, expectedTrend: 'up', direction: 'LONG' }),
      confirmed: true,
      index: i,
      candles,
      trigger: c5.high,
      invalidation: c1.low,
      reasons: ['bullish_impulse', 'three_small_countertrend_candles_inside_range', 'bullish_close_continuation'],
      details: { methodCandles: 5, timeframe: context.timeframe }
    }));
  }

  return results;
}

function detectHookReversal(candles, context) {
  if (candles.length < 2) return [];
  const i = candles.length - 1;
  const prev = candles[i - 1];
  const curr = candles[i];
  const prevStats = candleStats(prev);
  const currStats = candleStats(curr);
  const results = [];

  const bullishHook =
    prevStats.isBearish &&
    currStats.isBullish &&
    curr.low > prev.low &&
    (curr.high > prev.high || curr.close > prev.open) &&
    (trendBefore(candles, i - 1) === 'down' || isNearLow(candles, i));

  if (bullishHook) {
    results.push(buildPattern({
      name: 'Hook Reversal Bullish (Reversao de Gancho)',
      direction: 'LONG',
      confidence: 6.1 + confidenceBonus({ candles, index: i, expectedTrend: 'down', direction: 'LONG' }),
      confirmed: true,
      index: i,
      candles,
      trigger: curr.high,
      invalidation: Math.min(prev.low, curr.low),
      reasons: ['higher_low_after_bearish_candle', 'bullish_reclaim'],
      details: { previousLow: prev.low, currentLow: curr.low, timeframe: context.timeframe }
    }));
  }

  const bearishHook =
    prevStats.isBullish &&
    currStats.isBearish &&
    curr.high < prev.high &&
    (curr.low < prev.low || curr.close < prev.open) &&
    (trendBefore(candles, i - 1) === 'up' || isNearHigh(candles, i));

  if (bearishHook) {
    results.push(buildPattern({
      name: 'Hook Reversal Bearish (Reversao de Gancho)',
      direction: 'SHORT',
      confidence: 6.1 + confidenceBonus({ candles, index: i, expectedTrend: 'up', direction: 'SHORT' }),
      confirmed: true,
      index: i,
      candles,
      trigger: curr.low,
      invalidation: Math.max(prev.high, curr.high),
      reasons: ['lower_high_after_bullish_candle', 'bearish_reclaim'],
      details: { previousHigh: prev.high, currentHigh: curr.high, timeframe: context.timeframe }
    }));
  }

  return results;
}

function detectKickerReversal(candles, context) {
  if (candles.length < 2) return [];
  const i = candles.length - 1;
  const prev = candles[i - 1];
  const curr = candles[i];
  const prevStats = candleStats(prev);
  const currStats = candleStats(curr);
  const avgBody = average(candles.slice(Math.max(0, i - 20), i).map(candle => candleStats(candle).body));
  const results = [];

  const bullishDisplacement = hasTrueGapUp(prev, curr) || hasBodyGapUp(prev, curr);
  const bearishDisplacement = hasTrueGapDown(prev, curr) || hasBodyGapDown(prev, curr);

  const bullish =
    prevStats.isBearish &&
    currStats.isBullish &&
    prevStats.body >= avgBody * 0.85 &&
    currStats.body >= avgBody * 1.1 &&
    curr.close > prev.open &&
    bullishDisplacement &&
    (trendBefore(candles, i - 1) === 'down' || isNearLow(candles, i));

  if (bullish) {
    results.push(buildPattern({
      name: 'Kicker Reversal Bullish (Reversao de Chute)',
      direction: 'LONG',
      confidence: (hasTrueGapUp(prev, curr) ? 7.9 : 6.7) + confidenceBonus({ candles, index: i, expectedTrend: 'down', direction: 'LONG' }),
      confirmed: true,
      index: i,
      candles,
      trigger: curr.high,
      invalidation: curr.low,
      reasons: [hasTrueGapUp(prev, curr) ? 'true_gap_up' : 'body_displacement_up', 'large_bullish_reversal_candle'],
      details: { gapSensitive: true, timeframe: context.timeframe }
    }));
  }

  const bearish =
    prevStats.isBullish &&
    currStats.isBearish &&
    prevStats.body >= avgBody * 0.85 &&
    currStats.body >= avgBody * 1.1 &&
    curr.close < prev.open &&
    bearishDisplacement &&
    (trendBefore(candles, i - 1) === 'up' || isNearHigh(candles, i));

  if (bearish) {
    results.push(buildPattern({
      name: 'Kicker Reversal Bearish (Reversao de Chute)',
      direction: 'SHORT',
      confidence: (hasTrueGapDown(prev, curr) ? 7.9 : 6.7) + confidenceBonus({ candles, index: i, expectedTrend: 'up', direction: 'SHORT' }),
      confirmed: true,
      index: i,
      candles,
      trigger: curr.low,
      invalidation: curr.high,
      reasons: [hasTrueGapDown(prev, curr) ? 'true_gap_down' : 'body_displacement_down', 'large_bearish_reversal_candle'],
      details: { gapSensitive: true, timeframe: context.timeframe }
    }));
  }

  return results;
}

function detectNeutralDoji(candles, context) {
  const i = candles.length - 1;
  if (i < 0) return [];
  const stats = candleStats(candles[i]);
  const avgRange = average(candles.slice(Math.max(0, i - 20), i).map(candle => candleStats(candle).range));
  if (!stats.isDoji || stats.range < avgRange * 0.5) return [];
  return [buildPattern({
    name: 'Doji Indecision',
    type: 'indecision',
    direction: 'NEUTRAL',
    confidence: 4.8 + (isNearHigh(candles, i) || isNearLow(candles, i) ? 0.5 : 0),
    confirmed: true,
    index: i,
    candles,
    trigger: null,
    invalidation: null,
    reasons: ['open_close_nearly_equal', 'indecision_only_not_trade_trigger'],
    details: { bodyRatio: round1(stats.bodyRatio * 100), timeframe: context.timeframe }
  })];
}

const SPECIFICITY = [
  /Abandoned Baby/i,
  /Morning Star|Evening Star/i,
  /Falling Three|Rising Three/i,
  /Kicker/i,
  /Engulfing/i,
  /Hook Reversal/i,
  /Harami/i,
  /Hammer|Shooting Star/i,
  /Doji/i
];

function specificityScore(pattern) {
  const index = SPECIFICITY.findIndex(regex => regex.test(pattern.name));
  return index < 0 ? 0 : SPECIFICITY.length - index;
}

function resolveConflicts(patterns) {
  const directional = patterns.filter(pattern => pattern.direction === 'LONG' || pattern.direction === 'SHORT');
  const neutral = patterns.filter(pattern => pattern.direction === 'NEUTRAL');
  const pool = directional.length ? directional : neutral;
  const sorted = [...pool].sort((a, b) => (
    b.confidence - a.confidence ||
    specificityScore(b) - specificityScore(a) ||
    Number(b.details?.index || 0) - Number(a.details?.index || 0)
  ));

  const chosen = [];
  for (const pattern of sorted) {
    const sameSlot = chosen.some(existing =>
      existing.direction === pattern.direction &&
      Math.abs(Number(existing.details?.index || 0) - Number(pattern.details?.index || 0)) <= 1 &&
      specificityScore(existing) > specificityScore(pattern) &&
      existing.confidence >= pattern.confidence - 0.6
    );
    if (!sameSlot) chosen.push(pattern);
    if (chosen.length >= 5) break;
  }
  return chosen;
}

export function detectCandlestickPatterns(candles, context = {}) {
  const normalized = normalizeCandles(candles);
  if (normalized.length < 5) return [];

  const patterns = [
    ...detectAbandonedBaby(normalized, context),
    ...detectMorningEveningStar(normalized, context),
    ...detectThreeMethods(normalized, context),
    ...detectEngulfing(normalized, context),
    ...detectHarami(normalized, context),
    ...detectKickerReversal(normalized, context),
    ...detectHookReversal(normalized, context),
    ...detectSingleCandleReversals(normalized, context),
    ...detectNeutralDoji(normalized, context)
  ].filter(pattern => isFiniteNumber(pattern.confidence) && pattern.confidence >= 4.5);

  return resolveConflicts(patterns);
}
