import { SMART_MONEY_CONFIG as CONFIG } from '../../config/smartMoneyConfig.js';
import { fp } from '../../utils/formatter.js';
import { initTrade } from '../lifecycle/tradeLifecycle.js';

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
  // Simplified: check if current close broke the last opposite swing
  const lastClose = klines[klines.length - 1].close;
  let lastBOS = null;

  if (trend === 'bullish' && lastClose > lastHigh.price) {
    lastBOS = { direction: 'bullish', price: lastHigh.price, candle_index: klines.length - 1 };
  } else if (trend === 'bearish' && lastClose < lastLow.price) {
    lastBOS = { direction: 'bearish', price: lastLow.price, candle_index: klines.length - 1 };
  }

  // Lógica de CHoCH (Change of Character)
  // Simplified: first break against the trend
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

  // Equal Highs / Lows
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
          tested: false // Simplified
        });
      }
    }
    return zones;
  };

  const highZones = findEqualLevels(highs, 'high_liq');
  const lowZones = findEqualLevels(lows, 'low_liq');
  liquidityZones.push(...highZones, ...lowZones);

  // Stop Hunt detection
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
    // Check if it pierced a liquidity zone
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

  // Order Blocks
  for (let i = 1; i < lookback.length - 3; i++) {
    const candle = lookback[i];
    const nextThree = lookback.slice(i + 1, i + 4);
    
    // Bullish OB: Last bearish candle before bullish impulse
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
    
    // Bearish OB: Last bullish candle before bearish impulse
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

  // FVG
  for (let i = 1; i < lookback.length - 1; i++) {
    const prev = lookback[i - 1];
    const curr = lookback[i];
    const next = lookback[i + 1];
    const price = curr.close;

    // Bullish FVG
    if (prev.high < next.low) {
      const size = (next.low - prev.high) / price;
      if (size >= CONFIG.fvg_minSize) {
        fairValueGaps.push({ type: 'bullish', top: next.low, bottom: prev.high, status: 'open' });
      }
    }
    // Bearish FVG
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

  // Volume Strength
  let volumeStrength = 'WEAK';
  if (lastCandle.volume >= 1.5 * avgVol) volumeStrength = 'STRONG';
  else if (lastCandle.volume >= 1.0 * avgVol) volumeStrength = 'NORMAL';

  // Open Interest (requires data from derivatives)
  let oiConfirmation = 'NEUTRAL';
  let oiChange_pct = 0;
  let derivativesScore = 0;

  if (derivatives && derivatives.openInterest && derivatives.openInterest !== "indisponível") {
    // Note: This logic assumes we have historical OI or a current variation
    // For now, let's use a mock variation if not available
    oiChange_pct = derivatives.oiChange24h || 0; 
    const priceChange = (lastCandle.close - prevCandle.close) / prevCandle.close;

    if (priceChange > 0 && oiChange_pct > 1) {
      oiConfirmation = 'BULLISH_REAL';
      derivativesScore += 2;
    } else if (priceChange > 0 && oiChange_pct < -1) {
      oiConfirmation = 'SHORT_SQUEEZE';
    } else if (priceChange < 0 && oiChange_pct > 1) {
      oiConfirmation = 'BEARISH_REAL';
      derivativesScore += 2;
    } else if (priceChange < 0 && oiChange_pct < -1) {
      oiConfirmation = 'LONG_LIQUIDATION';
    }
  }

  // Funding Rate
  let fundingRisk = 'NEUTRAL';
  const fundingRate = typeof derivatives?.fundingRate === 'number' ? derivatives.fundingRate : 0.0001;
  
  if (fundingRate > CONFIG.fundingRate_high) {
    fundingRisk = 'HIGH_DUMP_RISK';
    derivativesScore -= 1;
  } else if (fundingRate < CONFIG.fundingRate_low) {
    fundingRisk = 'HIGH_SQUEEZE_RISK';
    derivativesScore -= 1;
  }

  // Final Volume Score addition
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
export function detectPatterns(klines, structure) {
  // Simple pattern detection (simplified)
  const patterns = [];
  const trend = structure?.trend || 'ranging';
  
  // Example: Bull Flag (very simplified)
  if (trend === 'bullish' && klines.slice(-5).every(k => k.close < k.open)) {
    patterns.push({ name: 'Bull Flag', type: 'continuation', direction: 'Long' });
  }

  return { 
    patterns, 
    score: patterns.some(p => (p.direction === 'Long' && trend === 'bullish') || (p.direction === 'Short' && trend === 'bearish')) ? 1 : 0 
  };
}

/**
 * Final Score Calculation (0-10)
 */
export function calculateFinalScore(stages) {
  const { stage1, stage2, stage4, stage5 } = stages;
  
  let score = 0;

  // 1. Structure (Max 3)
  if (stage1.trend !== 'ranging') score += 2;
  if (stage1.lastBOS || stage1.lastCHoCH) score += 1;

  // 2. Liquidity (Max 3)
  if (stage2.stopHuntDetected) score += 2;
  // If price is near a high strength liquidity zone
  if (stage2.liquidityZones.some(z => z.strength === 'HIGH')) score += 1;

  // 3. Derivatives & Volume (Max 4, already includes funding penalty)
  score += stage4.derivativesScore;

  // 4. Pattern (Max 1)
  score += stage5.score;

  return Math.min(10, score);
}

/**
 * AI Mode (Auto Decision Engine)
 */
export function getAiSignal(klines, score, stages) {
  const { stage1, stage2, stage3, stage4 } = stages;
  const lastPrice = klines[klines.length - 1].close;

  let signal = 'NO_TRADE';
  let reason = '';

  const isLong = 
    score >= CONFIG.score_minEntry &&
    stage1.trend === 'bullish' &&
    stage4.oiConfirmation === 'BULLISH_REAL' &&
    (stage3.orderBlocks.some(ob => ob.type === 'bullish' && lastPrice >= ob.bottom) || 
     stage3.fairValueGaps.some(fvg => fvg.type === 'bullish' && lastPrice >= fvg.bottom));

  const isShort = 
    score >= CONFIG.score_minEntry &&
    stage1.trend === 'bearish' &&
    stage4.oiConfirmation === 'BEARISH_REAL' &&
    (stage3.orderBlocks.some(ob => ob.type === 'bearish' && lastPrice <= ob.top) || 
     stage3.fairValueGaps.some(fvg => fvg.type === 'bearish' && lastPrice <= fvg.top));

  if (isLong) signal = 'LONG';
  if (isShort) signal = 'SHORT';

  // Entry, SL, TP Logic
  let entry = lastPrice;
  let stopLoss = 0;
  let takeProfit1 = 0;
  let takeProfit2 = 0;

  // Determina a direção para cálculo de níveis (se signal for NO_TRADE, usamos a tendência dominante)
  let calcDirection = 'LONG'; 
  if (signal !== 'NO_TRADE') {
    calcDirection = signal;
  } else {
    if (stage1.trend === 'bearish') calcDirection = 'SHORT';
    else if (stage1.trend === 'bullish') calcDirection = 'LONG';
    else {
      // Se lateral, a direção do setup depende de onde o preço está no range
      // Mas para simplificar o fallback e evitar confusão, vamos seguir a tendência do RSI ou 1D
      calcDirection = (klines[klines.length - 1].close > klines[0].close) ? 'LONG' : 'SHORT';
    }
  }
  
  // Detecção de Contexto (A favor ou Contra tendência)
  let tradeContext = 'FOLLOW_TREND';
  if (calcDirection === 'LONG' && stage1.trend === 'bearish') tradeContext = 'COUNTER_TREND_BOUNCE';
  else if (calcDirection === 'SHORT' && stage1.trend === 'bullish') tradeContext = 'COUNTER_TREND_CORRECTION';
  else if (stage1.trend === 'ranging') tradeContext = 'RANGE_PLAY';

  const tpSource = signal !== 'NO_TRADE' ? 'structural' : 'trend_fallback';

  if (calcDirection === 'LONG') {
    const atr = calculateATR(klines, 14);
    const atrPercent = (atr / lastPrice) * 100;
    let atrMultiplier = 1.5;
    if (atrPercent >= 2 && atrPercent < 5) atrMultiplier = 2.0;
    else if (atrPercent >= 5) atrMultiplier = 2.5;
    const buffer = atr * atrMultiplier;
    
    // BUSCA TÉCNICA: Mínima dos últimos 20 candles (Swing Low)
    const recentKlines = klines.slice(-20);
    const swingLow = Math.min(...recentKlines.map(k => k.low));
    
    const validOBs = stage3.orderBlocks.filter(ob => ob.type === 'bullish');
    const obBottom = validOBs.length > 0 ? validOBs[validOBs.length - 1].bottom : swingLow;
    
    entry = lastPrice; 
    // Stop Loss Técnico: O menor valor entre a OB e o Swing Low, protegido pelo buffer do ATR
    const anchor = Math.min(obBottom, swingLow);
    let rawSL = anchor - buffer;
    
    // Clamp de Proteção: Nunca arriscar mais de 5%
    const maxLoss = entry * 0.05;
    stopLoss = Math.max(rawSL, entry - maxLoss);
    
    // TAKE PROFIT DINÂMICO (SMC): 
    // Em vez de multiplicadores fixos, buscamos o POI (Order Block) OPOSTO mais próximo.
    const nearestBearishOB = stage3.orderBlocks
      .filter(ob => ob.type === 'bearish' && ob.bottom > lastPrice)
      .sort((a, b) => a.bottom - b.bottom)[0];

    const targetRes = nearestBearishOB ? nearestBearishOB.bottom : 
                     ((stage2.nearestLiquidityAbove > lastPrice) ? stage2.nearestLiquidityAbove : entry + (atr * 2.5));
    
    const reward = Math.max(0, targetRes - entry);
    
    takeProfit1 = entry + (reward * 0.45); // Primeiro alvo parcial antes do POI
    takeProfit2 = targetRes;               // Alvo final no POI institucional
    
    if (signal === 'LONG') reason = `BOS bullish. SL dinâmico com buffer ATR acima do suporte estrutural em ${fp(stopLoss)}.`;
  } else if (calcDirection === 'SHORT') {
    const atr = calculateATR(klines, 14);
    const atrPercent = (atr / lastPrice) * 100;
    let atrMultiplier = 1.5;
    if (atrPercent >= 2 && atrPercent < 5) atrMultiplier = 2.0;
    else if (atrPercent >= 5) atrMultiplier = 2.5;
    const buffer = atr * atrMultiplier;
    
    // BUSCA TÉCNICA: Máxima dos últimos 20 candles (Swing High)
    const recentKlines = klines.slice(-20);
    const swingHigh = Math.max(...recentKlines.map(k => k.high));
    
    const validOBs = stage3.orderBlocks.filter(ob => ob.type === 'bearish');
    const obTop = validOBs.length > 0 ? validOBs[validOBs.length - 1].top : swingHigh;
    
    entry = lastPrice;
    // Stop Loss Técnico: O maior valor entre a OB e o Swing High, protegido pelo buffer do ATR
    const anchor = Math.max(obTop, swingHigh);
    let rawSL = anchor + buffer;
    
    // Clamp de Proteção: Nunca arriscar mais de 5%
    const maxLoss = entry * 0.05;
    stopLoss = Math.min(rawSL, entry + maxLoss);
    
    // TAKE PROFIT DINÂMICO (SMC):
    // Buscamos o POI (Order Block de Compra) mais próximo abaixo do preço.
    const nearestBullishOB = stage3.orderBlocks
      .filter(ob => ob.type === 'bullish' && ob.top < lastPrice)
      .sort((a, b) => b.top - a.top)[0];

    const targetSup = nearestBullishOB ? nearestBullishOB.top : 
                     ((stage2.nearestLiquidityBelow > 0 && stage2.nearestLiquidityBelow < lastPrice) ? stage2.nearestLiquidityBelow : entry - (atr * 2.5));
    
    const reward = Math.max(0, entry - targetSup);
    
    takeProfit1 = entry - (reward * 0.45); // Alvo parcial antes da zona de demanda
    takeProfit2 = targetSup;               // Alvo final na zona institucional
    
    if (signal === 'SHORT') reason = `Estrutura de baixa. SL dinâmico com buffer ATR acima da resistência estrutural em ${fp(stopLoss)}.`;
  }

  // Cálculo de Risco/Retorno Seguro
  const risk = Math.abs(entry - stopLoss);
  const reward = Math.abs(takeProfit1 - entry);
  const riskRewardRatio = (risk > 0) ? (reward / risk) : 0;

  // Gate de Qualidade: Descarta sinais ruins
  if (signal !== 'NO_TRADE' && riskRewardRatio < 1.5) {
    signal = 'NO_TRADE';
    reason = `Sinal descartado pelo Gate de Qualidade: Risco/Retorno muito baixo (${riskRewardRatio.toFixed(2)} < 1.5).`;
  }

  let lifecycle = null;
  if (signal !== 'NO_TRADE') {
    try {
      lifecycle = initTrade({
        direction: signal, // LONG or SHORT
        entry,
        stopLoss,
        takeProfits: [takeProfit1, takeProfit2].filter(Boolean),
        tpSource
      });
    } catch (err) {
      // Caso dê algum erro de validação (ex: risk <= 0)
      lifecycle = null;
    }
  }

  return {
    signal,
    entry,
    stopLoss,
    takeProfit1,
    takeProfit2,
    riskRewardRatio: parseFloat(riskRewardRatio.toFixed(2)),
    probability_pct: (score / 10) * 100,
    reason: reason || 'Aguardando confirmação de fluxo institucional.',
    tpSource,
    tradeContext,
    lifecycle
  };
}
