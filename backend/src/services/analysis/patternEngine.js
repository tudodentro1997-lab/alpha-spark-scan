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
    detectFlag(candles, stage1),
    detectDoubleTopBottom(candles, stage1, timeframe),
    detectBreakout(candles),
    detectHeadAndShoulders(candles, stage1, timeframe),
    detectInverseHeadAndShoulders(candles, stage1, timeframe),
    detectWedge(candles, stage1, timeframe),
  ].filter(Boolean);

  return patterns
    .map(p => enhanceConfidence(p, stage1))
    .sort((a, b) => b.confidence - a.confidence);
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

  const tolerance = clamp((atr / Math.max(lastCandle.close, 1e-9)) * 1.2, 0.006, 0.025);

  if (highs.length >= 2) {
    const p1 = highs[highs.length - 2];
    const p2 = highs[highs.length - 1];
    const separation = p2.index - p1.index;
    const diff = Math.abs(p1.price - p2.price) / Math.max(p1.price, 1e-9);
    if (separation >= lookback * 2 && diff <= tolerance) {
      const between = candles.slice(p1.index, p2.index + 1);
      const neckline = Math.min(...between.map(c => c.low));
      const confirmed = lastCandle.close < neckline;
      let confidence = confirmed ? 7.6 : 5.1;
      if (stage1?.trend === 'bullish') confidence += 0.7;
      const target = confirmed ? neckline - Math.abs(((p1.price + p2.price) / 2) - neckline) : null;
      const annotations = [
        ...pointAnn(p1, '#ef4444', 5, 'Topo 1'),
        ...pointAnn(p2, '#ef4444', 5, 'Topo 2'),
        { type: 'line', x1: p1.index, y1: p1.price, x2: p2.index, y2: p2.price, color: '#ef4444', dash: '6,3', width: 1.5 },
        hlineAnn(neckline, '#fbbf24', 'Neckline'),
      ];
      const context = `Dois topos separados por ${separation} candles, diferenca ${(diff * 100).toFixed(2)}% e neckline definido por fechamento.`;
      return {
        name: 'Double Top',
        type: 'reversal',
        direction: 'SHORT',
        confidence: clamp(confidence, 4, 8.9),
        confirmed,
        description: patternDescription('Double Top', 'SHORT', confirmed, context, p2.price + atr * 0.4, target),
        details: { neckline, diff, p1, p2, target, invalidation: p2.price + atr * 0.4, annotations }
      };
    }
  }

  if (lows.length >= 2) {
    const p1 = lows[lows.length - 2];
    const p2 = lows[lows.length - 1];
    const separation = p2.index - p1.index;
    const diff = Math.abs(p1.price - p2.price) / Math.max(p1.price, 1e-9);
    if (separation >= lookback * 2 && diff <= tolerance) {
      const between = candles.slice(p1.index, p2.index + 1);
      const neckline = Math.max(...between.map(c => c.high));
      const confirmed = lastCandle.close > neckline;
      let confidence = confirmed ? 7.6 : 5.1;
      if (stage1?.trend === 'bearish') confidence += 0.7;
      const target = confirmed ? neckline + Math.abs(neckline - ((p1.price + p2.price) / 2)) : null;
      const annotations = [
        ...pointAnn(p1, '#22c55e', 5, 'Fundo 1'),
        ...pointAnn(p2, '#22c55e', 5, 'Fundo 2'),
        { type: 'line', x1: p1.index, y1: p1.price, x2: p2.index, y2: p2.price, color: '#22c55e', dash: '6,3', width: 1.5 },
        hlineAnn(neckline, '#fbbf24', 'Neckline'),
      ];
      const context = `Dois fundos separados por ${separation} candles, diferenca ${(diff * 100).toFixed(2)}% e neckline definido por fechamento.`;
      return {
        name: 'Double Bottom',
        type: 'reversal',
        direction: 'LONG',
        confidence: clamp(confidence, 4, 8.9),
        confirmed,
        description: patternDescription('Double Bottom', 'LONG', confirmed, context, p2.price - atr * 0.4, target),
        details: { neckline, diff, p1, p2, target, invalidation: p2.price - atr * 0.4, annotations }
      };
    }
  }

  return null;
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

  const shoulderDiff = Math.abs(leftShoulder.price - rightShoulder.price) / Math.max(leftShoulder.price, 1e-9);
  if (shoulderDiff > 0.04) return null;

  const leftValley = lows.filter(l => l.index > leftShoulder.index && l.index < head.index).at(-1);
  const rightValley = lows.filter(l => l.index > head.index && l.index < rightShoulder.index).at(0);
  if (!leftValley || !rightValley) return null;

  const necklineLine = lineFromPoints(leftValley, rightValley);
  const neckline = lineValue(necklineLine, candles.length - 1);
  const confirmed = lastCandle.close < neckline;
  let confidence = confirmed ? 7.8 : 5.2;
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
  return {
    name: 'Head & Shoulders (OCO)',
    type: 'reversal',
    direction: 'SHORT',
    confidence: clamp(confidence, 4, 9),
    confirmed,
    description: patternDescription('Head & Shoulders (OCO)', 'SHORT', confirmed, context, invalidation, target),
    details: { neckline, necklineLine, leftShoulder, head, rightShoulder, shoulderDiff, target, invalidation, annotations }
  };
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

  const shoulderDiff = Math.abs(leftShoulder.price - rightShoulder.price) / Math.max(leftShoulder.price, 1e-9);
  if (shoulderDiff > 0.04) return null;

  const leftPeak = highs.filter(h => h.index > leftShoulder.index && h.index < head.index).at(-1);
  const rightPeak = highs.filter(h => h.index > head.index && h.index < rightShoulder.index).at(0);
  if (!leftPeak || !rightPeak) return null;

  const necklineLine = lineFromPoints(leftPeak, rightPeak);
  const neckline = lineValue(necklineLine, candles.length - 1);
  const confirmed = lastCandle.close > neckline;
  let confidence = confirmed ? 7.8 : 5.2;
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
  return {
    name: 'Inverse Head & Shoulders (OCOI)',
    type: 'reversal',
    direction: 'LONG',
    confidence: clamp(confidence, 4, 9),
    confirmed,
    description: patternDescription('Inverse Head & Shoulders (OCOI)', 'LONG', confirmed, context, invalidation, target),
    details: { neckline, necklineLine, leftShoulder, head, rightShoulder, shoulderDiff, target, invalidation, annotations }
  };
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
