import { SMART_MONEY_CONFIG as CONFIG } from '../../config/smartMoneyConfig.js';
import { fp } from '../../utils/formatter.js';
import { initTrade } from '../lifecycle/tradeLifecycle.js';
import { detectPatterns as runPatternEngine } from './patternEngine.js';

// ─── ATR ─────────────────────────────────────────────────────
// Average True Range — mede volatilidade real do ativo
function calculateATR(candles, period = 14) {
  if (!candles || candles.length < period + 1) return 0;

  const trs = candles.slice(1).map((c, i) => {
    const prev = candles[i];
    return Math.max(
      c.high - c.low,
      Math.abs(c.high - prev.close),
      Math.abs(c.low  - prev.close)
    );
  });

  return trs.slice(-period).reduce((sum, tr) => sum + tr, 0) / period;
}

/**
 * Stage 1 — Market Context (Multi-Timeframe)
 * Detects Swings, BOS and CHoCH
 */
export function detectStructure(klines, timeframe) {
  const defaultStruct = { trend: 'ranging', structure: 'mixed', lastBOS: null, lastCHoCH: null };
  if (!klines || klines.length < 20) return defaultStruct;

  const swings = findSwings(klines, 5);
  if (swings.highs.length < 2 || swings.lows.length < 2) {
    return { trend: 'ranging', structure: 'mixed', lastBOS: null, lastCHoCH: null };
  }

  const lastHigh = swings.highs[swings.highs.length - 1];
  const prevHigh = swings.highs[swings.highs.length - 2];
  const lastLow = swings.lows[swings.lows.length - 1];
  const prevLow = swings.lows[swings.lows.length - 2];

  let trend = 'ranging';
  let structure = 'mixed';

  if (lastHigh.price > prevHigh.price && lastLow.price > prevLow.price) {
    trend = 'bullish';
    structure = 'HH_HL';
  } else if (lastHigh.price < prevHigh.price && lastLow.price < prevLow.price) {
    trend = 'bearish';
    structure = 'LH_LL';
  }

  // Lógica de BOS (Break of Structure)
  const lastClose = klines[klines.length - 1].close;
  let lastBOS = null;

  if (trend === 'bullish' && lastClose > lastHigh.price) {
    lastBOS = { direction: 'bullish', price: lastHigh.price, candle_index: klines.length - 1 };
  } else if (trend === 'bearish' && lastClose < lastLow.price) {
    lastBOS = { direction: 'bearish', price: lastLow.price, candle_index: klines.length - 1 };
  }

  // Lógica de CHoCH (Change of Character)
  let lastCHoCH = null;
  const recentCloses = klines.slice(-CONFIG.bosConfirmation_candles).map(k => k.close);
  
  if (trend === 'bullish' && recentCloses.every(c => c < lastLow.price)) {
    const moveSize = (lastLow.price - lastClose) / lastLow.price;
    if (moveSize >= CONFIG.choch_minSwing) {
      lastCHoCH = { direction: 'bearish', price: lastLow.price, candle_index: klines.length - 1 };
    }
  } else if (trend === 'bearish' && recentCloses.every(c => c > lastHigh.price)) {
    const moveSize = (lastClose - lastHigh.price) / lastHigh.price;
    if (moveSize >= CONFIG.choch_minSwing) {
      lastCHoCH = { direction: 'bullish', price: lastHigh.price, candle_index: klines.length - 1 };
    }
  }

  return { trend, structure, lastBOS, lastCHoCH };
}

function findSwings(klines, lookback = 5) {
  const highs = [];
  const lows = [];

  for (let i = lookback; i < klines.length - lookback; i++) {
    const currentHigh = klines[i].high;
    const currentLow = klines[i].low;

    let isHigh = true;
    let isLow = true;

    for (let j = 1; j <= lookback; j++) {
      if (klines[i - j].high >= currentHigh || klines[i + j].high > currentHigh) isHigh = false;
      if (klines[i - j].low <= currentLow || klines[i + j].low < currentLow) isLow = false;
    }

    if (isHigh) highs.push({ price: currentHigh, index: i });
    if (isLow) lows.push({ price: currentLow, index: i });
  }

  return { highs, lows };
}

/**
 * Stage 2 — Liquidity Engine
 */
export function detectLiquidity(klines) {
  if (!klines || klines.length < 100) return null;

  const lookback = klines.slice(-100);
  const currentPrice = klines[klines.length - 1].close;
  const liquidityZones = [];

  const highs = lookback.map(k => k.high);
  const lows = lookback.map(k => k.low);

  const findEqualLevels = (prices, type) => {
    const zones = [];
    const usedIndices = new Set();

    for (let i = 0; i < prices.length; i++) {
      if (usedIndices.has(i)) continue;
      
      const price = prices[i];
      const matches = [i];
      
      for (let j = i + 1; j < prices.length; j++) {
        const diff = Math.abs(prices[j] - price) / price;
        if (diff <= CONFIG.equalLevel_tolerance) {
          matches.push(j);
          usedIndices.add(j);
        }
      }

      if (matches.length >= 2) {
        const strength = matches.length >= 4 ? 'HIGH' : matches.length >= 3 ? 'MEDIUM' : 'LOW';
        zones.push({
          price,
          type,
          strength,
          touches: matches.length,
          tested: false
        });
      }
    }
    return zones;
  };

  const highZones = findEqualLevels(highs, 'high_liq');
  const lowZones = findEqualLevels(lows, 'low_liq');
  liquidityZones.push(...highZones, ...lowZones);

  const lastCandle = klines[klines.length - 1];
  const body = Math.abs(lastCandle.close - lastCandle.open) || 0.0001;
  const upperWick = lastCandle.high - Math.max(lastCandle.close, lastCandle.open);
  const lowerWick = Math.min(lastCandle.close, lastCandle.open) - lastCandle.low;
  
  const volumes = klines.slice(-CONFIG.volumeMA_period).map(k => k.volume);
  const avgVol = volumes.reduce((a, b) => a + b, 0) / volumes.length;

  let stopHuntDetected = false;
  const wickRatio = Math.max(upperWick, lowerWick) / body;
  const volMultiplier = lastCandle.volume / avgVol;

  if (wickRatio >= CONFIG.stopHunt_wickRatio && volMultiplier >= CONFIG.stopHunt_volumeMultiplier) {
    const pierced = liquidityZones.some(z => 
      (z.type === 'high_liq' && lastCandle.high > z.price) || 
      (z.type === 'low_liq' && lastCandle.low < z.price)
    );
    if (pierced) stopHuntDetected = true;
  }

  const highZonesAbove = highZones.filter(z => z.price > currentPrice).map(z => z.price);
  const lowZonesBelow = lowZones.filter(z => z.price < currentPrice).map(z => z.price);

  const nearestLiquidityAbove = highZonesAbove.length > 0 ? Math.min(...highZonesAbove) : currentPrice * 1.05;
  const nearestLiquidityBelow = lowZonesBelow.length > 0 ? Math.max(...lowZonesBelow) : currentPrice * 0.95;

  return {
    liquidityZones,
    stopHuntDetected,
    stopHuntCandle: stopHuntDetected ? klines.length - 1 : null,
    nearestLiquidityAbove,
    nearestLiquidityBelow
  };
}

/**
 * Stage 3 — Smart Money Zones (Order Block & FVG)
 */
export function detectSmartMoneyZones(klines) {
  const lookbackCount = Math.min(klines.length, CONFIG.ob_lookback);
  const lookback = klines.slice(-lookbackCount);
  const orderBlocks = [];
  const fairValueGaps = [];

  const volumes = klines.slice(-CONFIG.volumeMA_period).map(k => k.volume);
  const avgVol = volumes.reduce((a, b) => a + b, 0) / volumes.length;

  for (let i = 1; i < lookback.length - 3; i++) {
    const candle = lookback[i];
    const nextThree = lookback.slice(i + 1, i + 4);
    
    if (candle.close < candle.open) {
      const isImpulsive = nextThree.every(c => c.close > c.open && (Math.abs(c.close - c.open) / (c.high - c.low)) > 0.6);
      const volumeScore = candle.volume / avgVol;
      
      if (isImpulsive && volumeScore >= 1.3) {
        orderBlocks.push({
          type: 'bullish',
          top: candle.high,
          bottom: candle.low,
          midpoint: (candle.high + candle.low) / 2,
          status: 'untested',
          age_candles: lookback.length - i,
          volume_score: volumeScore
        });
      }
    }
    
    if (candle.close > candle.open) {
      const isImpulsive = nextThree.every(c => c.close < c.open && (Math.abs(c.close - c.open) / (c.high - c.low)) > 0.6);
      const volumeScore = candle.volume / avgVol;
      
      if (isImpulsive && volumeScore >= 1.3) {
        orderBlocks.push({
          type: 'bearish',
          top: candle.high,
          bottom: candle.low,
          midpoint: (candle.high + candle.low) / 2,
          status: 'untested',
          age_candles: lookback.length - i,
          volume_score: volumeScore
        });
      }
    }
  }

  for (let i = 1; i < lookback.length - 1; i++) {
    const prev = lookback[i - 1];
    const curr = lookback[i];
    const next = lookback[i + 1];
    const price = curr.close;

    if (prev.high < next.low) {
      const size = (next.low - prev.high) / price;
      if (size >= CONFIG.fvg_minSize) {
        fairValueGaps.push({ type: 'bullish', top: next.low, bottom: prev.high, status: 'open' });
      }
    }
    if (prev.low > next.high) {
      const size = (prev.low - next.high) / price;
      if (size >= CONFIG.fvg_minSize) {
        fairValueGaps.push({ type: 'bearish', top: prev.low, bottom: next.high, status: 'open' });
      }
    }
  }

  return { orderBlocks, fairValueGaps };
}

/**
 * Stage 4 — Derivatives & Volume Confirmation
 */
export function detectDerivativesAndVolume(klines, ticker, derivatives) {
  const lastCandle = klines[klines.length - 1];
  const prevCandle = klines[klines.length - 2];
  const volumes = klines.slice(-CONFIG.volumeMA_period).map(k => k.volume);
  const avgVol = volumes.reduce((a, b) => a + b, 0) / volumes.length;

  let volumeStrength = 'WEAK';
  if (lastCandle.volume >= 1.5 * avgVol) volumeStrength = 'STRONG';
  else if (lastCandle.volume >= 1.0 * avgVol) volumeStrength = 'NORMAL';

  let oiConfirmation = 'NEUTRAL';
  let oiChange_pct = 0;
  let derivativesScore = 0;

  if (derivatives && derivatives.openInterest && derivatives.openInterest !== "indisponível") {
    oiChange_pct = derivatives.oiChange24h || 0; 
    const priceChange = (lastCandle.close - prevCandle.close) / prevCandle.close;

    if (priceChange > 0 && oiChange_pct > 1) {
      oiConfirmation = 'BULLISH_REAL';
      derivativesScore += 2;
    } else if (priceChange < 0 && oiChange_pct > 1) {
      oiConfirmation = 'BEARISH_REAL';
      derivativesScore += 2;
    }
  }

  let fundingRisk = 'NEUTRAL';
  const fundingRate = typeof derivatives?.fundingRate === 'number' ? derivatives.fundingRate : 0.0001;
  
  if (fundingRate > CONFIG.fundingRate_high) {
    fundingRisk = 'HIGH_DUMP_RISK';
    derivativesScore -= 1;
  } else if (fundingRate < CONFIG.fundingRate_low) {
    fundingRisk = 'HIGH_SQUEEZE_RISK';
    derivativesScore -= 1;
  }

  if (volumeStrength === 'STRONG') derivativesScore += 2;
  else if (volumeStrength === 'NORMAL') derivativesScore += 1;

  return {
    oiConfirmation,
    oiChange_pct,
    fundingRate,
    fundingRisk,
    volumeStrength,
    derivativesScore: Math.max(0, derivativesScore)
  };
}

/**
 * Stage 5 — Pattern Engine (Complementary)
 */
export function detectPatterns(klines, structure, timeframe = '1h') {
  const patternResults = runPatternEngine(klines, structure, timeframe);
  const dominantPattern = patternResults[0] ?? null;

  let score = 0;
  if (dominantPattern?.confirmed) {
    if (dominantPattern.direction === 'LONG' && structure.trend === 'bullish') score = 1;
    if (dominantPattern.direction === 'SHORT' && structure.trend === 'bearish') score = 1;
  }

  return { 
    patterns: patternResults,
    dominantPattern,
    score 
  };
}

/**
 * Final Score Calculation (0-10) — Institutional Weighted Model
 */
export function calculateFinalScore(stages, klines) {
  const { stage1, stage2, stage3, stage4, stage5 } = stages;
  const last = klines[klines.length - 1];
  const volumes = klines.slice(-20).map(k => k.volume);
  const avgVol = volumes.reduce((a, b) => a + b, 0) / 20;

  let score = 0;

  if (stage1.trend !== 'ranging') score += 2;
  if (stage1.lastBOS || stage1.lastCHoCH) score += 1;

  const hasOB = stage3.orderBlocks.length > 0;
  const hasFVG = stage3.fairValueGaps.length > 0;
  if (hasOB || hasFVG) score += 2;
  if (stage2.stopHuntDetected) score += 1;

  const pattern = stage5?.dominantPattern;
  if (pattern?.confirmed) score += 2;
  else if (pattern) score += 1;

  const volumeStrong = last.volume > avgVol * 1.3;
  if (volumeStrong) score += 1;
  if (stage4.oiConfirmation.includes('REAL')) score += 1;

  if (pattern && pattern.direction !== (stage1.trend === 'bearish' ? 'SHORT' : 'LONG')) {
    score -= 2;
  }

  return Math.max(0, Math.min(10, score));
}

/**
 * AI Mode (Auto Decision Engine) — Institutional Desk Refined
 */
export function getAiSignal(klines, score, stages, timeframe = '1h') {
  const { stage1, stage2, stage3, stage4, stage5 } = stages;
  const lastPrice = klines[klines.length - 1].close;
  const pattern = stage5?.dominantPattern || null;

  let direction = stage1.trend === 'bearish' ? 'SHORT' : 'LONG';
  let signal = score >= 6 ? direction : 'NO_TRADE';
  let reason = '';

  let entry = lastPrice;
  const nearestOB = stage3.orderBlocks.at(-1);
  const avgVol = klines.slice(-20).reduce((a, b) => a + b.volume, 0) / 20;
  const volumeStrong = klines[klines.length - 1].volume > avgVol * 1.3;

  if (pattern?.confirmed && volumeStrong) {
    entry = lastPrice;
  } else if (nearestOB && Math.abs(lastPrice - nearestOB.midpoint) / lastPrice < 0.01) {
    entry = nearestOB.midpoint;
  }

  const atr = calculateATR(klines, 14);
  const buffer = atr * 0.25;
  const recent = klines.slice(-20);
  
  let stopLoss = 0;
  if (direction === 'LONG') {
    const obSL = nearestOB?.bottom || 0;
    const swingSL = Math.min(...recent.map(k => k.low));
    const patternSL = pattern?.details?.consolidationLow || pattern?.details?.support || 0;
    
    const validAnchors = [obSL, swingSL, patternSL].filter(a => a > 0 && a < entry);
    const structuralSL = validAnchors.length > 0 ? Math.max(...validAnchors) : entry * 0.97;
    stopLoss = structuralSL - buffer;
  } else {
    const obSL = nearestOB?.top || 0;
    const swingSL = Math.max(...recent.map(k => k.high));
    const patternSL = pattern?.details?.consolidationHigh || pattern?.details?.resistance || 0;
    
    const validAnchors = [obSL, swingSL, patternSL].filter(a => a > entry);
    const structuralSL = validAnchors.length > 0 ? Math.min(...validAnchors) : entry * 1.03;
    stopLoss = structuralSL + buffer;
  }

  // --- TAKE PROFIT EM CAMADAS (Dinâmico & Estrutural) ---
  const rewardRange = Math.abs(entry - stopLoss);
  let takeProfit1 = 0, takeProfit2 = 0, takeProfit3 = 0;

  const internalHighs = recent.map(k => k.high).filter(h => h > entry && h < entry + (atr * 3));
  const internalLows = recent.map(k => k.low).filter(l => l < entry && l > entry - (atr * 3));
  const nearestInternalHigh = internalHighs.length > 0 ? Math.min(...internalHighs) : entry + (atr * 1);
  const nearestInternalLow = internalLows.length > 0 ? Math.max(...internalLows) : entry - (atr * 1);

  if (direction === 'LONG') {
    const extLiq = stage2.nearestLiquidityAbove;
    takeProfit1 = Math.min(nearestInternalHigh, entry + (atr * 1));
    takeProfit2 = extLiq > entry ? extLiq : entry + (rewardRange * 2.5);
    takeProfit3 = takeProfit2 + (atr * 2);
  } else {
    const extLiq = stage2.nearestLiquidityBelow;
    takeProfit1 = Math.max(nearestInternalLow, entry - (atr * 1));
    takeProfit2 = (extLiq > 0 && extLiq < entry) ? extLiq : entry - (rewardRange * 2.5);
    takeProfit3 = takeProfit2 - (atr * 2);
  }

  // --- PROBABILIDADE CALIBRADA ---
  let probability = 45 + (score * 5);
  if (pattern?.confirmed) probability += 5;
  if (stage1.trend !== 'ranging') probability += 5;
  if (pattern && pattern.direction !== direction) probability -= 10;
  
  const probabilityClamped = Math.max(40, Math.min(95, probability));
  const risk = Math.abs(entry - stopLoss);
  const reward = Math.abs(takeProfit2 - entry);
  const riskRewardRatio = risk > 0 ? reward / risk : 0;

  if (signal !== 'NO_TRADE' && riskRewardRatio < 1.5) {
    signal = 'NO_TRADE';
    reason = `Sinal descartado pelo Gate de Qualidade: Risco/Retorno muito baixo (${riskRewardRatio.toFixed(2)} < 1.5).`;
  }

  let lifecycle = null;
  if (signal !== 'NO_TRADE') {
    try {
      lifecycle = initTrade({
        direction: signal,
        entry,
        stopLoss,
        takeProfits: [takeProfit1, takeProfit2, takeProfit3].filter(v => v > 0),
        tpSource: 'structural'
      });
    } catch (err) {
      lifecycle = null;
    }
  }

  return {
    signal,
    strength: score >= 8 ? 'STRONG' : 'NORMAL',
    score,
    probability_pct: probabilityClamped,
    entry,
    stopLoss,
    takeProfit1,
    takeProfit2,
    takeProfit3,
    riskRewardRatio: parseFloat(riskRewardRatio.toFixed(2)),
    reason: reason || generateReason(signal, score, pattern, stage1),
    tpSource: 'structural',
    tradeContext: (direction === stage1.trend) ? 'FOLLOW_TREND' : 'COUNTER_TREND',
    pattern: pattern ? {
      name: pattern.name,
      type: pattern.type,
      confidence: pattern.confidence,
      confirmed: pattern.confirmed
    } : null,
    conflicts: (pattern && pattern.direction !== direction) ? ['Pattern vs SMC'] : [],
    lifecycle
  };
}

function generateReason(signal, score, pattern, stage1) {
  if (signal === 'NO_TRADE') return 'Aguardando confluência institucional e volume de confirmação.';
  let text = `Sinal ${signal} baseado em estrutura ${stage1.trend}. `;
  if (pattern?.confirmed) text += `Padrão ${pattern.name} confirmado. `;
  if (score >= 8) text += 'Alta confluência de Smart Money (OB/Liquidez).';
  return text;
}
