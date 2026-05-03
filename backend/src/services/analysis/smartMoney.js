import { SMART_MONEY_CONFIG as CONFIG } from '../../config/smartMoneyConfig.js';
import logger from '../../utils/logger.js';

// --- HELPERS ---
function calculateATR(candles, period = 14) {
  if (!candles || candles.length < period + 1) return 0;
  const trs = candles.slice(1).map((c, i) => {
    const prev = candles[i];
    return Math.max(c.high - c.low, Math.abs(c.high - prev.close), Math.abs(c.low - prev.close));
  });
  return trs.slice(-period).reduce((sum, tr) => sum + tr, 0) / period;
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

// --- CORE SMC FUNCTIONS ---

export function detectLiquidity(klines) {
  if (!klines || klines.length < 20) return null;
  const swings = findSwings(klines, 10);
  return {
    internal: {
      highs: swings.highs.map(h => h.price),
      lows: swings.lows.map(h => h.price)
    },
    external: {
      rangeHigh: Math.max(...klines.map(k => k.high)),
      rangeLow: Math.min(...klines.map(k => k.low))
    }
  };
}

export function detectLiquiditySweeps(klines) {
  const sweeps = [];
  const lookback = 50;
  if (klines.length < lookback + 10) return [];

  for (let i = klines.length - 10; i < klines.length; i++) {
    const current = klines[i];
    const prevRange = klines.slice(i - lookback, i);
    const highest = Math.max(...prevRange.map(k => k.high));
    const lowest = Math.min(...prevRange.map(k => k.low));

    if (current.high > highest && current.close < highest) {
      sweeps.push({ type: 'BEARISH_SWEEP', price: current.high, time: current.time });
    }
    if (current.low < lowest && current.close > lowest) {
      sweeps.push({ type: 'BULLISH_SWEEP', price: current.low, time: current.time });
    }
  }
  return sweeps;
}

export function detectStructure(klines, timeframe = '1h') {
  const currentPrice = klines[klines.length - 1].close;
  const recentRange = klines.slice(-100);
  const rangeHigh = Math.max(...recentRange.map(k => k.high));
  const rangeLow = Math.min(...recentRange.map(k => k.low));
  const positionInZone = (currentPrice - rangeLow) / (rangeHigh - rangeLow || 0.0001);

  const swings = findSwings(klines, 5);
  const lastHigh = swings.highs[swings.highs.length - 1]?.price || currentPrice;
  const lastLow = swings.lows[swings.lows.length - 1]?.price || currentPrice;

  let trend = 'ranging';
  let bos = false;
  let choch = false;

  const sweeps = detectLiquiditySweeps(klines);
  const lastSweep = sweeps[sweeps.length - 1];

  if (currentPrice > lastHigh) {
    trend = 'bullish';
    bos = true;
  } else if (currentPrice < lastLow) {
    trend = 'bearish';
    bos = true;
  }

  // Sniper Logic: CHoCH only valid after Sweep
  if (lastSweep) {
    if (lastSweep.type === 'BULLISH_SWEEP' && currentPrice > klines[klines.length - 3].high) {
      choch = true;
      trend = 'bullish';
    } else if (lastSweep.type === 'BEARISH_SWEEP' && currentPrice < klines[klines.length - 3].low) {
      choch = true;
      trend = 'bearish';
    }
  }

  return { trend, bos, choch, positionInZone, rangeHigh, rangeLow, lastHigh, lastLow };
}

export function detectSmartMoneyZones(klines) {
  const orderBlocks = [];
  const fvgs = [];
  const lookback = klines.slice(-60);

  for (let i = 1; i < lookback.length - 3; i++) {
    const c1 = lookback[i-1], c2 = lookback[i], c3 = lookback[i+1];
    // FVG
    if (c1.high < c3.low) fvgs.push({ type: 'bullish', top: c3.low, bottom: c1.high });
    if (c1.low > c3.high) fvgs.push({ type: 'bearish', top: c1.low, bottom: c3.high });
    
    // OB (Simple)
    if (c2.close < c2.open && lookback.slice(i+1, i+4).every(c => c.close > c.open)) {
      orderBlocks.push({ type: 'bullish', top: c2.high, bottom: c2.low });
    }
    if (c2.close > c2.open && lookback.slice(i+1, i+4).every(c => c.close < c.open)) {
      orderBlocks.push({ type: 'bearish', top: c2.high, bottom: c2.low });
    }
  }
  return { orderBlocks, fairValueGaps: fvgs };
}

export function detectDerivativesAndVolume(klines, ticker, derivatives) {
  const volumes = klines.slice(-20).map(k => k.volume);
  const avgVol = volumes.reduce((a, b) => a + b, 0) / 20;
  const lastVol = klines[klines.length-1].volume;
  return {
    volumeSpike: lastVol > avgVol * 1.5,
    fundingRate: derivatives?.fundingRate || 0,
    openInterest: derivatives?.openInterest || 0
  };
}

export function detectPatterns(klines, stage1) {
  return { patterns: [], harmonic: null };
}

export function calculateFinalScore(stages, klines, htfBias = null) {
  let score = 5.0;
  const { stage1 } = stages;

  if (stage1.choch) score += 3.0; // Sniper Bonus
  if (stage1.trend === 'bullish' && stage1.positionInZone < 0.4) score += 1.5;
  if (stage1.trend === 'bearish' && stage1.positionInZone > 0.6) score += 1.5;

  // HTF Alignment
  if (htfBias) {
    if (stage1.trend === htfBias.stage1_4h.trend) score += 1.0;
    else score -= 1.0;
  }

  return {
    rawScore: Math.max(0, Math.min(10, score)),
    confidence: score >= 8 ? 'high' : score >= 6 ? 'medium' : 'low'
  };
}

export function getAiSignal(klines, liq1h, liq4h, liq1d, scoreObj, stages, timeframe, macd) {
  const currentPrice = klines[klines.length - 1].close;
  const stage1 = stages.stage1;
  const atr = calculateATR(klines, 14);
  
  let signal = 'WAIT';
  if (scoreObj.rawScore >= 6.5) {
    signal = stage1.trend === 'bullish' ? 'LONG' : 'SHORT';
  }

  const riskDist = Math.max(atr * 1.5, currentPrice * 0.01); 
  let stopLoss = signal === 'LONG' ? currentPrice - riskDist : currentPrice + riskDist;

  // --- DINAMIC LIQUIDITY TARGETS ---
  const buffer = currentPrice * 0.005; // 0.5% buffer mínimo
  
  const getClosestTarget = (zones, direction, minPrice) => {
    if (!zones || !zones.highs) return null;
    const candidates = direction === 'LONG' 
      ? zones.highs.filter(p => p > minPrice + buffer)
      : zones.lows.filter(p => p < minPrice - buffer);
    
    if (candidates.length === 0) return null;
    return direction === 'LONG' ? Math.min(...candidates) : Math.max(...candidates);
  };

  let tp1 = getClosestTarget(liq1h, signal, currentPrice);
  let tp2 = getClosestTarget(liq4h, signal, tp1 || currentPrice);
  let tp3 = getClosestTarget(liq1d, signal, tp2 || tp1 || currentPrice);

  // Fallback se não encontrar liquidez clara no gráfico (Price Action puro ou All Time High)
  if (!tp1) tp1 = signal === 'LONG' ? currentPrice + (riskDist * 2) : currentPrice - (riskDist * 2);
  if (!tp2) tp2 = signal === 'LONG' ? tp1 + riskDist : tp1 - riskDist;
  if (!tp3) tp3 = signal === 'LONG' ? tp2 + riskDist : tp2 - riskDist;

  // Validação final de Sanidade
  if (signal === 'LONG') {
    if (stopLoss >= currentPrice) stopLoss = currentPrice - riskDist;
    if (tp1 <= currentPrice) tp1 = currentPrice + riskDist;
  } else if (signal === 'SHORT') {
    if (stopLoss <= currentPrice) stopLoss = currentPrice + riskDist;
    if (tp1 >= currentPrice) tp1 = currentPrice - riskDist;
  }

  return {
    signal,
    entry: currentPrice,
    stopLoss,
    takeProfit1: tp1,
    takeProfit2: tp2,
    takeProfit3: tp3,
    confidenceScore: scoreObj.rawScore * 10,
    reason: scoreObj.confidence,
    tpSource: tp1 && getClosestTarget(liq1h, signal, currentPrice) ? 'Chart Liquidity' : 'Adaptive ATR'
  };
}

export async function analyze(klines, indicators = {}) {
  const stage1 = detectStructure(klines);
  const sweeps = detectLiquiditySweeps(klines);
  const zones = detectSmartMoneyZones(klines);
  const stages = { stage1, sweeps, zones };
  const scoreObj = calculateFinalScore(stages, klines);

  const liq = detectLiquidity(klines);
  const aiResult = getAiSignal(klines, liq, liq, liq, scoreObj, stages, '1h', null);

  return {
    symbol: 'ASSET',
    signal: aiResult.signal === 'LONG' ? 'Long' : aiResult.signal === 'SHORT' ? 'Short' : 'Aguardar',
    confidenceScore: aiResult.confidenceScore,
    smartMoney: { stage1, sweeps, zones },
    indicators: { atr: calculateATR(klines, 14) },
    tradeStrategy: { 
        entry: aiResult.entry, 
        stopLoss: aiResult.stopLoss,
        takeProfit: aiResult.takeProfit1 
    },
    mtfConfluence: { trends: { tf4h: stage1.trend } }
  };
}
