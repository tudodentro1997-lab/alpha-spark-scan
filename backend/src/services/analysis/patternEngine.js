// backend/src/services/analysis/patternEngine.js

/**
 * Institutional Pattern Detection Engine
 * Focuses on High-Confluence setups using Price Action + SMC alignment
 */

const LOOKBACK_BY_TF = { '1m': 3, '5m': 4, '15m': 5, '1h': 5, '4h': 7, '1d': 10 };

export function detectPatterns(candles, stage1, timeframe = '1h') {
  if (!candles || candles.length < 30) return [];

  const patterns = [
    detectTriangle(candles, timeframe),
    detectFlag(candles, stage1),
    detectDoubleTopBottom(candles, stage1),
    detectBreakout(candles)
  ].filter(Boolean);

  return patterns
    .map(p => enhanceConfidence(p, stage1))
    .sort((a, b) => b.confidence - a.confidence);
}

// ----------------------
// UTILS
// ----------------------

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

// ----------------------
// TRIANGLE
// ----------------------
function detectTriangle(candles, timeframe) {
  const lookback = LOOKBACK_BY_TF[timeframe] ?? 5;
  const swings = findSwings(candles, lookback);

  const highs = swings.filter(s => s.type === 'high').slice(-5);
  const lows = swings.filter(s => s.type === 'low').slice(-5);

  if (highs.length < 3 || lows.length < 3) return null;

  const highTrendPct = (highs.at(-1).price - highs[0].price) / highs[0].price;
  const lowTrendPct = (lows.at(-1).price - lows[0].price) / lows[0].price;

  let result = null;

  // Ascending: flat top (< 0.5%) and rising bottom
  if (Math.abs(highTrendPct) < 0.005 && lowTrendPct > 0.005) {
    result = { name: 'Ascending Triangle', direction: 'LONG' };
  }
  // Descending: flat bottom (< 0.5%) and falling top
  else if (Math.abs(lowTrendPct) < 0.005 && highTrendPct < -0.005) {
    result = { name: 'Descending Triangle', direction: 'SHORT' };
  }
  // Symmetrical: both converging
  else if (highTrendPct < -0.005 && lowTrendPct > 0.005) {
    result = { name: 'Symmetrical Triangle', direction: 'NEUTRAL' };
  }

  if (!result) return null;

  // Breakout detection for triangles
  const last = candles.at(-1);
  const resistance = Math.max(...highs.map(h => h.price));
  const support = Math.min(...lows.map(l => l.price));
  
  let confirmed = false;
  if (result.direction === 'LONG' && last.close > resistance) confirmed = true;
  if (result.direction === 'SHORT' && last.close < support) confirmed = true;

  return {
    ...result,
    type: 'continuation',
    confidence: confirmed ? 8 : 6,
    confirmed,
    details: { highTrendPct, lowTrendPct }
  };
}

// ----------------------
// FLAG
// ----------------------
function detectFlag(candles, stage1) {
  const split = Math.floor(candles.length * 0.6);
  const impulse = candles.slice(0, split);
  const consolidation = candles.slice(split);

  const move = impulse.at(-1).close - impulse[0].close;
  const impulseRange = Math.max(...impulse.map(c => c.high)) - Math.min(...impulse.map(c => c.low));
  
  const strongImpulse = Math.abs(move) / impulseRange > 0.5;
  if (!strongImpulse) return null;

  const direction = move > 0 ? 'LONG' : 'SHORT';
  const consolidationHigh = Math.max(...consolidation.map(c => c.high));
  const consolidationLow = Math.min(...consolidation.map(c => c.low));
  
  const last = candles.at(-1);
  const confirmed = direction === 'LONG' ? last.close > consolidationHigh : last.close < consolidationLow;

  let confidence = confirmed ? 8 : 6;

  // Context adjustment
  if ((direction === 'LONG' && stage1.trend === 'bearish') || 
      (direction === 'SHORT' && stage1.trend === 'bullish')) {
    confidence -= 2;
  }

  return {
    name: direction === 'LONG' ? 'Bull Flag' : 'Bear Flag',
    type: 'continuation',
    direction,
    confidence,
    confirmed,
    details: { move, consolidationHigh, consolidationLow }
  };
}

// ----------------------
// DOUBLE TOP / BOTTOM
// ----------------------
function detectDoubleTopBottom(candles, stage1) {
  const swings = findSwings(candles, 5);
  const highs = swings.filter(s => s.type === 'high').slice(-2);
  const lows = swings.filter(s => s.type === 'low').slice(-2);

  // Double Top
  if (highs.length === 2) {
    const diff = Math.abs(highs[0].price - highs[1].price) / highs[0].price;
    if (diff < 0.015) {
      const neckline = Math.min(...candles.slice(highs[0].index, highs[1].index).map(c => c.low));
      const last = candles.at(-1);
      const confirmed = last.close < neckline;

      let confidence = confirmed ? 8.5 : 5;
      if (stage1.trend !== 'bullish') confidence -= 1.5;

      return {
        name: 'Double Top',
        type: 'reversal',
        direction: 'SHORT',
        confidence,
        confirmed,
        details: { neckline, diff }
      };
    }
  }

  // Double Bottom
  if (lows.length === 2) {
    const diff = Math.abs(lows[0].price - lows[1].price) / lows[0].price;
    if (diff < 0.015) {
      const neckline = Math.max(...candles.slice(lows[0].index, lows[1].index).map(c => c.high));
      const last = candles.at(-1);
      const confirmed = last.close > neckline;

      let confidence = confirmed ? 8.5 : 5;
      if (stage1.trend !== 'bearish') confidence -= 1.5;

      return {
        name: 'Double Bottom',
        type: 'reversal',
        direction: 'LONG',
        confidence,
        confirmed,
        details: { neckline, diff }
      };
    }
  }

  return null;
}

// ----------------------
// BREAKOUT
// ----------------------
function detectBreakout(candles) {
  const recent = candles.slice(-10);
  const resistance = Math.max(...recent.slice(0, -1).map(c => c.high));
  const support = Math.min(...recent.slice(0, -1).map(c => c.low));
  
  const last = candles.at(-1);
  const avgVolume = recent.reduce((a, c) => a + c.volume, 0) / recent.length;

  const body = Math.abs(last.close - last.open);
  const range = last.high - last.low;
  
  const strongBody = body / (range || 1) > 0.6;
  const volumeSpike = last.volume > avgVolume * 1.5;

  if (last.close > resistance && volumeSpike && strongBody) {
    return {
      name: 'Breakout Up',
      type: 'continuation',
      direction: 'LONG',
      confidence: 8.5,
      confirmed: true,
      details: { resistance }
    };
  }

  if (last.close < support && volumeSpike && strongBody) {
    return {
      name: 'Breakout Down',
      type: 'continuation',
      direction: 'SHORT',
      confidence: 8.5,
      confirmed: true,
      details: { support }
    };
  }

  return null;
}

// ----------------------
// CONFIDENCE BOOST
// ----------------------
function enhanceConfidence(pattern, stage1) {
  let confidence = pattern.confidence;

  if ((pattern.direction === 'LONG' && stage1.trend === 'bullish') || 
      (pattern.direction === 'SHORT' && stage1.trend === 'bearish')) {
    confidence += 1;
  }

  return { ...pattern, confidence: Math.min(10, confidence) };
}
