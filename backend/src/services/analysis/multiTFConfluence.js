/**
 * Multi-Timeframe Reversal Confluence Engine.
 * Every evidence item is direction-specific so a top cannot increase LONG
 * confidence and a bottom cannot increase SHORT confidence.
 */

export function getMultiTFReversalConfluence(tf5m, tf15m, tf1h, tf4h, tf1d) {
  if (!tf1h || tf1h.length < 15) {
    return { score: 0, longScore: 0, shortScore: 0, direction: 'NEUTRAL', reasons: [] };
  }

  const scoreDirection = (direction) => {
    let score = 0;
    const reasons = [];
    const in4hZone = tf4h && tf4h.length > 20 ? isNearKeyLevel(tf4h, direction) : false;
    const in1dZone = tf1d && tf1d.length > 20 ? isNearKeyLevel(tf1d, direction) : false;
    const choch1h = detectChoCH(tf1h) === direction;
    const pattern1h = detectReversalCandle(tf1h);
    const candleAligned = pattern1h?.direction === direction;
    const momentum15m = tf15m && tf15m.length > 6 ? isMomentumShifting(tf15m) === direction : false;

    if (in1dZone) {
      score += 30;
      reasons.push(direction === 'LONG' ? 'zona_suporte_diaria' : 'zona_resistencia_diaria');
    } else if (in4hZone) {
      score += 20;
      reasons.push(direction === 'LONG' ? 'zona_suporte_4h' : 'zona_resistencia_4h');
    }
    if (choch1h) {
      score += 25;
      reasons.push(`choch_${direction.toLowerCase()}_1h`);
    }
    if (candleAligned) {
      score += 20;
      reasons.push(`padrao_${pattern1h.name}_1h`);
    }
    if (momentum15m) {
      score += 15;
      reasons.push(`mudanca_momentum_${direction.toLowerCase()}_15m`);
    }
    if ((in4hZone || in1dZone) && choch1h && momentum15m) {
      score += 10;
      reasons.push('confluencia_tripla');
    }
    return { score: Math.min(score, 100), reasons };
  };

  const long = scoreDirection('LONG');
  const short = scoreDirection('SHORT');
  const direction = long.score > short.score ? 'LONG' : short.score > long.score ? 'SHORT' : 'NEUTRAL';
  const selected = direction === 'LONG' ? long : direction === 'SHORT' ? short : { score: 0, reasons: [] };

  return {
    score: selected.score,
    longScore: long.score,
    shortScore: short.score,
    direction,
    reasons: selected.reasons
  };
}

function isNearKeyLevel(candles, direction, tolerance = 0.005) {
  const closes = candles.map(c => c.close);
  const current = closes[closes.length - 1];
  const highs = candles.slice(-50).map(c => c.high);
  const lows = candles.slice(-50).map(c => c.low);
  const keyHighs = findSwingPoints(highs, 'high');
  const keyLows = findSwingPoints(lows, 'low');
  const levels = direction === 'LONG' ? keyLows : keyHighs;

  return levels.some(level => Math.abs(current - level) / (level || 1) < tolerance);
}

function findSwingPoints(values, type) {
  const points = [];
  for (let i = 2; i < values.length - 2; i += 1) {
    if (type === 'high' &&
        values[i] > values[i - 1] && values[i] > values[i - 2] &&
        values[i] > values[i + 1] && values[i] > values[i + 2]) {
      points.push(values[i]);
    }
    if (type === 'low' &&
        values[i] < values[i - 1] && values[i] < values[i - 2] &&
        values[i] < values[i + 1] && values[i] < values[i + 2]) {
      points.push(values[i]);
    }
  }
  return points;
}

function detectChoCH(candles) {
  if (candles.length < 15) return 'NEUTRAL';
  const lows = candles.slice(-15).map(c => c.low);
  const highs = candles.slice(-15).map(c => c.high);
  const recentLow = lows[lows.length - 1];
  const prevLow = Math.min(...lows.slice(-6, -1));
  const prevLowest = Math.min(...lows.slice(-12, -6));
  if (prevLow < prevLowest && recentLow > prevLow) return 'LONG';

  const recentHigh = highs[highs.length - 1];
  const prevHigh = Math.max(...highs.slice(-6, -1));
  const prevHighest = Math.max(...highs.slice(-12, -6));
  if (prevHigh > prevHighest && recentHigh < prevHigh) return 'SHORT';
  return 'NEUTRAL';
}

function detectReversalCandle(candles) {
  const current = candles[candles.length - 1];
  const range = current.high - current.low || 0.0001;
  const body = Math.abs(current.close - current.open);
  const lowerWick = Math.min(current.open, current.close) - current.low;
  const upperWick = current.high - Math.max(current.open, current.close);
  if (body < range * 0.3 && lowerWick > range * 0.6) return { name: 'hammer', direction: 'LONG' };
  if (body < range * 0.3 && upperWick > range * 0.6) return { name: 'shooting_star', direction: 'SHORT' };

  const previous = candles[candles.length - 2];
  if (previous) {
    if (current.close > current.open && previous.close < previous.open &&
        current.close > previous.open && current.open < previous.close) {
      return { name: 'bullish_engulfing', direction: 'LONG' };
    }
    if (current.close < current.open && previous.close > previous.open &&
        current.close < previous.open && current.open > previous.close) {
      return { name: 'bearish_engulfing', direction: 'SHORT' };
    }
  }
  return null;
}

function isMomentumShifting(candles) {
  if (candles.length < 6) return 'NEUTRAL';
  const closes = candles.slice(-6).map(c => c.close);
  const wasDown = closes[0] > closes[2];
  const turningUp = closes[3] < closes[4] && closes[4] < closes[5];
  const wasUp = closes[0] < closes[2];
  const turningDown = closes[3] > closes[4] && closes[4] > closes[5];
  if (wasDown && turningUp) return 'LONG';
  if (wasUp && turningDown) return 'SHORT';
  return 'NEUTRAL';
}
