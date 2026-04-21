/**
 * Multi-Timeframe Reversal Confluence Engine
 * Analisa a convergência de sinais em diferentes tempos gráficos.
 */

export function getMultiTFReversalConfluence(tf5m, tf15m, tf1h, tf4h, tf1d) {
  if (!tf1h || tf1h.length < 15) return { score: 0, reasons: [] };

  let score = 0;
  const reasons = [];

  // 1. TF Alto (4h/1d): Zona de Valor Institucional
  const in4hSupport = tf4h && tf4h.length > 20 ? isNearKeyLevel(tf4h) : false;
  const in1dSupport = tf1d && tf1d.length > 20 ? isNearKeyLevel(tf1d) : false;
  
  if (in1dSupport) { 
    score += 30; 
    reasons.push('zona_histórica_diária'); 
  } else if (in4hSupport) { 
    score += 20; 
    reasons.push('zona_suporte_4h'); 
  }

  // 2. TF Médio (1h): Mudança de Caráter (ChoCH)
  const choch1h = detectChoCH(tf1h);
  if (choch1h) { 
    score += 25; 
    reasons.push('choch_confirmado_1h'); 
  }

  // 3. TF Médio (1h): Padrões de Candle de Reversão
  const pattern1h = detectReversalCandle(tf1h);
  if (pattern1h) { 
    score += 20; 
    reasons.push(`padrão_${pattern1h}_1h`); 
  }

  // 4. TF Baixo (15m): Inversão de Momentum
  const momentum15m = tf15m && tf15m.length > 6 ? isMomentumShifting(tf15m) : false;
  if (momentum15m) { 
    score += 15; 
    reasons.push('inversão_momentum_15m'); 
  }

  // Bônus: Confluência Tripla (Zonas + Estrutura + Momentum)
  if ((in4hSupport || in1dSupport) && choch1h && momentum15m) {
    score += 10;
    reasons.push('confluência_tripla_sniper');
  }

  return { score: Math.min(score, 100), reasons };
}

/**
 * Verifica proximidade de níveis chave (Swing Points)
 */
function isNearKeyLevel(candles, tolerance = 0.005) {
  const closes = candles.map(c => c.close);
  const current = closes[closes.length - 1];
  const highs = candles.slice(-50).map(c => c.high);
  const lows = candles.slice(-50).map(c => c.low);
  
  const keyHighs = findSwingPoints(highs, 'high');
  const keyLows = findSwingPoints(lows, 'low');
  const allLevels = [...keyHighs, ...keyLows];

  return allLevels.some(level =>
    Math.abs(current - level) / (level || 1) < tolerance
  );
}

/**
 * Identifica pontos de inflexão (Swing Points)
 */
function findSwingPoints(values, type) {
  const points = [];
  for (let i = 2; i < values.length - 2; i++) {
    if (type === 'high' &&
        values[i] > values[i-1] && values[i] > values[i-2] &&
        values[i] > values[i+1] && values[i] > values[i+2]) {
      points.push(values[i]);
    }
    if (type === 'low' &&
        values[i] < values[i-1] && values[i] < values[i-2] &&
        values[i] < values[i+1] && values[i] < values[i+2]) {
      points.push(values[i]);
    }
  }
  return points;
}

/**
 * Detecção de Mudança de Caráter (ChoCH)
 */
function detectChoCH(candles) {
  if (candles.length < 15) return false;
  const lows = candles.slice(-15).map(c => c.low);
  const highs = candles.slice(-15).map(c => c.high);

  const recentLow = lows[lows.length - 1];
  const prevLow = Math.min(...lows.slice(-6, -1));
  const prevLowest = Math.min(...lows.slice(-12, -6));

  if (prevLow < prevLowest && recentLow > prevLow) return true; // Bullish ChoCH

  const recentHigh = highs[highs.length - 1];
  const prevHigh = Math.max(...highs.slice(-6, -1));
  const prevHighest = Math.max(...highs.slice(-12, -6));

  if (prevHigh > prevHighest && recentHigh < prevHigh) return true; // Bearish ChoCH

  return false;
}

/**
 * Identifica padrões clássicos de reversão em candles
 */
function detectReversalCandle(candles) {
  const c = candles[candles.length - 1];
  const range = c.high - c.low || 0.0001;
  
  const body = Math.abs(c.close - c.open);
  const lowerWick = Math.min(c.open, c.close) - c.low;
  const upperWick = c.high - Math.max(c.open, c.close);

  // Hammer / Pinbar Bullish
  if (body < range * 0.3 && lowerWick > range * 0.6) return 'hammer';

  // Shooting Star / Pinbar Bearish
  if (body < range * 0.3 && upperWick > range * 0.6) return 'shooting_star';

  // Engolfing
  const prev = candles[candles.length - 2];
  if (prev) {
    if (c.close > c.open && prev.close < prev.open &&
        c.close > prev.open && c.open < prev.close) return 'bullish_engulfing';

    if (c.close < c.open && prev.close > prev.open &&
        c.close < prev.open && c.open > prev.close) return 'bearish_engulfing';
  }

  return null;
}

/**
 * Verifica se o momentum está mudando de direção
 */
function isMomentumShifting(candles) {
  if (candles.length < 6) return false;
  const closes = candles.slice(-6).map(c => c.close);
  
  const wasDown = closes[0] > closes[2];
  const turningUp = closes[3] < closes[4] && closes[4] < closes[5];
  
  const wasUp = closes[0] < closes[2];
  const turningDown = closes[3] > closes[4] && closes[4] > closes[5];
  
  return (wasDown && turningUp) || (wasUp && turningDown);
}
