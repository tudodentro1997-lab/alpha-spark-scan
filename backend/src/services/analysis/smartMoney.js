import { SMART_MONEY_CONFIG as CONFIG } from '../../config/smartMoneyConfig.js';
import { fp } from '../../utils/formatter.js';
import { initTrade } from '../lifecycle/tradeLifecycle.js';
import { detectPatterns as runPatternEngine } from './patternEngine.js';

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
  let score = 0;

  // ── Stage 1: Structure ──────────────────────────────────
  if (stage1.trend !== 'ranging') score += 2;
  if (stage1.lastBOS || stage1.lastCHoCH) score += 1;

  // ── Stage 2: Liquidity ──────────────────────────────────
  if (stage2.stopHuntDetected) score += 1;

  // ── Stage 3: OB + FVG ──────────────────────────────────
  if (stage3.orderBlocks.length > 0 || stage3.fairValueGaps.length > 0) score += 2;

  // ── Stage 4: Derivatives (NOW INTEGRATED) ──────────────
  score += Math.min(2, stage4.derivativesScore); // cap at 2pts

  // ── Stage 5: Pattern ────────────────────────────────────
  const pattern = stage5?.dominantPattern;
  if (pattern?.confirmed) score += 2;
  else if (pattern) score += 1;

  // ── Stage 6: Reversal Detector ──────────────────────────
  if (stage6 && stage6.score > 60) score += 1;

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

  let direction = stage1.trend === 'bearish' ? 'SHORT' : 'LONG';
  let signal    = score >= 6 ? direction : 'NO_TRADE';
  let reason    = '';

  // ── Entry ──────────────────────────────────────────────
  const nearestOB   = stage3.orderBlocks[stage3.orderBlocks.length - 1];
  const avgVol      = klines.slice(-20).reduce((a, b) => a + b.volume, 0) / 20;
  const volumeStrong = klines[klines.length - 1].volume > avgVol * 1.3;
  let entry = lastPrice;
  if (nearestOB && Math.abs(lastPrice - nearestOB.midpoint) / lastPrice < 0.01)
    entry = nearestOB.midpoint;

  // ── Adaptive SL (1h execution) ─────────────────────────
  const atr    = calculateATR(klines, 14);
  const atrPct = atr / (lastPrice || 1);
  // Volatile assets (ATR > 4% of price) get wider buffer
  const buffer = atr * (atrPct > 0.04 ? 0.7 : 0.4);
  const recent = klines.slice(-20);

  let stopLoss = 0;
  if (direction === 'LONG') {
    const obSL      = nearestOB?.bottom || 0;
    const swingSL   = Math.min(...recent.map(k => k.low));
    const patternSL = pattern?.details?.consolidationLow || pattern?.details?.support || 0;
    const anchors   = [obSL, swingSL, patternSL].filter(a => a > 0 && a < entry);
    const structSL  = anchors.length > 0 ? Math.max(...anchors) : entry * 0.97;
    stopLoss = structSL - buffer;
  } else {
    const obSL      = nearestOB?.top || 0;
    const swingSL   = Math.max(...recent.map(k => k.high));
    const patternSL = pattern?.details?.consolidationHigh || pattern?.details?.resistance || 0;
    const anchors   = [obSL, swingSL, patternSL].filter(a => a > entry);
    const structSL  = anchors.length > 0 ? Math.min(...anchors) : entry * 1.03;
    stopLoss = structSL + buffer;
  }
  const rewardRange = Math.abs(entry - stopLoss);

  // ── Layered TPs (1h → 4h → 1d) ────────────────────────
  // Use wider ATR window so TP1 is not too tight
  const tp1Distance = Math.max(atr * 2, rewardRange * 0.6); // at least 2x ATR or 0.6R

  const internalHighs = recent.map(k => k.high).filter(h => h > entry && h < entry + atr * 4);
  const internalLows  = recent.map(k => k.low).filter(l => l < entry && l > entry - atr * 4);
  const nearHigh = internalHighs.length > 0 ? Math.min(...internalHighs) : entry + tp1Distance;
  const nearLow  = internalLows.length  > 0 ? Math.max(...internalLows)  : entry - tp1Distance;

  let takeProfit1 = 0, takeProfit2 = 0, takeProfit3 = 0;

  if (direction === 'LONG') {
    // TP1: nearest 1h internal high, minimum 2x ATR above entry
    takeProfit1 = Math.min(nearHigh, entry + tp1Distance);
    // Ensure TP1 > entry (LONG guard)
    if (takeProfit1 <= entry) takeProfit1 = entry + tp1Distance;

    // TP2: 4h institutional liquidity
    const liq4h  = stage2_4h?.nearestLiquidityAbove;
    const dist4h = liq4h ? liq4h - entry : Infinity;
    if (dist4h > atr * 1.5 && liq4h > takeProfit1) {
      takeProfit2 = liq4h;
    } else {
      takeProfit2 = entry + rewardRange * 2.5;
    }
    // Ensure TP2 > TP1 > entry
    if (takeProfit2 <= takeProfit1) takeProfit2 = takeProfit1 + atr * 2;

    // TP3: 1d extreme
    const liq1d = stage2_1d?.nearestLiquidityAbove;
    takeProfit3 = (liq1d && liq1d > takeProfit2) ? liq1d : takeProfit2 + atr * 3;

  } else {
    // TP1: nearest 1h internal low, minimum 2x ATR below entry
    takeProfit1 = Math.max(nearLow, entry - tp1Distance);
    // Ensure TP1 < entry (SHORT guard)
    if (takeProfit1 >= entry) takeProfit1 = entry - tp1Distance;

    // TP2: 4h institutional liquidity below
    const liq4h  = stage2_4h?.nearestLiquidityBelow;
    const dist4h = liq4h ? entry - liq4h : Infinity;
    if (dist4h > atr * 1.5 && liq4h < takeProfit1) {
      takeProfit2 = liq4h;
    } else {
      takeProfit2 = entry - rewardRange * 2.5;
    }
    // Ensure TP2 < TP1 < entry
    if (takeProfit2 >= takeProfit1) takeProfit2 = takeProfit1 - atr * 2;

    // TP3: 1d extreme
    const liq1d = stage2_1d?.nearestLiquidityBelow;
    takeProfit3 = (liq1d && liq1d < takeProfit2) ? liq1d : takeProfit2 - atr * 3;
  }

  // ── SL Sanity Check ─────────────────────────────────────
  // SL must never cross entry (prevents inverted risk scenarios)
  if (direction === 'LONG' && stopLoss >= entry)  stopLoss = entry - atr * 1.5;
  if (direction === 'SHORT' && stopLoss <= entry) stopLoss = entry + atr * 1.5;


  // ── Trailing SL Markers ────────────────────────────────
  const trailMarkers = {
    breakeven_at: takeProfit1,  // move SL to entry after TP1 hit
    trail_start:  takeProfit2,  // start trailing after TP2 hit
    trail_step:   atr * 0.5,   // trail increment
  };

  // ── R:R Gate (Adaptive) ────────────────────────────────
  const risk   = Math.abs(entry - stopLoss);
  const reward = Math.abs(takeProfit2 - entry);
  const riskRewardRatio = risk > 0 ? reward / risk : 0;
  const minRR = atrPct > 0.04 ? 1.2 : 1.5; // volatile assets: 1.2R minimum

  if (signal !== 'NO_TRADE' && riskRewardRatio < minRR) {
    signal = 'NO_TRADE';
    reason = `R:R insuficiente (${riskRewardRatio.toFixed(2)} < ${minRR}). Aguardando setup melhor.`;
  }

  // ── Probability ────────────────────────────────────────
  let probability = 45 + score * 5;
  if (pattern?.confirmed) probability += 5;
  if (stage1.trend !== 'ranging') probability += 5;
  if (pattern && pattern.direction !== direction) probability -= 10;
  const probabilityClamped = Math.max(40, Math.min(95, probability));

  // ── Lifecycle ──────────────────────────────────────────
  let lifecycle = null;
  if (signal !== 'NO_TRADE') {
    try {
      lifecycle = initTrade({
        direction: signal, entry, stopLoss,
        takeProfits: [takeProfit1, takeProfit2, takeProfit3].filter(v => v > 0),
        tpSource: 'hybrid_1h_4h'
      });
    } catch (_) { lifecycle = null; }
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
    trailMarkers,
    riskRewardRatio: parseFloat(riskRewardRatio.toFixed(2)),
    reason: reason || generateReason(signal, score, pattern, stage1),
    tpSource: 'hybrid_1h_4h',
    tradeContext: direction === (stage1.trend === 'bearish' ? 'SHORT' : 'LONG') ? 'FOLLOW_TREND' : 'COUNTER_TREND',
    pattern: pattern ? { name: pattern.name, type: pattern.type, confidence: pattern.confidence, confirmed: pattern.confirmed } : null,
    conflicts: (pattern && pattern.direction !== direction) ? ['Pattern vs SMC'] : [],
    lifecycle,
  };
}

function generateReason(signal, score, pattern, stage1) {
  if (signal === 'NO_TRADE') return 'Aguardando confluência institucional (SMC + Volume + Padrão).';
  let text = `Sinal ${signal} — estrutura ${stage1.trend}. `;
  if (pattern?.confirmed) text += `Padrão ${pattern.name} confirmado. `;
  if (score >= 8) text += 'Alta confluência SMC (OB + Liquidez + Volume).';
  return text;
}
