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
  let lastBOS = null;
  if (trend === 'bullish' && lastClose > lastHigh.price)
    lastBOS = { direction: 'bullish', price: lastHigh.price, candle_index: klines.length - 1 };
  else if (trend === 'bearish' && lastClose < lastLow.price)
    lastBOS = { direction: 'bearish', price: lastLow.price, candle_index: klines.length - 1 };

  // CHoCH — Fixed: use Math.abs to ensure positive moveSize
  let lastCHoCH = null;
  const recentCloses = klines.slice(-CONFIG.bosConfirmation_candles).map(k => k.close);

  if (trend === 'bullish' && recentCloses.every(c => c < lastLow.price)) {
    const moveSize = Math.abs(lastLow.price - lastClose) / lastLow.price;
    if (moveSize >= CONFIG.choch_minSwing)
      lastCHoCH = { direction: 'bearish', price: lastLow.price, candle_index: klines.length - 1 };
  } else if (trend === 'bearish' && recentCloses.every(c => c > lastHigh.price)) {
    const moveSize = Math.abs(lastClose - lastHigh.price) / lastHigh.price;
    if (moveSize >= CONFIG.choch_minSwing)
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

  for (let i = 1; i < lookback.length - 1; i++) {
    const prev = lookback[i - 1], curr = lookback[i], next = lookback[i + 1];
    const price = curr.close;
    if (prev.high < next.low) {
      const size = (next.low - prev.high) / (price || 1);
      if (size >= CONFIG.fvg_minSize)
        fairValueGaps.push({ type: 'bullish', top: next.low, bottom: prev.high, status: 'open' });
    }
    if (prev.low > next.high) {
      const size = (prev.low - next.high) / (price || 1);
      if (size >= CONFIG.fvg_minSize)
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
 * Final Score — Institutional Weighted (0–10)
 * @param {object} stages
 * @param {array}  klines        — execution TF klines
 * @param {object} htfBias       — { stage1_4h, stage1_1d }
 * @param {object} macdData      — { histogram } from calcMACD
 * @param {object} mtfConfluence — { score, reasons } from multiTFConfluence (null if single-TF)
 */
export function calculateFinalScore(stages, klines, htfBias = null, macdData = null, mtfConfluence = null) {
  if (!klines || klines.length === 0) return 0;
  const { stage1, stage2, stage3, stage4, stage5, stage6 } = stages;

  const last = klines[klines.length - 1];
  const volumes = klines.slice(-20).map(k => k.volume);
  const avgVol  = volumes.reduce((a, b) => a + b, 0) / (volumes.length || 1);
  // ── FILTRO DE CONTEXTO ADAPTATIVO (Alpha Spark v2.1) ────
  const trend1h = stage1.trend;
  const trend4h = stages.stage1_4h?.trend;
  const adxValue = (typeof stages.adx?.value === 'number') ? stages.adx.value : 20;
  const adxPrev  = (typeof stages.adx?.prevValue === 'number') ? stages.adx.prevValue : 20;
  const adxRising = adxValue > adxPrev;

  const atrRatio = calculateATR(klines, 14) / last.close;
  if (atrRatio < 0.0015) return 0;

  let score = 0;

  // 2. Momentum (ADX) - PESO (Não é mais bloqueio rígido)
  const isAdxStrong = adxValue > 25;
  const isStartingTrend = adxValue > 20 && adxRising;
  
  if (isAdxStrong || isStartingTrend) {
    score += 2.5;
  }

  // 3. Alinhamento de Tendência (Peso Estatístico)
  if (trend1h !== 'ranging' && trend4h !== 'ranging') {
    if (trend1h === trend4h) score += 2.0;
    else score -= 1.5;
  }

  // 4. Fluxo Institucional (Peso Decisivo)
  if (stages.institutionalFlow?.cvdBullish) score += 2.0;
  if (stages.institutionalFlowShort?.cvdBearish) score += 2.0;
  
  if (stages.institutionalFlow?.shortSqueeze) score += 1.5;
  if (stages.institutionalFlowShort?.longSqueeze) score += 1.5;

  // ── Stage 1: Structure ──────────────────────────────────
  if (stage1.trend !== 'ranging') score += 1.5;
  if (stage1.lastBOS) score += 1.5;
  if (stage1.lastCHoCH) score += 2.0;

  // ── Stage 2: Liquidity ──────────────────────────────────
  if (stage2.stopHuntDetected) score += 1.5;

  // ── Stage 3: OB + FVG ──────────────────────────────────
  const hasOB = stage3.orderBlocks.length > 0;
  const hasFVG = stage3.fairValueGaps.length > 0;
  if (hasOB) score += 2.0;
  if (hasFVG) score += 1.5;

  // ── NOVO: FILTRO DE EXPANSÃO INTELIGENTE (ANTI-FOMO) ──────
  const lookback20 = klines.slice(-20);
  const min20 = Math.min(...lookback20.map(k => k.low));
  const max20 = Math.max(...lookback20.map(k => k.high));
  const expansionFromLow = (last.close - min20) / min20 * 100;
  const expansionFromHigh = (max20 - last.close) / max20 * 100;

  const theoreticalDir = stage1.trend === 'bearish' ? 'SHORT' : 'LONG';

  // Se a tendência for forte (ADX > 25) ou houve rompimento (BOS), permitimos a continuação
  const isStrongTrend = macdData && (Math.abs(macdData.histogram) > Math.abs(macdData.histogramPrev || 0));
  const hasStructure = stage1.lastBOS || stage1.lastCHoCH;

  if (theoreticalDir === 'LONG' && expansionFromLow > 3.5) {
    if (adxValue < 25 && !hasStructure) score -= 3.0; // Só penaliza se for trend fraca e sem BOS
  }
  if (theoreticalDir === 'SHORT' && expansionFromHigh > 4.5) { // Shorts permitidos até 4.5% sem penalidade pesada
    if (adxValue < 25 && !hasStructure) score -= 3.0;
  }

  // ── NOVO: CONFIRMAÇÃO DE COR DE CANDLE (MOMENTUM) ────────
  const isGreen = last.close > last.open;
  if (theoreticalDir === 'LONG' && !isGreen) score -= 2.0;
  if (theoreticalDir === 'SHORT' && isGreen) score -= 2.0;

  // ── Stage 4: Derivatives (NOW INTEGRATED) ──────────────
  score += Math.min(2, stage4.derivativesScore); // cap at 2pts

  // ── Stage 5: Pattern ────────────────────────────────────
  const pattern = stage5?.dominantPattern;
  if (pattern?.confirmed) score += 2;
  else if (pattern) score += 1;

  // ── Stage 6: Reversal Detector ──────────────────────────
  if (stage6 && stage6.score > 60) score += 1;

  // ── NOVO: COMPRESSÃO DE VOLATILIDADE (SQUEEZE) ──────────
  const isSqueezed = stage6?.exhaustion?.atrCompression > 0 || stage6?.absorption?.bbSqueeze > 0;
  if (isSqueezed) score += 2.0;

  // ── Volume ──────────────────────────────────────────────
  if (last.volume > avgVol * 1.3) score += 1;

  // ── MACD Direction Filter ───────────────────────────────
  if (macdData) {
    const direction = stage1.trend === 'bearish' ? 'SHORT' : 'LONG';
    const macdAligned = (direction === 'LONG'  && macdData.histogram > 0) ||
                        (direction === 'SHORT' && macdData.histogram < 0);
    if (!macdAligned) score -= 1;
  }

  // ── HTF Bias (4h + 1d) ─────────────────────────────────
  if (htfBias) {
    const { stage1_4h, stage1_1d } = htfBias;
    if (stage1_4h && stage1_4h.trend !== 'ranging') {
      if (stage1_4h.trend === stage1.trend) score += 1;   // aligned with 4h
      else score -= 2;                                     // counter-trend penalty
    }
    if (stage1_1d && stage1_1d.trend !== 'ranging') {
      if (stage1_1d.trend === stage1.trend) score += 1;   // aligned with 1d
      else score -= 2;                                     // counter-trend 1d (heavy penalty)
    }
  }

  // ── Multi-TF Confluence Bonus ────────────────────────────
  if (mtfConfluence && mtfConfluence.score >= 60) score += 2;
  else if (mtfConfluence && mtfConfluence.score >= 40) score += 1;

  // ── Pattern vs SMC Conflict ─────────────────────────────
  if (pattern) {
    const direction = stage1.trend === 'bearish' ? 'SHORT' : 'LONG';
    if (pattern.direction !== direction) score -= 2;
  }

  // ── NOVO: CONFIRMAÇÃO INSTITUCIONAL (FLOW BOOST) ────────
  if (stages.institutional && (stages.institutional.signal === 'STRONG_LONG' || stages.institutional.signal === 'LONG') && stage1.trend === 'bullish') {
    score += 2.5;
  }
  if (stages.institutionalShort && (stages.institutionalShort.signal === 'STRONG_SHORT' || stages.institutionalShort.signal === 'SHORT') && stage1.trend === 'bearish') {
    score += 2.5;
  }

  // Se o fundamental estiver offline (Rate Limit), não penalizamos o score técnico
  if (stages.fundamental?.error) {
    score += 1.0; 
  }

  return Math.max(0, Math.min(10, score));
}

/**
 * AI Signal — Institutional Desk (Hybrid SL/TP Model)
 *
 * @param {array}  klines      — execution TF (1h) for SL/entry
 * @param {object} stage2_exec — 1h liquidity → TP1
 * @param {object} stage2_4h   — 4h liquidity → TP2
 * @param {object} stage2_1d   — 1d liquidity → TP3
 * @param {number} score       — final SMC score
 * @param {object} stages      — all stage results
 * @param {string} timeframe   — execution timeframe
 * @param {object} macdData    — { histogram } for context
 */
export function getAiSignal(klines, stage2_exec, stage2_4h, stage2_1d, score, stages, timeframe = '1h', macdData = null) {
  const { stage1, stage3, stage4, stage5 } = stages;
  const lastPrice = klines[klines.length - 1].close;
  const pattern   = stage5?.dominantPattern || null;

  // 1. Determine direction based on Execution TF (1h)
  let direction = stage1.trend === 'bearish' ? 'SHORT' : 'LONG';
  if (stage1.trend === 'ranging') {
    // In ranging markets, we look at Stage 6 (reversal) or Pattern
    if (pattern?.direction) direction = pattern.direction;
    else direction = 'LONG'; // default to long bias for crypto if ranging
  }

  let signal = score >= 7 ? direction : 'NO_TRADE';
  let reason = '';

  // ── NOVO: BLOQUEIO DE ENTRADA TARDIA (EXPANSÃO) ─────────
  const min20 = Math.min(...klines.slice(-20).map(k => k.low));
  const max20 = Math.max(...klines.slice(-20).map(k => k.high));
  const expansionFromLow = (lastPrice - min20) / min20 * 100;
  const expansionFromHigh = (max20 - lastPrice) / max20 * 100;
  
  const hasRecentBOS = stage1.lastBOS || stage1.lastCHoCH;

  if (direction === 'LONG' && expansionFromLow > 3.5 && !hasRecentBOS) {
    signal = 'NO_TRADE';
    reason = 'Preço esticado (>3.5%) sem rompimento de estrutura recente.';
  }
  if (direction === 'SHORT' && expansionFromHigh > 5.5 && !hasRecentBOS) {
    signal = 'NO_TRADE';
    reason = 'Preço esticado (>5.5%) sem rompimento de estrutura recente.';
  }

  const lastCandle = klines[klines.length - 1];

  // ── NOVA LÓGICA DE ENTRADA: PULLBACK + CONFIRMAÇÃO (ANTI-FOMO) ──
  const atrLast = calculateATR(klines, 14);
  const pullbackLevel = (direction === 'LONG')
    ? lastPrice - (atrLast * 0.5)
    : lastPrice + (atrLast * 0.5);

  const isGreen = lastCandle.close > lastCandle.open;
  const confirm = (direction === 'LONG') ? isGreen : !isGreen;

  if (!confirm) {
    return { signal: 'NO_TRADE', score, reason: 'Aguardando confirmação de momentum (cor do candle).' };
  }

  // ── FILTRO FINAL: ANTI-ENTRADA BURRA (OVEREXTENDED) ─────
  const closes = klines.map(k => k.close);
  const ema50Arr = indicators.calcEMA(closes, 50);
  const ema50 = ema50Arr ? ema50Arr[ema50Arr.length - 1] : lastPrice;
  const distanceFromEMA = Math.abs(lastPrice - ema50);
  
  if (distanceFromEMA > atrLast * 2.2) {
    return { signal: 'NO_TRADE', score, reason: 'Preço muito esticado em relação à média (Risco de Reversão).' };
  }

  let entry = pullbackLevel;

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
  // Compare 1H signal with 4H trend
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
    reason: reason || generateReason(signal, score, pattern, stage1),
    tpSource: 'hybrid_1h_4h',
    tradeContext,
    probability_pct: Math.min(95, 45 + score * 5),
    pattern: pattern ? { name: pattern.name, type: pattern.type } : null,
    // Sugestão de Gestão Sniper (migrada do backtest vitorioso)
    management: {
      tp1_weight: 0.25,
      tp2_weight: 0.50,
      tp3_weight: 0.25,
      break_even_at: 'TP1',
      description: 'Realizar 25% no TP1 e mover Stop Loss para a Entrada (BE).'
    }
  };
}

function generateReason(signal, score, pattern, stage1) {
  if (signal === 'NO_TRADE') return 'Aguardando confluência institucional (SMC + Volume + Padrão).';
  let text = `Sinal ${signal} — estrutura ${stage1.trend}. `;
  if (pattern?.confirmed) text += `Padrão ${pattern.name} confirmado. `;
  if (score >= 8) text += 'Alta confluência SMC (OB + Liquidez + Volume).';
  return text;
}
