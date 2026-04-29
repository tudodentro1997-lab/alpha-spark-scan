import { SMART_MONEY_CONFIG as CONFIG } from '../../config/smartMoneyConfig.js';
import { fp } from '../../utils/formatter.js';
import { initTrade } from '../lifecycle/tradeLifecycle.js';
import { detectPatterns as runPatternEngine } from './patternEngine.js';
import * as indicators from './indicators.js';

// ─── ATR ─────────────────────────────────────────────────────
function calculateATR(candles, period = 14) {
  if (!candles || candles.length < period + 1) return 0;
  const trs = candles.slice(1).map((c, i) => {
    const prev = candles[i];
    return Math.max(c.high - c.low, Math.abs(c.high - prev.close), Math.abs(c.low - prev.close));
  });
  return trs.slice(-period).reduce((sum, tr) => sum + tr, 0) / period;
}

/**
 * Stage 1 — Market Structure (BOS + CHoCH)
 */
export function detectStructure(klines, timeframe) {
  const defaultStruct = { trend: 'ranging', structure: 'mixed', lastBOS: null, lastCHoCH: null };
  if (!klines || klines.length < 20) return defaultStruct;

  const swings = findSwings(klines, 5);
  if (swings.highs.length < 2 || swings.lows.length < 2) return defaultStruct;

  const lastHigh = swings.highs[swings.highs.length - 1];
  const prevHigh = swings.highs[swings.highs.length - 2];
  const lastLow  = swings.lows[swings.lows.length - 1];
  const prevLow  = swings.lows[swings.lows.length - 2];

  let trend = 'ranging';
  let structure = 'mixed';

  if (lastHigh.price > prevHigh.price && lastLow.price > prevLow.price) {
    trend = 'bullish'; structure = 'HH_HL';
  } else if (lastHigh.price < prevHigh.price && lastLow.price < prevLow.price) {
    trend = 'bearish'; structure = 'LH_LL';
  }

  const lastClose = klines[klines.length - 1].close;
  
  // ── BUSCA POR BOS/CHoCH RECENTE (últimos 15 candles) ──────
  let lastBOS = null;
  let lastCHoCH = null;
  const lookbackSMC = Math.min(klines.length - 1, 15);
  const atr = calculateATR(klines, 14);
  const minChochSize = atr * CONFIG.choch_atrMultiplier;

  for (let i = klines.length - 1; i >= klines.length - lookbackSMC; i--) {
    const c = klines[i];
    const prevC = klines[i-1];
    
    // BOS: Rompimento do topo/fundo anterior na direção da tendência
    if (trend === 'bullish' && c.close > lastHigh.price && prevC.close <= lastHigh.price) {
      lastBOS = { direction: 'bullish', price: lastHigh.price, candle_index: i };
      break;
    }
    if (trend === 'bearish' && c.close < lastLow.price && prevC.close >= lastLow.price) {
      lastBOS = { direction: 'bearish', price: lastLow.price, candle_index: i };
      break;
    }
  }

  // CHoCH: Quebra da estrutura anterior (mudança de caráter)
  const isStrongDisplacement = Math.abs(lastClose - klines[klines.length-1].open) > (atr * 0.8);
  if (trend === 'bullish' && lastClose < lastLow.price) {
    if (Math.abs(lastLow.price - lastClose) >= minChochSize && isStrongDisplacement)
      lastCHoCH = { direction: 'bearish', price: lastLow.price, candle_index: klines.length - 1 };
  } else if (trend === 'bearish' && lastClose > lastHigh.price) {
    if (Math.abs(lastClose - lastHigh.price) >= minChochSize && isStrongDisplacement)
      lastCHoCH = { direction: 'bullish', price: lastHigh.price, candle_index: klines.length - 1 };
  }

  return { trend, structure, lastBOS, lastCHoCH };
}

function findSwings(klines, lookback = 5) {
  const highs = [], lows = [];
  for (let i = lookback; i < klines.length - lookback; i++) {
    const ch = klines[i].high, cl = klines[i].low;
    let isHigh = true, isLow = true;
    for (let j = 1; j <= lookback; j++) {
      if (klines[i - j].high >= ch || klines[i + j].high > ch) isHigh = false;
      if (klines[i - j].low  <= cl || klines[i + j].low  < cl) isLow  = false;
    }
    if (isHigh) highs.push({ price: ch, index: i });
    if (isLow)  lows.push({ price: cl, index: i });
  }
  return { highs, lows };
}

/**
 * Stage 2 — Liquidity Engine
 */
export function detectLiquidity(klines) {
  if (!klines || klines.length < 50) return null;

  const lookback = klines.slice(-Math.min(klines.length, 100));
  const currentPrice = klines[klines.length - 1].close;
  const liquidityZones = [];

  const highs = lookback.map(k => k.high);
  const lows  = lookback.map(k => k.low);

  const findEqualLevels = (prices, type) => {
    const zones = [], usedIndices = new Set();
    for (let i = 0; i < prices.length; i++) {
      if (usedIndices.has(i)) continue;
      const price = prices[i], matches = [i];
      for (let j = i + 1; j < prices.length; j++) {
        if (Math.abs(prices[j] - price) / price <= CONFIG.equalLevel_tolerance) {
          matches.push(j); usedIndices.add(j);
        }
      }
      if (matches.length >= 2) {
        zones.push({ price, type, strength: matches.length >= 4 ? 'HIGH' : matches.length >= 3 ? 'MEDIUM' : 'LOW', touches: matches.length });
      }
    }
    return zones;
  };

  const highZones = findEqualLevels(highs, 'high_liq');
  const lowZones  = findEqualLevels(lows, 'low_liq');
  liquidityZones.push(...highZones, ...lowZones);

  const lastCandle = klines[klines.length - 1];
  const body = Math.abs(lastCandle.close - lastCandle.open) || 0.0001;
  const upperWick = lastCandle.high - Math.max(lastCandle.close, lastCandle.open);
  const lowerWick = Math.min(lastCandle.close, lastCandle.open) - lastCandle.low;
  const volumes = klines.slice(-CONFIG.volumeMA_period).map(k => k.volume);
  const avgVol  = volumes.reduce((a, b) => a + b, 0) / (volumes.length || 1);
  const wickRatio = Math.max(upperWick, lowerWick) / body;
  const volMult   = lastCandle.volume / (avgVol || 1);

  let stopHuntDetected = false;
  if (wickRatio >= CONFIG.stopHunt_wickRatio && volMult >= CONFIG.stopHunt_volumeMultiplier) {
    const pierced = liquidityZones.some(z =>
      (z.type === 'high_liq' && lastCandle.high > z.price) ||
      (z.type === 'low_liq'  && lastCandle.low  < z.price)
    );
    if (pierced) stopHuntDetected = true;
  }

  const highZonesAbove = highZones.filter(z => z.price > currentPrice).map(z => z.price);
  const lowZonesBelow  = lowZones.filter(z => z.price < currentPrice).map(z => z.price);

  return {
    liquidityZones,
    stopHuntDetected,
    stopHuntCandle: stopHuntDetected ? klines.length - 1 : null,
    nearestLiquidityAbove: highZonesAbove.length > 0 ? Math.min(...highZonesAbove) : currentPrice * 1.05,
    nearestLiquidityBelow: lowZonesBelow.length  > 0 ? Math.max(...lowZonesBelow)  : currentPrice * 0.95,
  };
}

/**
 * Stage 3 — Smart Money Zones (OB + FVG)
 */
export function detectSmartMoneyZones(klines) {
  const lookbackCount = Math.min(klines.length, CONFIG.ob_lookback);
  const lookback = klines.slice(-lookbackCount);
  const orderBlocks = [], fairValueGaps = [];
  const volumes = klines.slice(-CONFIG.volumeMA_period).map(k => k.volume);
  const avgVol  = volumes.reduce((a, b) => a + b, 0) / (volumes.length || 1);

  for (let i = 1; i < lookback.length - 3; i++) {
    const candle = lookback[i];
    const nextThree = lookback.slice(i + 1, i + 4);
    const volumeScore = candle.volume / (avgVol || 1);

    if (candle.close < candle.open) {
      const isImpulsive = nextThree.every(c => c.close > c.open && (Math.abs(c.close - c.open) / ((c.high - c.low) || 0.0001)) > 0.6);
      if (isImpulsive && volumeScore >= 1.3)
        orderBlocks.push({ type: 'bullish', top: candle.high, bottom: candle.low, midpoint: (candle.high + candle.low) / 2, status: 'untested', age_candles: lookback.length - i, volume_score: volumeScore });
    }
    if (candle.close > candle.open) {
      const isImpulsive = nextThree.every(c => c.close < c.open && (Math.abs(c.close - c.open) / ((c.high - c.low) || 0.0001)) > 0.6);
      if (isImpulsive && volumeScore >= 1.3)
        orderBlocks.push({ type: 'bearish', top: candle.high, bottom: candle.low, midpoint: (candle.high + candle.low) / 2, status: 'untested', age_candles: lookback.length - i, volume_score: volumeScore });
    }
  }

  const atr = calculateATR(klines, 14);
  const minFvgSize = atr * CONFIG.fvg_atrMultiplier;

  for (let i = 1; i < lookback.length - 1; i++) {
    const prev = lookback[i - 1], curr = lookback[i], next = lookback[i + 1];
    if (prev.high < next.low) {
      const size = next.low - prev.high;
      if (size >= minFvgSize)
        fairValueGaps.push({ type: 'bullish', top: next.low, bottom: prev.high, status: 'open' });
    }
    if (prev.low > next.high) {
      const size = prev.low - next.high;
      if (size >= minFvgSize)
        fairValueGaps.push({ type: 'bearish', top: prev.low, bottom: next.high, status: 'open' });
    }
  }

  return { orderBlocks, fairValueGaps };
}

/**
 * Stage 4 — Derivatives & Volume
 */
export function detectDerivativesAndVolume(klines, ticker, derivatives) {
  const lastCandle = klines[klines.length - 1];
  const prevCandle = klines[klines.length - 2];
  const volumes = klines.slice(-CONFIG.volumeMA_period).map(k => k.volume);
  const avgVol  = volumes.reduce((a, b) => a + b, 0) / (volumes.length || 1);

  let volumeStrength = 'WEAK';
  if (lastCandle.volume >= 1.5 * avgVol) volumeStrength = 'STRONG';
  else if (lastCandle.volume >= 1.0 * avgVol) volumeStrength = 'NORMAL';

  let oiConfirmation = 'NEUTRAL', oiChange_pct = 0, derivativesScore = 0;

  if (derivatives && derivatives.openInterest && derivatives.openInterest !== 'indisponível') {
    oiChange_pct = derivatives.oiChange24h || 0;
    const priceChange = (lastCandle.close - prevCandle.close) / (prevCandle.close || 1);
    if (priceChange > 0 && oiChange_pct > 1) { oiConfirmation = 'BULLISH_REAL'; derivativesScore += 2; }
    else if (priceChange < 0 && oiChange_pct > 1) { oiConfirmation = 'BEARISH_REAL'; derivativesScore += 2; }
  }

  let fundingRisk = 'NEUTRAL';
  const fundingRate = typeof derivatives?.fundingRate === 'number' ? derivatives.fundingRate : 0.0001;
  if (fundingRate > CONFIG.fundingRate_high) { fundingRisk = 'HIGH_DUMP_RISK';    derivativesScore -= 1; }
  else if (fundingRate < CONFIG.fundingRate_low)  { fundingRisk = 'HIGH_SQUEEZE_RISK'; derivativesScore -= 1; }

  if (volumeStrength === 'STRONG') derivativesScore += 2;
  else if (volumeStrength === 'NORMAL') derivativesScore += 1;

  return { oiConfirmation, oiChange_pct, fundingRate, fundingRisk, volumeStrength, derivativesScore: Math.max(0, derivativesScore) };
}

/**
 * Stage 5 — Pattern Engine
 */
export function detectPatterns(klines, structure, timeframe = '1h') {
  const patternResults = runPatternEngine(klines, structure, timeframe);
  const dominantPattern = patternResults[0] ?? null;
  let score = 0;
  if (dominantPattern?.confirmed) {
    if (dominantPattern.direction === 'LONG' && structure.trend === 'bullish') score = 1;
    if (dominantPattern.direction === 'SHORT' && structure.trend === 'bearish') score = 1;
  }
  return { patterns: patternResults, dominantPattern, score };
}

/**
 * Final Score — Hierarchical SMC Engine
 * @param {object} stages
 * @param {array}  klines        — execution TF klines
 * @param {object} htfBias       — { stage1_4h, stage1_1d }
 * @param {object} macdData      — { histogram } from calcMACD
 * @param {object} mtfConfluence — { score, reasons } from multiTFConfluence (null if single-TF)
 */
export function calculateFinalScore(stages, klines, htfBias = null, macdData = null, mtfConfluence = null) {
  if (!klines || klines.length === 0) return { confidence: 'none', rawScore: 0, reason: 'Sem dados' };
  const { stage1, stage2, stage3, stage4, stage5, institutionalFlow } = stages;

  // 1. GATEKEEPER: Estrutura Obrigatória (BOS ou CHoCH recente)
  const hasStructure = stage1.lastBOS || stage1.lastCHoCH;
  if (!hasStructure) {
    return { confidence: 'none', rawScore: 0, reason: 'Aguardando quebra de estrutura institucional (BOS/CHoCH).' };
  }

  const direction = stage1.trend === 'bearish' ? 'SHORT' : 'LONG';
  let confidenceScore = 5.0; // Base por ter estrutura confirmada
  let reasonTokens = [];
  let detailedConfluences = [];

  // 2. PREMIUM / DISCOUNT (Filtro de Localização)
  const lookback = klines.slice(-Math.min(klines.length, 100));
  const swingHigh = Math.max(...lookback.map(k => k.high));
  const swingLow = Math.min(...lookback.map(k => k.low));
  const lastPrice = klines[klines.length - 1].close;
  
  const range = swingHigh - swingLow || 0.0001;
  const positionInZone = (lastPrice - swingLow) / range;
  const fib = CONFIG.premium_discount_fib || 0.62;
  
  if (direction === 'LONG') {
    if (positionInZone > fib) return { confidence: 'none', rawScore: 0, reason: 'Zona Premium (Caro para Long)' };
    confidenceScore += positionInZone < 0.38 ? 1.5 : 0.5;
    detailedConfluences.push('Preço em zona de DESCONTO (acumulação)');
  } else {
    if (positionInZone < (1 - fib)) return { confidence: 'none', rawScore: 0, reason: 'Zona Discount (Barato para Short)' };
    confidenceScore += positionInZone > 0.62 ? 1.5 : 0.5;
    detailedConfluences.push('Preço em zona PREMIUM (distribuição)');
  }

  // 3. ALINHAMENTO HTF (4H / 1D)
  if (htfBias) {
    const trend4h = htfBias.stage1_4h?.trend;
    const trend1d = htfBias.stage1_1d?.trend;
    
    if (direction === 'LONG') {
      if (trend4h === 'bullish') { confidenceScore += 1.0; detailedConfluences.push('Tendência de ALTA no 4H'); }
      if (trend1d === 'bullish') { confidenceScore += 1.0; detailedConfluences.push('Tendência de ALTA no 1D'); }
      if (trend4h === 'bearish') { confidenceScore -= 2.0; detailedConfluences.push('⚠️ Contra-tendência no 4H'); }
    } else {
      if (trend4h === 'bearish') { confidenceScore += 1.0; detailedConfluences.push('Tendência de BAIXA no 4H'); }
      if (trend1d === 'bearish') { confidenceScore += 1.0; detailedConfluences.push('Tendência de BAIXA no 1D'); }
      if (trend4h === 'bullish') { confidenceScore -= 2.0; detailedConfluences.push('⚠️ Contra-tendência no 4H'); }
    }
  }

  // 4. CONFLUÊNCIA INSTITUCIONAL (OB + FVG + LIQUIDEZ)
  if (stage2.stopHuntDetected) { confidenceScore += 2.0; detailedConfluences.push('Captura de Liquidez (Stop Hunt) detectada'); }
  if (stage3.orderBlocks.length > 0) { confidenceScore += 1.0; detailedConfluences.push(`Interesse em Order Block (${stage3.orderBlocks[0].type})`); }
  if (stage3.fairValueGaps.length > 0) { confidenceScore += 0.5; detailedConfluences.push('Presença de FVG (Imbalanço)'); }

  // 5. PADRÕES E FLUXO (Stage 4 & 5)
  if (stage5.score > 0) { confidenceScore += 1.0; detailedConfluences.push(`Padrão gráfico ${stage5.dominantPattern.name} confirmado`); }
  if (stage4.volumeStrength === 'STRONG') { confidenceScore += 1.0; detailedConfluences.push('Volume Institucional Acima da Média'); }
  
  if (stages.adx?.value > 25) detailedConfluences.push('Tendência com Forte Momentum (ADX)');

  // 6. FUNDING RATE
  const fr = stage4.fundingRate;
  if (direction === 'LONG' && fr > (CONFIG.fundingRate_high || 0.0003)) { confidenceScore -= 1.5; detailedConfluences.push('Taxa de Funding muito alta (Risco de Long Squeeze)'); }
  if (direction === 'SHORT' && fr < (CONFIG.fundingRate_low || -0.0003)) { confidenceScore -= 1.5; detailedConfluences.push('Taxa de Funding muito negativa (Risco de Short Squeeze)'); }

  // Converter para Confidence Level
  let confidence = 'low';
  const finalScore = Math.max(0, Math.min(10, confidenceScore));
  
  if (finalScore >= 8.0) confidence = 'high';
  else if (finalScore >= 6.0) confidence = 'medium';

  return {
    confidence,
    rawScore: finalScore,
    reason: detailedConfluences.length > 0 ? detailedConfluences.join(' + ') : 'Estrutura Base Confirmada',
    detailedConfluences
  };
}


/**
 * AI Signal — Institutional Desk (Hybrid SL/TP Model)
 *
 * @param {array}  klines      — execution TF (1h) for SL/entry
 * @param {object} stage2_exec — 1h liquidity → TP1
 * @param {object} stage2_4h   — 4h liquidity → TP2
 * @param {object} stage2_1d   — 1d liquidity → TP3
 * @param {object} scoreObj    — final SMC score object { confidence, rawScore, reason }
 * @param {object} stages      — all stage results
 * @param {string} timeframe   — execution timeframe
 * @param {object} macdData    — { histogram } for context
 */
export function getAiSignal(klines, stage2_exec, stage2_4h, stage2_1d, scoreObj, stages, timeframe = '1h', macdData = null) {
  const { stage1, stage3, stage4, stage5 } = stages;
  const lastPrice = klines[klines.length - 1].close;
  const pattern   = stage5?.dominantPattern || null;
  const { confidence, rawScore: score, reason: confReason, detailedConfluences } = scoreObj;

  // 1. Determine direction based on Execution TF (1h)
  let direction = stage1.trend === 'bearish' ? 'SHORT' : 'LONG';
  if (stage1.trend === 'ranging') {
    if (pattern?.direction) direction = pattern.direction;
    else direction = 'LONG';
  }

  if (confidence === 'none') {
    return { signal: 'NO_TRADE', score, reason: confReason, confidence };
  }

  let signal = (confidence === 'high' || confidence === 'medium') ? direction : 'NO_TRADE';
  let reason = confReason;

  const lastCandle = klines[klines.length - 1];

  // ── FILTRO FINAL: ANTI-ENTRADA BURRA (OVEREXTENDED) ─────
  const atrLast = calculateATR(klines, 14);
  const closes = klines.map(k => k.close);
  const ema50Arr = indicators.calcEMA(closes, 50);
  const ema50 = ema50Arr ? ema50Arr[ema50Arr.length - 1] : lastPrice;
  const distanceFromEMA = Math.abs(lastPrice - ema50);
  const maxDist = CONFIG.maxDistanceFromEMA || 1.5;
  
  if (distanceFromEMA > atrLast * maxDist) {
    return { signal: 'NO_TRADE', score, reason: `Preço muito esticado em relação à média (>${maxDist}x ATR). Risco de Reversão.`, confidence: 'none' };
  }

  // ── NOVA LÓGICA DE ENTRADA: PULLBACK + CONFIRMAÇÃO (ANTI-FOMO) ──
  const pullbackLevel = (direction === 'LONG')
    ? lastPrice - (atrLast * 0.2) // Menor recuo para não perder o bonde se o momentum for forte
    : lastPrice + (atrLast * 0.2);

  const isGreen = lastCandle.close > lastCandle.open;
  const confirm = (direction === 'LONG') ? isGreen : !isGreen;

  if (!confirm) {
    return { signal: 'NO_TRADE', score, reason: 'Aguardando confirmação de momentum no candle atual.', confidence: 'low' };
  }

  let entry = lastPrice; // Entrada a mercado após confirmação de momentum

  // ── NOVO STOP: BASEADO EM LIQUIDEZ REAL (SWEEP) ─────────
  let stopLoss;
  const recent = klines.slice(-20);
  
  if (direction === 'LONG') {
    const sweepLow = Math.min(...recent.map(c => c.low));
    stopLoss = sweepLow - (atrLast * 0.3);
  } else {
    const sweepHigh = Math.max(...recent.map(c => c.high));
    stopLoss = sweepHigh + (atrLast * 0.3);
  }

  // ── TAKE PROFIT DINÂMICO (Alpha Spark v2.1) ──────────────
  const risk = Math.abs(entry - stopLoss);
  if (risk === 0) return { signal: 'NO_TRADE', score, reason: 'Risco inválido (SL na Entrada).' };

  const atrRatio = atrLast / lastPrice;
  let tpFactor = 0.6; // Padrão

  if (atrRatio < 0.005) tpFactor = 0.5;
  else if (atrRatio < 0.01) tpFactor = 0.75;
  else tpFactor = 1.1; // Alta volatilidade permite buscar mais

  let takeProfit1, takeProfit2, takeProfit3;
  if (direction === 'LONG') {
    takeProfit1 = entry + (risk * tpFactor);
    takeProfit2 = entry + (risk * 1.6);
    takeProfit3 = entry + (risk * 2.8);
  } else {
    takeProfit1 = entry - (risk * tpFactor);
    takeProfit2 = entry - (risk * 1.6);
    takeProfit3 = entry - (risk * 2.8);
  }
  // ── R:R Gate ──────────────────────────────────────────
  const reward = Math.abs(takeProfit2 - entry);
  const riskRewardRatio = risk > 0 ? reward / risk : 0;
  
  if (signal !== 'NO_TRADE' && riskRewardRatio < 1.0) {
    signal = 'NO_TRADE';
    reason = `R:R desfavorável (${riskRewardRatio.toFixed(2)}). Aguardando melhor posicionamento.`;
  }

  // ── Trade Contextualization (HTF Awareness) ──────────
  const htfTrend = stages.stage1_4h?.trend || 'ranging';
  let tradeContext = 'FOLLOW_TREND';
  
  if (direction === 'LONG' && htfTrend === 'bearish') tradeContext = 'COUNTER_TREND_BOUNCE';
  if (direction === 'SHORT' && htfTrend === 'bullish') tradeContext = 'COUNTER_TREND_CORRECTION';
  if (htfTrend === 'ranging') tradeContext = 'RANGE_PLAY';

  return {
    signal,
    score,
    entry,
    stopLoss,
    takeProfit1,
    takeProfit2,
    takeProfit3,
    riskRewardRatio: parseFloat(riskRewardRatio.toFixed(2)),
    reason: generateDetailedReason(signal, score, detailedConfluences, stage1),
    tpSource: 'hybrid_1h_4h',
    tradeContext,
    probability_pct: Math.min(95, 45 + score * 5),
    pattern: pattern ? { name: pattern.name, type: pattern.type } : null,
    management: {
      tp1_weight: 0.25,
      tp2_weight: 0.50,
      tp3_weight: 0.25,
      break_even_at: 'TP1',
      description: 'Realizar 25% no TP1 e mover Stop Loss para a Entrada (BE).'
    }
  };
}

function generateDetailedReason(signal, score, confluences, stage1) {
  if (signal === 'NO_TRADE') return 'Aguardando confluência institucional de alta probabilidade.';
  
  let header = `🚀 ENTRADA ${signal}: `;
  if (score >= 8) header = `🔥 ELITE ${signal} (${score}/10): `;
  
  const structureMsg = `Baseado em quebra de estrutura (BOS) e tendência ${stage1.trend.toUpperCase()}. `;
  const confluencesMsg = confluences && confluences.length > 0 
    ? `Confluências: ${confluences.slice(0, 3).join(', ')}.` 
    : 'Confirmado por fluxo institucional SMC.';
    
  return `${header}${structureMsg}${confluencesMsg}`;
}

