// backend/src/services/analysis/patternEngine.js

/**
 * Pattern Detection Engine
 *
 * The renderer must draw the same pivots/levels used by the detector.
 * Every returned pattern therefore carries geometry annotations inside
 * details.annotations. This prevents visual drift between signal and chart.
 */

const LOOKBACK_BY_TF = { '1m': 3, '5m': 4, '15m': 5, '1h': 5, '4h': 7, '1d': 10 };

export function detectPatterns(candles, stage1 = {}, timeframe = '1h') {
  if (!Array.isArray(candles) || candles.length < 35) return [];

  const patterns = [
    detectTriangle(candles, timeframe),
    detectRectangle(candles, stage1, timeframe),
    detectFlag(candles, stage1),
    detectDiamond(candles, stage1, timeframe),
    detectCupAndHandle(candles, stage1, timeframe),
    detectRoundedBottom(candles, stage1, timeframe),
    detectRoundedTop(candles, stage1, timeframe),
    detectHeadAndShoulders(candles, stage1, timeframe),
    detectInverseHeadAndShoulders(candles, stage1, timeframe),
    detectDoubleTopBottom(candles, stage1, timeframe),
    detectBreakout(candles),
    detectWedge(candles, stage1, timeframe),
  ].filter(Boolean);

  return resolvePatternConflicts(patterns
    .map(p => enhanceConfidence(p, stage1))
  ).map(pattern => attachPatternLifecycle(pattern, candles))
    .sort(comparePatterns);
}

// ----------------------
// UTILS
// ----------------------

function isNum(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function last(values) {
  return Array.isArray(values) && values.length ? values[values.length - 1] : null;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function average(values) {
  const nums = (values || []).filter(isNum);
  if (!nums.length) return 0;
  return nums.reduce((sum, value) => sum + value, 0) / nums.length;
}

function calcATR(candles, period = 14) {
  if (!Array.isArray(candles) || candles.length < period + 1) return 0;
  const tr = [];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const prev = candles[i - 1];
    tr.push(Math.max(
      c.high - c.low,
      Math.abs(c.high - prev.close),
      Math.abs(c.low - prev.close)
    ));
  }
  return average(tr.slice(-period));
}

function findSwings(klines, lookback = 5) {
  const swings = [];
  for (let i = lookback; i < klines.length - lookback; i++) {
    const currentHigh = klines[i].high;
    const currentLow = klines[i].low;

    let isHigh = true;
    let isLow = true;

    for (let j = 1; j <= lookback; j++) {
      if (klines[i - j].high >= currentHigh || klines[i + j].high > currentHigh) isHigh = false;
      if (klines[i - j].low <= currentLow || klines[i + j].low < currentLow) isLow = false;
    }

    if (isHigh) swings.push({ price: currentHigh, index: i, type: 'high' });
    if (isLow) swings.push({ price: currentLow, index: i, type: 'low' });
  }
  return swings;
}

function lineFromPoints(a, b) {
  if (!a || !b || a.index === b.index) return null;
  const slope = (b.price - a.price) / (b.index - a.index);
  return { x1: a.index, y1: a.price, x2: b.index, y2: b.price, slope };
}

function lineValue(line, index) {
  if (!line) return null;
  return line.y1 + line.slope * (index - line.x1);
}

function strictAntiCross(candles, line, type) {
  if (!line || !candles) return false;
  // Impede que os corpos das velas perfurem as linhas de tendência (invalida desenhos tortos)
  for (let i = Math.floor(line.x1) + 1; i < Math.floor(line.x2); i++) {
    const expectedY = lineValue(line, i);
    const c = candles[i];
    if (!c) continue;
    if (type === 'high' || type === 'resistance') {
      if (Math.max(c.open, c.close) > expectedY) return false;
    } else {
      if (Math.min(c.open, c.close) < expectedY) return false;
    }
  }
  return true;
}

function fitError(points, line, atr) {
  if (!points?.length || !line || atr <= 0) return 999;
  return average(points.map(point => Math.abs(point.price - lineValue(line, point.index)) / atr));
}

function trendPct(line) {
  if (!line || !line.y1) return 0;
  return (line.y2 - line.y1) / Math.abs(line.y1);
}

function volumeStats(candles, splitIndex) {
  const before = candles.slice(Math.max(0, splitIndex - 20), splitIndex);
  const after = candles.slice(splitIndex);
  return {
    before: average(before.map(c => c.volume)),
    after: average(after.map(c => c.volume)),
  };
}

function lineAnn(line, color, dash = '4,2', width = 1.5, label = '') {
  return { type: 'line', x1: line.x1, y1: line.y1, x2: line.x2, y2: line.y2, color, dash, width, label };
}

function pointAnn(point, color, r = 4, text = '') {
  return [
    { type: 'circle', x: point.index, y: point.price, color, r },
    text ? { type: 'label', x: point.index, y: point.price, color, text } : null,
  ].filter(Boolean);
}

function hlineAnn(price, color, label) {
  return { type: 'hline', price, color, label };
}

function zoneAnn(x1, x2, top, bottom, color) {
  return { type: 'zone', x1, x2, top, bottom, color };
}

function patternDescription(name, direction, confirmed, context, invalidation, target) {
  const dirText = direction === 'LONG' ? 'compradora' : direction === 'SHORT' ? 'vendedora' : 'neutra';
  const status = confirmed ? 'confirmado por fechamento' : 'em formacao, aguardando fechamento de confirmacao';
  const invalidationText = isNum(invalidation) ? ` Invalida se perder ${formatPrice(invalidation)}.` : '';
  const targetText = isNum(target) ? ` Alvo tecnico aproximado: ${formatPrice(target)}.` : '';
  return `${name} com leitura ${dirText}, ${status}. ${context}${invalidationText}${targetText}`;
}

function formatPrice(value) {
  if (!isNum(value)) return '';
  if (Math.abs(value) >= 1000) return value.toFixed(2);
  if (Math.abs(value) >= 1) return value.toFixed(4);
  return value.toFixed(6);
}

function patternSpecificity(pattern) {
  if (/Head & Shoulders|OCO|OCOI/i.test(String(pattern?.name || ''))) return 5;
  if (/Diamond|Diamante|Cup and Handle|Xicara|Rounded Bottom|Rounded Top|Topo Arredondado/i.test(String(pattern?.name || ''))) return 5;
  if (/Double Top|Double Bottom/i.test(String(pattern?.name || ''))) return 4;
  if (/Wedge|Cunha|Rectangle|Retangulo/i.test(String(pattern?.name || ''))) return 3;
  if (/Triangle|Flag|Breakout/i.test(String(pattern?.name || ''))) return 2;
  return 1;
}

function comparePatterns(a, b) {
  if (b.tradable !== a.tradable) return Number(b.tradable) - Number(a.tradable);
  if (b.confirmed !== a.confirmed) return Number(b.confirmed) - Number(a.confirmed);
  const confidenceDelta = Number(b.confidence || 0) - Number(a.confidence || 0);
  if (Math.abs(confidenceDelta) > 0.35) return confidenceDelta;
  return patternSpecificity(b) - patternSpecificity(a);
}

function pointIndex(point) {
  return Number.isFinite(point?.index) ? point.index : null;
}

function pointsOverlap(a, b, tolerance = 3) {
  const ai = pointIndex(a);
  const bi = pointIndex(b);
  return ai !== null && bi !== null && Math.abs(ai - bi) <= tolerance;
}

function doubleOverlapsPatternPoints(doublePattern, points) {
  const d = doublePattern?.details || {};
  const doublePoints = [d.p1, d.p2].filter(Boolean);
  const hsPoints = points.filter(Boolean);
  return doublePoints.some(dp => hsPoints.some(hp => pointsOverlap(dp, hp)));
}

function resolvePatternConflicts(patterns) {
  const headShoulders = patterns.find(p => p.name === 'Head & Shoulders (OCO)');
  const inverseHeadShoulders = patterns.find(p => p.name === 'Inverse Head & Shoulders (OCOI)');
  const cupAndHandle = patterns.find(p => p.name === 'Cup and Handle (Xicara e Alca)');
  const hs = headShoulders?.details || {};
  const ihs = inverseHeadShoulders?.details || {};

  return patterns.filter(pattern => {
    if (pattern.name === 'Rounded Bottom' && cupAndHandle) {
      return false;
    }
    if (pattern.name === 'Double Top' && headShoulders && doubleOverlapsPatternPoints(pattern, [hs.leftShoulder, hs.head, hs.rightShoulder])) {
      return false;
    }
    if (pattern.name === 'Double Bottom' && headShoulders && doubleOverlapsPatternPoints(pattern, [hs.leftValley, hs.rightValley])) {
      return false;
    }
    if (pattern.name === 'Double Bottom' && inverseHeadShoulders && doubleOverlapsPatternPoints(pattern, [ihs.leftShoulder, ihs.head, ihs.rightShoulder])) {
      return false;
    }
    if (pattern.name === 'Double Top' && inverseHeadShoulders && doubleOverlapsPatternPoints(pattern, [ihs.leftPeak, ihs.rightPeak])) {
      return false;
    }
    return true;
  });
}

function addClassification(pattern, family, quality = null) {
  return {
    ...pattern,
    classification: {
      family,
      specificity: patternSpecificity(pattern),
      quality: quality === null ? null : Number(quality.toFixed(2)),
    }
  };
}

function maxDoublePivotSeparation(lookback, candleCount) {
  return Math.min(Math.max(lookback * 10, 24), Math.floor(candleCount * 0.55));
}

function candleBodyRatio(candle) {
  const range = Math.max(Number(candle?.high || 0) - Number(candle?.low || 0), 0);
  if (range <= 0) return 0;
  return Math.abs(Number(candle.close || 0) - Number(candle.open || 0)) / range;
}

function avgVolume(candles, endIndex, lookback = 20) {
  const sample = candles.slice(Math.max(0, endIndex - lookback), endIndex);
  return average(sample.map(candle => Number(candle.volume || 0)));
}

function getPatternBreakLevel(pattern) {
  const details = pattern?.details || {};
  if (/Cup and Handle/i.test(String(pattern?.name || ''))) {
    return Math.max(Number(details.handleHigh || 0), Number(details.rim || 0)) || null;
  }
  if (/Head & Shoulders|OCO|OCOI|Double Top|Double Bottom|Rounded Bottom|Rounded Top|Topo Arredondado/i.test(String(pattern?.name || ''))) {
    return details.neckline ?? details.rim ?? null;
  }
  if (/Flag/i.test(String(pattern?.name || ''))) {
    return pattern.direction === 'SHORT' ? details.consolidationLow : details.consolidationHigh;
  }
  if (/Triangle|Wedge|Cunha/i.test(String(pattern?.name || ''))) {
    return pattern.direction === 'SHORT' ? details.support : details.resistance;
  }
  if (/Rectangle|Breakout|Flag|Diamond/i.test(String(pattern?.name || ''))) {
    return pattern.direction === 'SHORT' ? details.support : details.resistance;
  }
  return null;
}

function retestConfirmed(candles, direction, level, atr) {
  if (!isNum(level) || !Array.isArray(candles) || candles.length < 4 || atr <= 0) return false;
  const recent = candles.slice(-8);
  const lastCandle = last(recent);
  const breakBuffer = atr * 0.06;
  const retestBand = atr * 0.28;
  const breakIndex = recent.findIndex(candle => direction === 'LONG'
    ? candle.close > level + breakBuffer
    : candle.close < level - breakBuffer
  );
  if (breakIndex < 0 || breakIndex >= recent.length - 1) return false;

  const afterBreak = recent.slice(breakIndex + 1);
  const touchedLevel = afterBreak.some(candle => direction === 'LONG'
    ? candle.low <= level + retestBand && candle.close > level
    : candle.high >= level - retestBand && candle.close < level
  );
  const resumed = direction === 'LONG'
    ? lastCandle.close > level && lastCandle.close >= lastCandle.open
    : lastCandle.close < level && lastCandle.close <= lastCandle.open;
  return touchedLevel && resumed;
}

function directAcceptance(candles, direction, level, atr) {
  const lastCandle = last(candles);
  if (!lastCandle || !isNum(level) || atr <= 0) return false;
  const bodyRatio = candleBodyRatio(lastCandle);
  const volAvg = avgVolume(candles, candles.length - 1);
  const volumeOk = volAvg > 0 && Number(lastCandle.volume || 0) >= volAvg * 1.15;
  const closeDistance = direction === 'LONG'
    ? Number(lastCandle.close || 0) - level
    : level - Number(lastCandle.close || 0);
  return closeDistance >= atr * 0.16 && bodyRatio >= 0.52 && volumeOk;
}

function invalidatedByClose(pattern, candles) {
  const lastCandle = last(candles);
  const invalidation = pattern?.details?.invalidation;
  if (!lastCandle || !isNum(invalidation) || pattern.direction === 'NEUTRAL') return false;
  return pattern.direction === 'LONG'
    ? lastCandle.close < invalidation
    : lastCandle.close > invalidation;
}

function attachPatternLifecycle(pattern, candles) {
  const atr = calcATR(candles);
  const level = getPatternBreakLevel(pattern);
  const hardInvalidated = invalidatedByClose(pattern, candles);
  const retested = pattern.confirmed && retestConfirmed(candles, pattern.direction, level, atr);
  const accepted = pattern.confirmed && directAcceptance(candles, pattern.direction, level, atr);
  const actionable = pattern.confirmed && (retested || accepted);
  const state = hardInvalidated
    ? 'INVALIDATED'
    : retested
      ? 'RETEST_CONFIRMED'
      : accepted
        ? 'DIRECT_ACCEPTANCE'
        : pattern.confirmed
          ? 'BREAK_CONFIRMED'
          : 'FORMING';

  const isDirectional = pattern.direction === 'LONG' || pattern.direction === 'SHORT';
  const tradable = isDirectional && actionable && !hardInvalidated;
  const visualOnlyReason = tradable
    ? null
    : hardInvalidated
      ? 'PATTERN_INVALIDATED_BY_CLOSE'
      : !pattern.confirmed
        ? 'PATTERN_STILL_FORMING'
        : 'NEEDS_RETEST_OR_DIRECT_ACCEPTANCE';

  return {
    ...pattern,
    tradable,
    visualOnly: !tradable,
    lifecycle: {
      version: 'pattern-lifecycle-v1',
      state,
      breakLevel: isNum(level) ? level : null,
      retestConfirmed: retested,
      directAcceptance: accepted,
      tradable,
      visualOnlyReason,
      requiresBreak: !pattern.confirmed,
      requiresRetestOrAcceptance: pattern.confirmed && !actionable && !hardInvalidated,
    },
    details: {
      ...pattern.details,
      breakLevel: isNum(level) ? level : null,
      lifecycleState: state,
      tradable,
      visualOnlyReason,
    }
  };
}

function minHeadShoulderSpacing(lookback) {
  return Math.max(lookback * 2, 8);
}

function spacingBalance(leftSpan, rightSpan) {
  const maxSpan = Math.max(leftSpan, rightSpan);
  if (maxSpan <= 0) return 0;
  return Math.min(leftSpan, rightSpan) / maxSpan;
}

// ----------------------
// TRIANGLE
// ----------------------

function detectTriangle(candles, timeframe) {
  const lookback = LOOKBACK_BY_TF[String(timeframe).toLowerCase()] ?? 5;
  const swings = findSwings(candles, lookback);
  const highs = swings.filter(s => s.type === 'high').slice(-5);
  const lows = swings.filter(s => s.type === 'low').slice(-5);

  if (highs.length < 3 || lows.length < 3) return null;

  const lastCandle = last(candles);
  const atr = calcATR(candles);
  if (!lastCandle || atr <= 0) return null;

  const highLine = lineFromPoints(highs[0], last(highs));
  const lowLine = lineFromPoints(lows[0], last(lows));
  if (!highLine || !lowLine) return null;

  const highSlopePct = trendPct(highLine);
  const lowSlopePct = trendPct(lowLine);
  const atrPct = atr / Math.max(lastCandle.close, 1e-9);
  const flatThreshold = Math.max(0.0025, atrPct * 0.45);
  const slopeThreshold = Math.max(0.003, atrPct * 0.35);
  const firstGap = Math.abs(highs[0].price - lows[0].price);
  const lastGap = Math.abs(last(highs).price - last(lows).price);
  const converging = firstGap > atr && lastGap < firstGap * 0.92;
  const fit = (fitError(highs, highLine, atr) + fitError(lows, lowLine, atr)) / 2;

  // Validação Estrita: Padrão não pode atravessar corpos de candle no meio do caminho
  if (!strictAntiCross(candles, highLine, 'high') || !strictAntiCross(candles, lowLine, 'low')) return null;
  if (!converging || fit > 1.6) return null;

  let result = null;
  if (Math.abs(highSlopePct) <= flatThreshold && lowSlopePct > slopeThreshold) {
    result = { name: 'Ascending Triangle', direction: 'LONG' };
  } else if (Math.abs(lowSlopePct) <= flatThreshold && highSlopePct < -slopeThreshold) {
    result = { name: 'Descending Triangle', direction: 'SHORT' };
  } else if (highSlopePct < -slopeThreshold && lowSlopePct > slopeThreshold) {
    result = { name: 'Symmetrical Triangle', direction: 'NEUTRAL' };
  }
  if (!result) return null;

  const resistance = lineValue(highLine, candles.length - 1);
  const support = lineValue(lowLine, candles.length - 1);
  const confirmed =
    (result.direction === 'LONG' && lastCandle.close > resistance) ||
    (result.direction === 'SHORT' && lastCandle.close < support);

  const vols = volumeStats(candles, Math.min(last(highs).index, last(lows).index));
  const volumeContracting = vols.before > 0 && vols.after <= vols.before * 1.1;
  const targetDistance = Math.max(firstGap, atr * 2);
  const target = result.direction === 'LONG' ? lastCandle.close + targetDistance :
    result.direction === 'SHORT' ? lastCandle.close - targetDistance : null;
  const invalidation = result.direction === 'LONG' ? support : result.direction === 'SHORT' ? resistance : null;

  const confidence = clamp(
    5.4 + (confirmed ? 1.8 : 0) + (volumeContracting ? 0.7 : 0) + (1.6 - fit) * 0.45,
    4.5,
    8.8
  );

  const annotations = [
    lineAnn(highLine, '#ef4444'),
    lineAnn(lowLine, '#22c55e'),
    ...highs.flatMap(h => pointAnn(h, '#ef4444', 3)),
    ...lows.flatMap(l => pointAnn(l, '#22c55e', 3)),
    hlineAnn(resistance, '#ef4444', 'Resistencia'),
    hlineAnn(support, '#22c55e', 'Suporte'),
  ];

  const context = `Linhas convergentes com erro medio ${fit.toFixed(2)} ATR e ${highs.length + lows.length} pivots confirmados.`;
  return {
    ...result,
    type: 'continuation',
    confidence,
    confirmed,
    description: patternDescription(result.name, result.direction, confirmed, context, invalidation, target),
    details: {
      highSlopePct,
      lowSlopePct,
      fitErrorAtr: fit,
      resistance,
      support,
      target,
      invalidation,
      highs,
      lows,
      annotations,
    }
  };
}

// ----------------------
// RECTANGLE
// ----------------------

function detectRectangle(candles, stage1, timeframe) {
  const lookback = LOOKBACK_BY_TF[String(timeframe).toLowerCase()] ?? 5;
  const n = candles.length;
  const rangeLen = Math.min(36, Math.max(22, lookback * 5));
  if (n < rangeLen + 5) return null;

  const atr = calcATR(candles);
  const lastCandle = last(candles);
  if (!lastCandle || atr <= 0) return null;

  const baseStart = n - rangeLen - 1;
  const baseEnd = n - 1;
  const base = candles.slice(baseStart, baseEnd);
  const resistance = Math.max(...base.map(c => c.high));
  const support = Math.min(...base.map(c => c.low));
  const height = resistance - support;
  if (height < atr * 0.75 || height > atr * 8) return null;

  const touchBand = Math.max(atr * 0.45, height * 0.08);
  const highTouches = base.filter(c => Math.abs(c.high - resistance) <= touchBand).length;
  const lowTouches = base.filter(c => Math.abs(c.low - support) <= touchBand).length;
  const bodiesContained = base.filter(c => Math.max(c.open, c.close) <= resistance + atr * 0.1 && Math.min(c.open, c.close) >= support - atr * 0.1).length / base.length;
  if (highTouches < 2 || lowTouches < 2 || bodiesContained < 0.82) return null;

  const avgVolume = average(base.map(c => c.volume));
  const volumeExpansion = avgVolume > 0 && lastCandle.volume > avgVolume * 1.15;
  const confirmedLong = lastCandle.close > resistance + atr * 0.08;
  const confirmedShort = lastCandle.close < support - atr * 0.08;
  const trend = stage1?.trend;
  const confirmed = confirmedLong || confirmedShort;
  const direction = confirmedLong ? 'LONG' : confirmedShort ? 'SHORT' : 'NEUTRAL';
  const trendName = trend === 'bullish' ? 'Bullish Rectangle' : trend === 'bearish' ? 'Bearish Rectangle' : 'Rectangle Range';
  const name = confirmed
    ? direction === 'LONG' ? 'Rectangle Breakout Up' : 'Rectangle Breakout Down'
    : trendName;
  const target = confirmed
    ? direction === 'LONG' ? lastCandle.close + height : lastCandle.close - height
    : null;
  const invalidation = direction === 'LONG' ? resistance - atr * 0.35 : direction === 'SHORT' ? support + atr * 0.35 : null;

  let confidence = 5.2 + Math.min(1.2, (highTouches + lowTouches - 4) * 0.18) + (bodiesContained - 0.82) * 2;
  if (confirmed) confidence += 1.4 + (volumeExpansion ? 0.5 : 0);
  if (!confirmed && (trend === 'bullish' || trend === 'bearish')) confidence += 0.35;

  const annotations = [
    zoneAnn(baseStart, baseEnd - 1, resistance, support, '#38bdf8'),
    hlineAnn(resistance, '#ef4444', 'Resistencia'),
    hlineAnn(support, '#22c55e', 'Suporte'),
  ];
  if (confirmed) {
    annotations.push({ type: 'arrow', x: n - 1, y1: direction === 'LONG' ? resistance : support, y2: lastCandle.close, color: direction === 'LONG' ? '#22c55e' : '#ef4444' });
  }

  const context = `Retangulo com ${highTouches} toques na resistencia, ${lowTouches} no suporte e corpos contidos em ${(bodiesContained * 100).toFixed(0)}% do range.`;
  return addClassification({
    name,
    type: 'continuation',
    direction,
    confidence: clamp(confidence, 4, 8.6),
    confirmed,
    description: patternDescription(name, direction, confirmed, context, invalidation, target),
    details: { support, resistance, height, highTouches, lowTouches, bodiesContained, volumeExpansion, target, invalidation, annotations }
  }, 'rectangle', clamp((highTouches + lowTouches) / 8, 0, 1));
}

// ----------------------
// FLAG
// ----------------------

function detectFlag(candles, stage1) {
  const n = candles.length;
  const consolidationLen = clamp(Math.floor(n * 0.25), 12, 22);
  const impulseLen = clamp(Math.floor(n * 0.30), 14, 26);
  if (n < consolidationLen + impulseLen + 5) return null;

  const impulseStart = n - consolidationLen - impulseLen;
  const impulseEnd = n - consolidationLen;
  const impulse = candles.slice(impulseStart, impulseEnd);
  const consolidation = candles.slice(impulseEnd);
  const lastCandle = last(candles);
  const atr = calcATR(candles);
  if (!lastCandle || atr <= 0) return null;

  const move = last(impulse).close - impulse[0].open;
  const impulseRange = Math.max(...impulse.map(c => c.high)) - Math.min(...impulse.map(c => c.low));
  const moveAbs = Math.abs(move);
  const strongImpulse = moveAbs >= atr * 2.4 && moveAbs / Math.max(impulseRange, atr) > 0.5;
  if (!strongImpulse) return null;

  const direction = move > 0 ? 'LONG' : 'SHORT';
  const consolidationHigh = Math.max(...consolidation.map(c => c.high));
  const consolidationLow = Math.min(...consolidation.map(c => c.low));
  const consolidationRange = consolidationHigh - consolidationLow;
  if (consolidationRange > moveAbs * 0.72 || consolidationRange < atr * 0.35) return null;

  const startClose = consolidation[0].close;
  const endClose = last(consolidation).close;
  const consSlope = (endClose - startClose) / Math.max(startClose, 1e-9);
  const counterTrend = direction === 'LONG' ? consSlope <= atr / lastCandle.close : consSlope >= -atr / lastCandle.close;
  if (!counterTrend) return null;

  const confirmed = direction === 'LONG'
    ? lastCandle.close > consolidationHigh
    : lastCandle.close < consolidationLow;
  const avgImpulseVol = average(impulse.map(c => c.volume));
  const avgConsVol = average(consolidation.map(c => c.volume));
  const volumeContracting = avgImpulseVol > 0 && avgConsVol <= avgImpulseVol * 0.95;
  const invalidation = direction === 'LONG' ? consolidationLow : consolidationHigh;
  const target = direction === 'LONG' ? lastCandle.close + moveAbs : lastCandle.close - moveAbs;

  let confidence = 5.6 + (confirmed ? 1.8 : 0) + (volumeContracting ? 0.8 : 0);
  if ((direction === 'LONG' && stage1?.trend === 'bearish') || (direction === 'SHORT' && stage1?.trend === 'bullish')) {
    confidence -= 1.1;
  }

  const annotations = [
    zoneAnn(impulseEnd, n - 1, consolidationHigh, consolidationLow, '#8b5cf6'),
    { type: 'line', x1: impulseEnd, y1: consolidationHigh, x2: n - 1, y2: consolidationHigh, color: '#8b5cf6', dash: '4,2', width: 1.4 },
    { type: 'line', x1: impulseEnd, y1: consolidationLow, x2: n - 1, y2: consolidationLow, color: '#8b5cf6', dash: '4,2', width: 1.4 },
    { type: 'arrow', x: impulseEnd - 1, y1: impulse[0].open, y2: last(impulse).close, color: direction === 'LONG' ? '#22c55e' : '#ef4444' },
    { type: 'label', x: Math.floor((impulseEnd + n - 1) / 2), y: consolidationHigh, text: 'Flag', color: '#8b5cf6' },
  ];

  const context = `Impulso de ${(moveAbs / atr).toFixed(1)} ATR seguido de consolidacao menor que ${(consolidationRange / moveAbs * 100).toFixed(0)}% do movimento.`;
  return {
    name: direction === 'LONG' ? 'Bull Flag' : 'Bear Flag',
    type: 'continuation',
    direction,
    confidence: clamp(confidence, 4, 8.8),
    confirmed,
    description: patternDescription(direction === 'LONG' ? 'Bull Flag' : 'Bear Flag', direction, confirmed, context, invalidation, target),
    details: { move, consolidationHigh, consolidationLow, target, invalidation, annotations }
  };
}

// ----------------------
// DOUBLE TOP / BOTTOM
// ----------------------

function detectDoubleTopBottom(candles, stage1, timeframe) {
  const lookback = LOOKBACK_BY_TF[String(timeframe).toLowerCase()] ?? 5;
  const swings = findSwings(candles, lookback);
  const highs = swings.filter(s => s.type === 'high').slice(-4);
  const lows = swings.filter(s => s.type === 'low').slice(-4);
  const atr = calcATR(candles);
  const lastCandle = last(candles);
  if (!lastCandle || atr <= 0) return null;

  const tolerance = clamp((atr / Math.max(lastCandle.close, 1e-9)) * 0.75, 0.0035, 0.012);
  const maxSeparation = maxDoublePivotSeparation(lookback, candles.length);

  if (highs.length >= 2) {
    const p1 = highs[highs.length - 2];
    const p2 = highs[highs.length - 1];
    const separation = p2.index - p1.index;
    const diff = Math.abs(p1.price - p2.price) / Math.max(p1.price, 1e-9);
    if (separation >= lookback * 2 && separation <= maxSeparation && diff <= tolerance) {
      const between = candles.slice(p1.index, p2.index + 1);
      const neckline = Math.min(...between.map(c => c.low));
      const avgTop = (p1.price + p2.price) / 2;
      const necklineDepth = avgTop - neckline;
      const necklineDepthAtr = necklineDepth / atr;
      const p1Depth = p1.price - neckline;
      const p2Depth = p2.price - neckline;
      const depthBalance = Math.min(p1Depth, p2Depth) / Math.max(p1Depth, p2Depth, 1e-9);
      const maxHighBetween = Math.max(...between.map(c => c.high));
      const noHiddenHead = maxHighBetween <= avgTop + atr * 0.35;
      const meaningfulNeckline = necklineDepthAtr >= 0.8 && necklineDepth / Math.max(avgTop, 1e-9) >= Math.max(0.004, tolerance * 0.45);
      if (noHiddenHead && meaningfulNeckline && depthBalance >= 0.82) {
        const confirmed = lastCandle.close < neckline;
        let confidence = confirmed ? 7.2 : 4.9;
        confidence += clamp((1.6 - Math.min(1.6, necklineDepthAtr)) * -0.15 + Math.min(necklineDepthAtr, 2.2) * 0.25, -0.2, 0.55);
        if (stage1?.trend === 'bullish') confidence += 0.7;
        const target = confirmed ? neckline - Math.abs(avgTop - neckline) : null;
        const annotations = [
          ...pointAnn(p1, '#ef4444', 5, 'Topo 1'),
          ...pointAnn(p2, '#ef4444', 5, 'Topo 2'),
          { type: 'line', x1: p1.index, y1: p1.price, x2: p2.index, y2: p2.price, color: '#ef4444', dash: '6,3', width: 1.5 },
          hlineAnn(neckline, '#fbbf24', 'Neckline'),
        ];
        const context = `Dois topos separados por ${separation} candles, diferenca ${(diff * 100).toFixed(2)}% e neckline com profundidade ${necklineDepthAtr.toFixed(2)} ATR.`;
        return addClassification({
          name: 'Double Top',
          type: 'reversal',
          direction: 'SHORT',
          confidence: clamp(confidence, 4, 8.9),
          confirmed,
          description: patternDescription('Double Top', 'SHORT', confirmed, context, p2.price + atr * 0.4, target),
          details: { neckline, diff, tolerance, separation, maxSeparation, necklineDepthAtr, depthBalance, p1, p2, target, invalidation: p2.price + atr * 0.4, annotations }
        }, 'double_top_bottom', clamp(necklineDepthAtr / 2, 0, 1));
      }
    }
  }

  if (lows.length >= 2) {
    const p1 = lows[lows.length - 2];
    const p2 = lows[lows.length - 1];
    const separation = p2.index - p1.index;
    const diff = Math.abs(p1.price - p2.price) / Math.max(p1.price, 1e-9);
    if (separation >= lookback * 2 && separation <= maxSeparation && diff <= tolerance) {
      const between = candles.slice(p1.index, p2.index + 1);
      const neckline = Math.max(...between.map(c => c.high));
      const avgBottom = (p1.price + p2.price) / 2;
      const necklineDepth = neckline - avgBottom;
      const necklineDepthAtr = necklineDepth / atr;
      const p1Depth = neckline - p1.price;
      const p2Depth = neckline - p2.price;
      const depthBalance = Math.min(p1Depth, p2Depth) / Math.max(p1Depth, p2Depth, 1e-9);
      const minLowBetween = Math.min(...between.map(c => c.low));
      const noHiddenHead = minLowBetween >= avgBottom - atr * 0.35;
      const meaningfulNeckline = necklineDepthAtr >= 0.8 && necklineDepth / Math.max(avgBottom, 1e-9) >= Math.max(0.004, tolerance * 0.45);
      if (!noHiddenHead || !meaningfulNeckline || depthBalance < 0.82) return null;

      const confirmed = lastCandle.close > neckline;
      let confidence = confirmed ? 7.2 : 4.9;
      confidence += clamp((1.6 - Math.min(1.6, necklineDepthAtr)) * -0.15 + Math.min(necklineDepthAtr, 2.2) * 0.25, -0.2, 0.55);
      if (stage1?.trend === 'bearish') confidence += 0.7;
      const target = confirmed ? neckline + Math.abs(neckline - avgBottom) : null;
      const annotations = [
        ...pointAnn(p1, '#22c55e', 5, 'Fundo 1'),
        ...pointAnn(p2, '#22c55e', 5, 'Fundo 2'),
        { type: 'line', x1: p1.index, y1: p1.price, x2: p2.index, y2: p2.price, color: '#22c55e', dash: '6,3', width: 1.5 },
        hlineAnn(neckline, '#fbbf24', 'Neckline'),
      ];
      const context = `Dois fundos separados por ${separation} candles, diferenca ${(diff * 100).toFixed(2)}% e neckline com profundidade ${necklineDepthAtr.toFixed(2)} ATR.`;
      return addClassification({
        name: 'Double Bottom',
        type: 'reversal',
        direction: 'LONG',
        confidence: clamp(confidence, 4, 8.9),
        confirmed,
        description: patternDescription('Double Bottom', 'LONG', confirmed, context, p2.price - atr * 0.4, target),
        details: { neckline, diff, tolerance, separation, maxSeparation, necklineDepthAtr, depthBalance, p1, p2, target, invalidation: p2.price - atr * 0.4, annotations }
      }, 'double_top_bottom', clamp(necklineDepthAtr / 2, 0, 1));
    }
  }

  return null;
}

// ----------------------
// DIAMOND
// ----------------------

function detectDiamond(candles, stage1, timeframe) {
  const lookback = LOOKBACK_BY_TF[String(timeframe).toLowerCase()] ?? 5;
  const n = candles.length;
  const len = Math.min(70, Math.max(56, lookback * 11));
  if (n < len + 4) return null;

  const atr = calcATR(candles);
  const lastCandle = last(candles);
  if (!lastCandle || atr <= 0) return null;

  const start = n - len;
  const window = candles.slice(start);
  const q = Math.floor(window.length / 4);
  const quarters = [
    window.slice(0, q),
    window.slice(q, q * 2),
    window.slice(q * 2, q * 3),
    window.slice(q * 3, window.length - 1),
  ];
  if (quarters.some(part => part.length < 6)) return null;

  const ranges = quarters.map(part => Math.max(...part.map(c => c.high)) - Math.min(...part.map(c => c.low)));
  const expansionRange = Math.max(ranges[1], ranges[2]);
  const earlyRange = ranges[0];
  const lateRange = ranges[3];
  const expandsThenContracts = expansionRange >= earlyRange * 1.18 && expansionRange >= lateRange * 1.35 && lateRange >= atr * 0.9;
  if (!expandsThenContracts) return null;

  const lateStart = start + q * 3;
  const late = candles.slice(lateStart, n - 1);
  const resistance = Math.max(...late.map(c => c.high));
  const support = Math.min(...late.map(c => c.low));
  const height = expansionRange;
  const confirmedDown = lastCandle.close < support - atr * 0.08;
  const confirmedUp = lastCandle.close > resistance + atr * 0.08;
  if (!confirmedDown && !confirmedUp) return null;

  const direction = confirmedUp ? 'LONG' : 'SHORT';
  const name = direction === 'LONG' ? 'Diamond Bottom' : 'Diamond Top';
  const target = direction === 'LONG' ? lastCandle.close + height : lastCandle.close - height;
  const invalidation = direction === 'LONG' ? support - atr * 0.35 : resistance + atr * 0.35;
  const trendAligned = direction === 'SHORT' ? stage1?.trend === 'bullish' : stage1?.trend === 'bearish';
  let confidence = 7.0 + (trendAligned ? 0.5 : 0) + clamp((expansionRange / Math.max(lateRange, atr) - 1.35) * 0.22, 0, 0.8);

  const annotations = [
    zoneAnn(start, n - 2, Math.max(...window.map(c => c.high)), Math.min(...window.map(c => c.low)), '#eab308'),
    hlineAnn(resistance, '#ef4444', 'Diamante resistencia'),
    hlineAnn(support, '#22c55e', 'Diamante suporte'),
    { type: 'arrow', x: n - 1, y1: direction === 'LONG' ? resistance : support, y2: lastCandle.close, color: direction === 'LONG' ? '#22c55e' : '#ef4444' },
  ];
  const context = `Diamante com expansao seguida de contracao: range central ${(expansionRange / atr).toFixed(1)} ATR e range final ${(lateRange / atr).toFixed(1)} ATR.`;
  return addClassification({
    name,
    type: 'reversal',
    direction,
    confidence: clamp(confidence, 4, 8.8),
    confirmed: true,
    description: patternDescription(name, direction, true, context, invalidation, target),
    details: { ranges, expansionRange, lateRange, support, resistance, target, invalidation, annotations }
  }, 'diamond', clamp(expansionRange / Math.max(lateRange * 2.4, 1e-9), 0, 1));
}

// ----------------------
// CUP / ROUNDED REVERSALS
// ----------------------

function detectCupAndHandle(candles, stage1, timeframe) {
  const lookback = LOOKBACK_BY_TF[String(timeframe).toLowerCase()] ?? 5;
  const n = candles.length;
  const handleLen = Math.min(16, Math.max(8, lookback * 2));
  const cupLen = Math.min(72, Math.max(46, lookback * 10));
  if (n < cupLen + handleLen + 1) return null;

  const atr = calcATR(candles);
  const lastCandle = last(candles);
  if (!lastCandle || atr <= 0) return null;

  const start = n - cupLen - handleLen;
  const cup = candles.slice(start, n - handleLen);
  const handle = candles.slice(n - handleLen, n);
  const bottomLocal = cup.reduce((best, c, i) => c.low < cup[best].low ? i : best, 0);
  if (bottomLocal < cup.length * 0.25 || bottomLocal > cup.length * 0.74) return null;

  const left = cup.slice(0, bottomLocal);
  const right = cup.slice(bottomLocal + 1);
  if (left.length < lookback * 2 || right.length < lookback * 2) return null;

  const leftRim = Math.max(...left.map(c => c.high));
  const rightRim = Math.max(...right.map(c => c.high));
  const rim = (leftRim + rightRim) / 2;
  const rimDiff = Math.abs(leftRim - rightRim) / Math.max(rim, 1e-9);
  const rimTolerance = clamp((atr / Math.max(lastCandle.close, 1e-9)) * 1.3, 0.006, 0.025);
  const bottom = cup[bottomLocal].low;
  const depth = rim - bottom;
  if (rimDiff > rimTolerance || depth < atr * 2.0 || depth / Math.max(rim, 1e-9) > 0.32) return null;

  const leftDescent = leftRim - bottom;
  const rightRecovery = rightRim - bottom;
  const recoveryBalance = Math.min(leftDescent, rightRecovery) / Math.max(leftDescent, rightRecovery, 1e-9);
  if (recoveryBalance < 0.78) return null;

  const handleHigh = Math.max(...handle.slice(0, -1).map(c => c.high));
  const handleLow = Math.min(...handle.map(c => c.low));
  const handleDepth = rim - handleLow;
  const handleStartClose = handle[0].close;
  const handlePreBreakClose = handle[handle.length - 2]?.close ?? handleStartClose;
  const handleHasPullback = handleLow < handleStartClose - atr * 0.25 && handlePreBreakClose <= handleStartClose + atr * 0.2;
  const handlePullbackOk = handleHasPullback && handleDepth > atr * 0.25 && handleDepth <= depth * 0.42 && handleLow > bottom + depth * 0.45;
  if (!handlePullbackOk) return null;

  const confirmed = lastCandle.close > Math.max(handleHigh, rim) + atr * 0.04;
  const target = confirmed ? lastCandle.close + depth : null;
  const invalidation = handleLow - atr * 0.35;
  let confidence = confirmed ? 7.4 : 5.3;
  confidence += clamp((recoveryBalance - 0.78) * 2.0, 0, 0.4);
  if (stage1?.trend === 'bearish') confidence += 0.5;

  const annotations = [
    zoneAnn(start, n - 1, rim, bottom, '#22c55e'),
    hlineAnn(rim, '#fbbf24', 'Rim / neckline'),
    hlineAnn(handleLow, '#38bdf8', 'Handle low'),
    { type: 'circle', x: start + bottomLocal, y: bottom, color: '#22c55e', r: 5 },
  ];
  const context = `Xicara em U com bordas a ${(rimDiff * 100).toFixed(2)}%, profundidade ${(depth / atr).toFixed(1)} ATR e alca rasa.`;
  return addClassification({
    name: 'Cup and Handle (Xicara e Alca)',
    type: 'reversal',
    direction: 'LONG',
    confidence: clamp(confidence, 4, 9),
    confirmed,
    description: patternDescription('Cup and Handle (Xicara e Alca)', 'LONG', confirmed, context, invalidation, target),
    details: { rim, leftRim, rightRim, rimDiff, bottom, depth, handleHigh, handleLow, handleDepth, target, invalidation, annotations }
  }, 'cup_handle', clamp(depth / Math.max(atr * 5, 1e-9), 0, 1));
}

function detectRoundedBottom(candles, stage1, timeframe) {
  const lookback = LOOKBACK_BY_TF[String(timeframe).toLowerCase()] ?? 5;
  const n = candles.length;
  const len = Math.min(84, Math.max(62, lookback * 12));
  if (n < len + 4) return null;

  const atr = calcATR(candles);
  const lastCandle = last(candles);
  if (!lastCandle || atr <= 0) return null;

  const start = n - len;
  const window = candles.slice(start);
  const bottomLocal = window.reduce((best, c, i) => c.low < window[best].low ? i : best, 0);
  if (bottomLocal < len * 0.22 || bottomLocal > len * 0.78) return null;

  const left = window.slice(0, bottomLocal);
  const right = window.slice(bottomLocal + 1);
  if (left.length < lookback * 2 || right.length < lookback * 2) return null;

  const leftHigh = Math.max(...left.slice(0, Math.max(lookback * 2, Math.floor(left.length * 0.35))).map(c => c.high));
  const rightHigh = Math.max(...right.slice(-Math.max(lookback * 2, Math.floor(right.length * 0.35))).map(c => c.high));
  const neckline = Math.min(leftHigh, rightHigh);
  const bottom = window[bottomLocal].low;
  const depth = neckline - bottom;
  if (depth < atr * 2.2 || depth / Math.max(neckline, 1e-9) > 0.35) return null;

  const bottomCluster = window.filter(c => c.low <= bottom + depth * 0.18).length;
  const leftSlopeOk = average(left.slice(0, Math.max(3, Math.floor(left.length * 0.35))).map(c => c.close)) > bottom + depth * 0.55;
  const rightRecoveryOk = lastCandle.close >= bottom + depth * 0.82;
  if (bottomCluster < 3 || !leftSlopeOk || !rightRecoveryOk) return null;

  const confirmed = lastCandle.close > neckline + atr * 0.04;
  const target = confirmed ? lastCandle.close + depth : null;
  const invalidation = bottom - atr * 0.4;
  let confidence = confirmed ? 7.1 : 5.1;
  confidence += clamp((bottomCluster - 3) * 0.08, 0, 0.45);
  if (stage1?.trend === 'bearish') confidence += 0.35;

  const annotations = [
    zoneAnn(start, n - 1, neckline, bottom, '#14b8a6'),
    hlineAnn(neckline, '#fbbf24', 'Neckline'),
    { type: 'circle', x: start + bottomLocal, y: bottom, color: '#22c55e', r: 5 },
  ];
  return addClassification({
    name: 'Rounded Bottom',
    type: 'reversal',
    direction: 'LONG',
    confidence: clamp(confidence, 4, 8.7),
    confirmed,
    description: patternDescription('Rounded Bottom', 'LONG', confirmed, `Fundo arredondado com base em U, ${bottomCluster} candles proximos ao fundo e neckline em ${formatPrice(neckline)}.`, invalidation, target),
    details: { neckline, bottom, depth, bottomCluster, target, invalidation, annotations }
  }, 'rounded_bottom', clamp(bottomCluster / 9, 0, 1));
}

function detectRoundedTop(candles, stage1, timeframe) {
  const lookback = LOOKBACK_BY_TF[String(timeframe).toLowerCase()] ?? 5;
  const n = candles.length;
  const len = Math.min(84, Math.max(62, lookback * 12));
  if (n < len + 4) return null;

  const atr = calcATR(candles);
  const lastCandle = last(candles);
  if (!lastCandle || atr <= 0) return null;

  const start = n - len;
  const window = candles.slice(start);
  const topLocal = window.reduce((best, c, i) => c.high > window[best].high ? i : best, 0);
  if (topLocal < len * 0.22 || topLocal > len * 0.78) return null;

  const left = window.slice(0, topLocal);
  const right = window.slice(topLocal + 1);
  if (left.length < lookback * 2 || right.length < lookback * 2) return null;

  const leftLow = Math.min(...left.slice(0, Math.max(lookback * 2, Math.floor(left.length * 0.35))).map(c => c.low));
  const rightLow = Math.min(...right.slice(-Math.max(lookback * 2, Math.floor(right.length * 0.35))).map(c => c.low));
  const neckline = Math.max(leftLow, rightLow);
  const top = window[topLocal].high;
  const depth = top - neckline;
  if (depth < atr * 2.2 || depth / Math.max(top, 1e-9) > 0.35) return null;

  const topCluster = window.filter(c => c.high >= top - depth * 0.18).length;
  const leftSlopeOk = average(left.slice(0, Math.max(3, Math.floor(left.length * 0.35))).map(c => c.close)) < top - depth * 0.55;
  const rightDeclineOk = lastCandle.close <= top - depth * 0.82;
  if (topCluster < 3 || !leftSlopeOk || !rightDeclineOk) return null;

  const confirmed = lastCandle.close < neckline - atr * 0.04;
  const target = confirmed ? lastCandle.close - depth : null;
  const invalidation = top + atr * 0.4;
  let confidence = confirmed ? 7.1 : 5.1;
  confidence += clamp((topCluster - 3) * 0.08, 0, 0.45);
  if (stage1?.trend === 'bullish') confidence += 0.35;

  const annotations = [
    zoneAnn(start, n - 1, top, neckline, '#ef4444'),
    hlineAnn(neckline, '#fbbf24', 'Neckline'),
    { type: 'circle', x: start + topLocal, y: top, color: '#ef4444', r: 5 },
  ];
  return addClassification({
    name: 'Rounded Top (Topo Arredondado)',
    type: 'reversal',
    direction: 'SHORT',
    confidence: clamp(confidence, 4, 8.7),
    confirmed,
    description: patternDescription('Topo Arredondado', 'SHORT', confirmed, `Topo arredondado com distribuicao gradual, ${topCluster} candles proximos ao topo e suporte em ${formatPrice(neckline)}.`, invalidation, target),
    details: { neckline, top, depth, topCluster, target, invalidation, annotations }
  }, 'rounded_top', clamp(topCluster / 9, 0, 1));
}

// ----------------------
// BREAKOUT
// ----------------------

function detectBreakout(candles) {
  const n = candles.length;
  const rangeLen = 20;
  if (n < rangeLen + 2) return null;

  const lastCandle = last(candles);
  const baseStart = n - rangeLen - 1;
  const baseEnd = n - 1;
  const base = candles.slice(baseStart, baseEnd);
  const resistance = Math.max(...base.map(c => c.high));
  const support = Math.min(...base.map(c => c.low));
  const avgVolume = average(base.map(c => c.volume));
  const atr = calcATR(candles);
  const range = lastCandle.high - lastCandle.low;
  const body = Math.abs(lastCandle.close - lastCandle.open);
  if (atr <= 0 || range <= 0) return null;

  const strongBody = body / range > 0.58;
  const volumeSpike = avgVolume > 0 && lastCandle.volume > avgVolume * 1.35;
  const notTooExtended = body <= atr * 2.7;

  const build = (direction, level) => {
    const targetDistance = Math.max(resistance - support, atr * 2);
    const target = direction === 'LONG' ? lastCandle.close + targetDistance : lastCandle.close - targetDistance;
    const invalidation = direction === 'LONG' ? resistance - atr * 0.35 : support + atr * 0.35;
    const annotations = [
      zoneAnn(baseStart, baseEnd - 1, resistance, support, '#6366f1'),
      hlineAnn(resistance, '#ef4444', 'Resistencia'),
      hlineAnn(support, '#22c55e', 'Suporte'),
      { type: 'arrow', x: n - 1, y1: level, y2: lastCandle.close, color: direction === 'LONG' ? '#22c55e' : '#ef4444' },
    ];
    const context = `Rompimento de range de ${rangeLen} candles com volume ${(lastCandle.volume / avgVolume).toFixed(2)}x a media e corpo ${(body / atr).toFixed(1)} ATR.`;
    return {
      name: direction === 'LONG' ? 'Breakout Up' : 'Breakout Down',
      type: 'continuation',
      direction,
      confidence: clamp(7.2 + (volumeSpike ? 0.7 : 0) + (notTooExtended ? 0.4 : -1.0), 4, 8.8),
      confirmed: true,
      description: patternDescription(direction === 'LONG' ? 'Breakout Up' : 'Breakout Down', direction, true, context, invalidation, target),
      details: { resistance, support, target, invalidation, rangeStart: baseStart, rangeEnd: baseEnd - 1, annotations }
    };
  };

  if (strongBody && volumeSpike && lastCandle.close > resistance + atr * 0.05 && notTooExtended) {
    return build('LONG', resistance);
  }
  if (strongBody && volumeSpike && lastCandle.close < support - atr * 0.05 && notTooExtended) {
    return build('SHORT', support);
  }

  return null;
}

// ----------------------
// HEAD & SHOULDERS
// ----------------------

function detectHeadAndShoulders(candles, stage1, timeframe) {
  const lookback = LOOKBACK_BY_TF[String(timeframe).toLowerCase()] ?? 5;
  const swings = findSwings(candles, lookback);
  const highs = swings.filter(s => s.type === 'high').slice(-6);
  const lows = swings.filter(s => s.type === 'low').slice(-8);
  const atr = calcATR(candles);
  const lastCandle = last(candles);
  if (highs.length < 3 || lows.length < 2 || !lastCandle || atr <= 0) return null;

  const leftShoulder = highs[highs.length - 3];
  const head = highs[highs.length - 2];
  const rightShoulder = highs[highs.length - 1];
  if (head.price <= leftShoulder.price || head.price <= rightShoulder.price) return null;

  const atrPct = atr / Math.max(lastCandle.close, 1e-9);
  const shoulderDiff = Math.abs(leftShoulder.price - rightShoulder.price) / Math.max(leftShoulder.price, 1e-9);
  const shoulderTolerance = clamp(atrPct * 1.4, 0.012, 0.045);
  if (shoulderDiff > shoulderTolerance) return null;

  const headProminence = head.price - Math.max(leftShoulder.price, rightShoulder.price);
  const minProminence = Math.max(atr * 0.55, head.price * 0.0035);
  if (headProminence < minProminence) return null;

  const leftSpan = head.index - leftShoulder.index;
  const rightSpan = rightShoulder.index - head.index;
  const minSpacing = minHeadShoulderSpacing(lookback);
  const temporalBalance = spacingBalance(leftSpan, rightSpan);
  if (leftSpan < minSpacing || rightSpan < minSpacing || temporalBalance < 0.55) return null;

  const leftValley = lows.filter(l => l.index > leftShoulder.index && l.index < head.index).at(-1);
  const rightValley = lows.filter(l => l.index > head.index && l.index < rightShoulder.index).at(0);
  if (!leftValley || !rightValley) return null;
  if (leftShoulder.index >= leftValley.index || leftValley.index >= head.index || head.index >= rightValley.index || rightValley.index >= rightShoulder.index) return null;
  if (leftShoulder.price - leftValley.price < atr * 0.55 || rightShoulder.price - rightValley.price < atr * 0.55) return null;

  const necklineLine = lineFromPoints(leftValley, rightValley);
  const neckline = lineValue(necklineLine, candles.length - 1);
  const necklineSlopePct = Math.abs(trendPct(necklineLine));
  if (necklineSlopePct > Math.max(0.08, atrPct * 6)) return null;
  const confirmed = lastCandle.close < neckline;
  const geometryQuality = clamp(
    (headProminence / Math.max(atr, 1e-9)) * 0.28 +
    (1 - shoulderDiff / Math.max(shoulderTolerance, 1e-9)) * 0.42 +
    temporalBalance * 0.18 +
    (confirmed ? 0.3 : 0.12),
    0,
    1
  );
  let confidence = confirmed ? 7.4 : 5.0;
  confidence += geometryQuality * 0.9;
  if (stage1?.trend === 'bullish') confidence += 0.8;
  const target = confirmed ? neckline - Math.abs(head.price - neckline) : null;
  const invalidation = rightShoulder.price + atr * 0.35;

  const annotations = [
    ...pointAnn(leftShoulder, '#fbbf24', 5, 'Ombro E'),
    ...pointAnn(head, '#ef4444', 6, 'Cabeca'),
    ...pointAnn(rightShoulder, '#fbbf24', 5, 'Ombro D'),
    lineAnn(lineFromPoints(leftShoulder, head), '#ef4444', '', 1),
    lineAnn(lineFromPoints(head, rightShoulder), '#ef4444', '', 1),
    lineAnn(necklineLine, '#fbbf24', '6,3', 1.5, 'Neckline'),
  ].filter(Boolean);

  const context = `Cabeca acima dos ombros, simetria de ${(shoulderDiff * 100).toFixed(2)}% e neckline baseada nos vales reais.`;
  return addClassification({
    name: 'Head & Shoulders (OCO)',
    type: 'reversal',
    direction: 'SHORT',
    confidence: clamp(confidence, 4, 9),
    confirmed,
    description: patternDescription('Head & Shoulders (OCO)', 'SHORT', confirmed, context, invalidation, target),
    details: { neckline, necklineLine, leftShoulder, leftValley, head, rightValley, rightShoulder, shoulderDiff, leftSpan, rightSpan, temporalBalance, headProminenceAtr: headProminence / atr, necklineSlopePct, target, invalidation, annotations }
  }, 'head_shoulders', geometryQuality);
}

function detectInverseHeadAndShoulders(candles, stage1, timeframe) {
  const lookback = LOOKBACK_BY_TF[String(timeframe).toLowerCase()] ?? 5;
  const swings = findSwings(candles, lookback);
  const lows = swings.filter(s => s.type === 'low').slice(-6);
  const highs = swings.filter(s => s.type === 'high').slice(-8);
  const atr = calcATR(candles);
  const lastCandle = last(candles);
  if (lows.length < 3 || highs.length < 2 || !lastCandle || atr <= 0) return null;

  const leftShoulder = lows[lows.length - 3];
  const head = lows[lows.length - 2];
  const rightShoulder = lows[lows.length - 1];
  if (head.price >= leftShoulder.price || head.price >= rightShoulder.price) return null;

  const atrPct = atr / Math.max(lastCandle.close, 1e-9);
  const shoulderDiff = Math.abs(leftShoulder.price - rightShoulder.price) / Math.max(leftShoulder.price, 1e-9);
  const shoulderTolerance = clamp(atrPct * 1.4, 0.012, 0.045);
  if (shoulderDiff > shoulderTolerance) return null;

  const headProminence = Math.min(leftShoulder.price, rightShoulder.price) - head.price;
  const minProminence = Math.max(atr * 0.55, head.price * 0.0035);
  if (headProminence < minProminence) return null;

  const leftSpan = head.index - leftShoulder.index;
  const rightSpan = rightShoulder.index - head.index;
  const minSpacing = minHeadShoulderSpacing(lookback);
  const temporalBalance = spacingBalance(leftSpan, rightSpan);
  if (leftSpan < minSpacing || rightSpan < minSpacing || temporalBalance < 0.55) return null;

  const leftPeak = highs.filter(h => h.index > leftShoulder.index && h.index < head.index).at(-1);
  const rightPeak = highs.filter(h => h.index > head.index && h.index < rightShoulder.index).at(0);
  if (!leftPeak || !rightPeak) return null;
  if (leftShoulder.index >= leftPeak.index || leftPeak.index >= head.index || head.index >= rightPeak.index || rightPeak.index >= rightShoulder.index) return null;
  if (leftPeak.price - leftShoulder.price < atr * 0.55 || rightPeak.price - rightShoulder.price < atr * 0.55) return null;

  const necklineLine = lineFromPoints(leftPeak, rightPeak);
  const neckline = lineValue(necklineLine, candles.length - 1);
  const necklineSlopePct = Math.abs(trendPct(necklineLine));
  if (necklineSlopePct > Math.max(0.08, atrPct * 6)) return null;
  const confirmed = lastCandle.close > neckline;
  const geometryQuality = clamp(
    (headProminence / Math.max(atr, 1e-9)) * 0.28 +
    (1 - shoulderDiff / Math.max(shoulderTolerance, 1e-9)) * 0.42 +
    temporalBalance * 0.18 +
    (confirmed ? 0.3 : 0.12),
    0,
    1
  );
  let confidence = confirmed ? 7.4 : 5.0;
  confidence += geometryQuality * 0.9;
  if (stage1?.trend === 'bearish') confidence += 0.8;
  const target = confirmed ? neckline + Math.abs(neckline - head.price) : null;
  const invalidation = rightShoulder.price - atr * 0.35;

  const annotations = [
    ...pointAnn(leftShoulder, '#fbbf24', 5, 'Ombro E'),
    ...pointAnn(head, '#22c55e', 6, 'Cabeca'),
    ...pointAnn(rightShoulder, '#fbbf24', 5, 'Ombro D'),
    lineAnn(lineFromPoints(leftShoulder, head), '#22c55e', '', 1),
    lineAnn(lineFromPoints(head, rightShoulder), '#22c55e', '', 1),
    lineAnn(necklineLine, '#fbbf24', '6,3', 1.5, 'Neckline'),
  ].filter(Boolean);

  const context = `Cabeca abaixo dos ombros, simetria de ${(shoulderDiff * 100).toFixed(2)}% e neckline baseada nos topos reais.`;
  return addClassification({
    name: 'Inverse Head & Shoulders (OCOI)',
    type: 'reversal',
    direction: 'LONG',
    confidence: clamp(confidence, 4, 9),
    confirmed,
    description: patternDescription('Inverse Head & Shoulders (OCOI)', 'LONG', confirmed, context, invalidation, target),
    details: { neckline, necklineLine, leftShoulder, leftPeak, head, rightPeak, rightShoulder, shoulderDiff, leftSpan, rightSpan, temporalBalance, headProminenceAtr: headProminence / atr, necklineSlopePct, target, invalidation, annotations }
  }, 'head_shoulders', geometryQuality);
}

// ----------------------
// WEDGE
// ----------------------

function detectWedge(candles, stage1, timeframe) {
  const lookback = LOOKBACK_BY_TF[String(timeframe).toLowerCase()] ?? 5;
  const swings = findSwings(candles, lookback);
  const highs = swings.filter(s => s.type === 'high').slice(-5);
  const lows = swings.filter(s => s.type === 'low').slice(-5);
  const atr = calcATR(candles);
  const lastCandle = last(candles);
  if (highs.length < 3 || lows.length < 3 || !lastCandle || atr <= 0) return null;

  const highLine = lineFromPoints(highs[0], last(highs));
  const lowLine = lineFromPoints(lows[0], last(lows));
  if (!highLine || !lowLine) return null;

  const highSlopePct = trendPct(highLine);
  const lowSlopePct = trendPct(lowLine);
  const atrPct = atr / Math.max(lastCandle.close, 1e-9);
  const slopeThreshold = Math.max(0.0025, atrPct * 0.35);
  const firstGap = Math.abs(highs[0].price - lows[0].price);
  const lastGap = Math.abs(last(highs).price - last(lows).price);
  const converging = firstGap > atr && lastGap < firstGap * 0.88;
  const fit = (fitError(highs, highLine, atr) + fitError(lows, lowLine, atr)) / 2;

  if (!strictAntiCross(candles, highLine, 'high') || !strictAntiCross(candles, lowLine, 'low')) return null;
  if (!converging || fit > 1.7) return null;

  let result = null;
  if (highSlopePct > slopeThreshold && lowSlopePct > slopeThreshold && lowSlopePct > highSlopePct) {
    result = { name: 'Rising Wedge (Cunha Ascendente)', direction: 'SHORT' };
  } else if (highSlopePct < -slopeThreshold && lowSlopePct < -slopeThreshold && highSlopePct < lowSlopePct) {
    result = { name: 'Falling Wedge (Cunha Descendente)', direction: 'LONG' };
  }
  if (!result) return null;

  const resistance = lineValue(highLine, candles.length - 1);
  const support = lineValue(lowLine, candles.length - 1);
  const confirmed =
    (result.direction === 'LONG' && lastCandle.close > resistance) ||
    (result.direction === 'SHORT' && lastCandle.close < support);
  const targetDistance = Math.max(firstGap, atr * 2);
  const target = result.direction === 'LONG' ? lastCandle.close + targetDistance : lastCandle.close - targetDistance;
  const invalidation = result.direction === 'LONG' ? support : resistance;

  let confidence = 5.1 + (confirmed ? 2 : 0) + (1.7 - fit) * 0.35;
  if ((result.direction === 'LONG' && stage1?.trend === 'bearish') || (result.direction === 'SHORT' && stage1?.trend === 'bullish')) {
    confidence += 0.5;
  }

  const annotations = [
    lineAnn(highLine, '#ef4444'),
    lineAnn(lowLine, '#22c55e'),
    ...highs.flatMap(h => pointAnn(h, '#ef4444', 3)),
    ...lows.flatMap(l => pointAnn(l, '#22c55e', 3)),
  ];
  const context = `Cunha convergente com erro medio ${fit.toFixed(2)} ATR e rompimento estrutural ${confirmed ? 'presente' : 'ainda pendente'}.`;
  return {
    ...result,
    type: 'reversal',
    confidence: clamp(confidence, 4, 8.7),
    confirmed,
    description: patternDescription(result.name, result.direction, confirmed, context, invalidation, target),
    details: { highSlopePct, lowSlopePct, fitErrorAtr: fit, resistance, support, target, invalidation, highs, lows, annotations }
  };
}

// ----------------------
// CONFIDENCE BOOST
// ----------------------

function enhanceConfidence(pattern, stage1 = {}) {
  let confidence = pattern.confidence;
  const trend = stage1?.trend;

  if (pattern.type === 'continuation') {
    if ((pattern.direction === 'LONG' && trend === 'bullish') || (pattern.direction === 'SHORT' && trend === 'bearish')) {
      confidence += 0.7;
    }
    if ((pattern.direction === 'LONG' && trend === 'bearish') || (pattern.direction === 'SHORT' && trend === 'bullish')) {
      confidence -= 0.7;
    }
  }

  if (pattern.type === 'reversal') {
    if ((pattern.direction === 'LONG' && trend === 'bearish') || (pattern.direction === 'SHORT' && trend === 'bullish')) {
      confidence += 0.8;
    }
    if ((pattern.direction === 'LONG' && trend === 'bullish') || (pattern.direction === 'SHORT' && trend === 'bearish')) {
      confidence -= 0.4;
    }
  }

  return { ...pattern, confidence: clamp(confidence, 0, 10) };
}
