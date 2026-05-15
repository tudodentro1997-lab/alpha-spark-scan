import logger from '../../utils/logger.js';
import { analyzeMarketStructure } from './marketStructureEngine.js';

// --- HELPERS ---
export function calculateATR(candles, period = 14) {
  if (!candles || candles.length < period + 1) return 0;
  const trs = candles.slice(1).map((c, i) => {
    const prev = candles[i];
    return Math.max(c.high - c.low, Math.abs(c.high - prev.close), Math.abs(c.low - prev.close));
  });
  return trs.slice(-period).reduce((sum, tr) => sum + tr, 0) / period;
}

export function findSwings(klines, lookback = 5) {
  const highs = [], lows = [];
  for (let i = lookback; i < klines.length - lookback; i++) {
    const ch = klines[i].high, cl = klines[i].low;
    let isHigh = true, isLow = true;
    for (let j = 1; j <= lookback; j++) {
      if (klines[i - j].high >= ch || klines[i + j].high > ch) isHigh = false;
      if (klines[i - j].low <= cl || klines[i + j].low < cl) isLow = false;
    }
    if (isHigh) highs.push({ price: ch, index: i });
    if (isLow) lows.push({ price: cl, index: i });
  }
  return { highs, lows };
}

// --- V5 UPGRADES (VPOC & VCP) ---
export function calculateVPOC(klines, bins = 20) {
  if (!klines || klines.length < 20) return null;
  const maxPrice = Math.max(...klines.map(k => k.high));
  const minPrice = Math.min(...klines.map(k => k.low));
  const binSize = (maxPrice - minPrice) / bins;
  if (binSize <= 0) return (maxPrice + minPrice) / 2;

  const volumeBins = new Array(bins).fill(0);
  klines.forEach(k => {
    const typicalPrice = (k.high + k.low + k.close) / 3;
    const binIndex = Math.max(0, Math.min(Math.floor((typicalPrice - minPrice) / binSize), bins - 1));
    volumeBins[binIndex] += k.volume;
  });

  let maxVol = -1, maxVolIndex = 0;
  volumeBins.forEach((vol, idx) => { if (vol > maxVol) { maxVol = vol; maxVolIndex = idx; } });
  return minPrice + (maxVolIndex * binSize) + (binSize / 2);
}

export function calculateSqueeze(klines, period = 20) {
  if (!klines || klines.length < period + 1) return { isSqueeze: false };
  const closes = klines.slice(-period).map(k => k.close);
  const sma20 = closes.reduce((a, b) => a + b, 0) / period;
  const stdDev20 = Math.sqrt(closes.reduce((sq, val) => sq + Math.pow(val - sma20, 2), 0) / period);
  const bbUpper = sma20 + (2 * stdDev20);
  const bbLower = sma20 - (2 * stdDev20);

  const atr20 = calculateATR(klines, period);
  const kcUpper = sma20 + (1.5 * atr20);
  const kcLower = sma20 - (1.5 * atr20);

  const isSqueeze = (bbUpper < kcUpper) && (bbLower > kcLower);
  return { isSqueeze, bbUpper, bbLower, kcUpper, kcLower };
}

// --- CORE SMC FUNCTIONS ---

export function detectLiquidity(klines) {
  if (!klines || klines.length < 20) return { internal: { highs: [], lows: [] }, external: { rangeHigh: 0, rangeLow: 0 }, liquidityZones: [] };
  const swings = findSwings(klines, 10);
  const sweeps = detectLiquiditySweeps(klines);

  const liquidityZones = [
    ...swings.highs.map(h => ({ price: h.price, type: 'BSL (Buy Side Liquidity)' })),
    ...swings.lows.map(l => ({ price: l.price, type: 'SSL (Sell Side Liquidity)' }))
  ];

  return {
    internal: {
      highs: swings.highs.map(h => h.price),
      lows: swings.lows.map(h => h.price)
    },
    external: {
      rangeHigh: Math.max(...klines.map(k => k.high)),
      rangeLow: Math.min(...klines.map(k => k.low))
    },
    liquidityZones,
    sweeps,
    stopHuntDetected: sweeps.length > 0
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
    const avgVolume = prevRange.reduce((sum, k) => sum + (k.volume || 0), 0) / prevRange.length;
    const tolerance = Math.max(current.close * 0.0002, (current.high - current.low) * 0.05);
    const body = Math.abs(current.close - current.open);
    const upperWick = current.high - Math.max(current.open, current.close);
    const lowerWick = Math.min(current.open, current.close) - current.low;
    const volumeOk = !avgVolume || current.volume >= avgVolume * 0.8;

    if (current.high > highest + tolerance && current.close < highest && upperWick >= body * 0.5 && volumeOk) {
      sweeps.push({ type: 'BEARISH_SWEEP', price: current.high, sweptLevel: highest, time: current.time ?? current.openTime });
    }
    if (current.low < lowest - tolerance && current.close > lowest && lowerWick >= body * 0.5 && volumeOk) {
      sweeps.push({ type: 'BULLISH_SWEEP', price: current.low, sweptLevel: lowest, time: current.time ?? current.openTime });
    }
  }
  return sweeps;
}

function detectStructureLegacy(klines, timeframe = '1h') {
  if (!klines || klines.length < 5) {
    return { trend: 'ranging', bos: false, choch: false, positionInZone: 0.5, rangeHigh: 0, rangeLow: 0 };
  }

  const lastCandle = klines[klines.length - 1];
  if (!lastCandle) return { trend: 'ranging', bos: false, choch: false, positionInZone: 0.5, rangeHigh: 0, rangeLow: 0 };

  const currentPrice = lastCandle.close;
  const recentRange = klines.slice(-Math.min(klines.length, 100));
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

  // BOS (Break of Structure) Profissional: Exige FECHAMENTO acima/abaixo da estrutura externa
  if (currentPrice > lastHigh) {
    trend = 'bullish';
    bos = true;
    logger.debug(`[SMC] BOS Bullish detectado por fechamento acima de ${lastHigh}`);
  } else if (currentPrice < lastLow) {
    trend = 'bearish';
    bos = true;
    logger.debug(`[SMC] BOS Bearish detectado por fechamento abaixo de ${lastLow}`);
  }

  // CHoCH ROBUSTO: Exige inversão fractal real (não apenas último candle)
  if (lastSweep && swings.highs.length >= 2 && swings.lows.length >= 2) {
    const lastTwoHighs = swings.highs.slice(-2);
    const lastTwoLows = swings.lows.slice(-2);

    // Bullish CHoCH: estava fazendo LH, agora fez HL + preço acima do último LH
    if (lastSweep.type === 'BULLISH_SWEEP') {
      const wasDowntrend = lastTwoHighs[1].price < lastTwoHighs[0].price;
      const madeHL = lastTwoLows[1].price > lastTwoLows[0].price;
      if (wasDowntrend && madeHL && currentPrice > lastTwoHighs[1].price) {
        choch = true;
        trend = 'bullish';
      }
    }

    // Bearish CHoCH: estava fazendo HL, agora fez LH + preço abaixo do último HL
    if (lastSweep.type === 'BEARISH_SWEEP') {
      const wasUptrend = lastTwoLows[1].price > lastTwoLows[0].price;
      const madeLH = lastTwoHighs[1].price < lastTwoHighs[0].price;
      if (wasUptrend && madeLH && currentPrice < lastTwoLows[1].price) {
        choch = true;
        trend = 'bearish';
      }
    }
  }

  return { trend, bos, choch, positionInZone, rangeHigh, rangeLow, lastHigh, lastLow };
}

export function detectStructure(klines, timeframe = '1h') {
  const structure = analyzeMarketStructure(klines, timeframe);
  if (structure.bos) {
    logger.debug(`[SMC] BOS ${structure.bosDirection} por fechamento estrutural em ${timeframe}`);
  }
  if (structure.choch) {
    logger.debug(`[SMC] CHOCH ${structure.chochDirection} por perda/recuperacao de estrutura protegida em ${timeframe}`);
  }
  return structure;
}

export function detectSmartMoneyZones(klines) {
  const orderBlocks = [];
  const fvgs = [];
  const lookback = klines.slice(-60);
  const atr = calculateATR(klines, 14);

  for (let i = 1; i < lookback.length - 3; i++) {
    const c1 = lookback[i - 1], c2 = lookback[i], c3 = lookback[i + 1];

    // FVG (Fair Value Gap) - Adicionado filtro de tamanho mínimo (volatilidade)
    const bullishGapSize = c3.low - c1.high;
    const bearishGapSize = c1.low - c3.high;
    if (c1.high < c3.low && bullishGapSize > (atr * 0.5)) {
      fvgs.push({ type: 'bullish', top: c3.low, bottom: c1.high, size: bullishGapSize });
    }
    if (c1.low > c3.high && bearishGapSize > (atr * 0.5)) {
      fvgs.push({ type: 'bearish', top: c1.low, bottom: c3.high, size: bearishGapSize });
    }

    // OB (Order Block) - Exige Displacement (movimento institucional forte de pelo menos 1.0x ATR)
    const next3 = lookback.slice(i + 1, i + 4);
    const moveSize = Math.abs(next3[next3.length - 1].close - c2.close);

    if (c2.close < c2.open && next3.every(c => c.close > c.open) && moveSize > atr) {
      orderBlocks.push({ type: 'bullish', top: c2.high, bottom: c2.low, midpoint: (c2.high + c2.low) / 2, volume_score: 1.2 });
    }
    if (c2.close > c2.open && next3.every(c => c.close < c.open) && moveSize > atr) {
      orderBlocks.push({ type: 'bearish', top: c2.high, bottom: c2.low, midpoint: (c2.high + c2.low) / 2, volume_score: 1.2 });
    }
  }

  // INVALIDAÇÃO: OBs mitigados (preço já retestou e atravessou a zona)
  const currentClosePrice = klines[klines.length - 1].close;
  const validOBs = orderBlocks.filter(ob => {
    if (ob.type === 'bullish') {
      return currentClosePrice > ob.bottom; // Ainda acima da zona
    } else {
      return currentClosePrice < ob.top; // Ainda abaixo da zona
    }
  });

  // INVALIDAÇÃO: FVGs preenchidos (preço já retornou e fechou o gap)
  const validFVGs = fvgs.filter(fvg => {
    if (fvg.type === 'bullish') {
      // FVG bullish preenchido se preço voltou e fechou abaixo do bottom
      return currentClosePrice > fvg.bottom;
    } else {
      // FVG bearish preenchido se preço voltou e fechou acima do top
      return currentClosePrice < fvg.top;
    }
  });

  const vpoc = calculateVPOC(klines);
  return { orderBlocks: validOBs, fairValueGaps: validFVGs, vpoc };
}

export function detectDerivativesAndVolume(klines, ticker, derivatives) {
  if (!klines || klines.length === 0) return { volumeSpike: false, volumeStrength: 'NORMAL', oiConfirmation: 'NEUTRAL' };

  const volumes = klines.slice(-20).map(k => k.volume);
  const avgVol = volumes.reduce((a, b) => a + b, 0) / volumes.length;
  const lastVol = klines[klines.length - 1].volume;

  const volumeSpike = lastVol > avgVol * 1.5;
  const volumeStrength = volumeSpike ? 'STRONG' : 'NORMAL';

  // Lógica simples de OI se disponível
  const oi = Number(derivatives?.openInterest || derivatives?.openInterestUsd || 0);
  const oiChangePct = Number(
    derivatives?.oiChangePct ??
    derivatives?.openInterestChangePct ??
    derivatives?.oiChange24h ??
    0
  );
  const oiConfirmation = oiChangePct > 2
    ? 'OI_EXPANDING'
    : oi > 0
      ? 'OI_PRESENT'
      : 'NEUTRAL';

  return {
    volumeSpike,
    volumeStrength,
    oiConfirmation,
    oiChangePct,
    fundingRate: derivatives?.fundingRate || 0,
    openInterest: oi
  };
}

// detectPatterns stub removido — usar patternEngine.js via index.js

export function calculateFinalScore(stages = {}, klines = [], htfBias = null, macd = null, mtf = null, options = {}) {
  let score = 2.0;  // Base neutra — requer confluência real para atingir threshold
  const stage1 = stages?.stage1 || {};
  const scoreBreakdown = [];
  const addScore = (points, reason) => {
    if (!Number.isFinite(points) || points === 0) return;
    score += points;
    scoreBreakdown.push({ points, reason });
  };

  // 🚀 ADX REGIME FILTER (O "Cérebro" Anti-Whipsaw)
  // Extraímos o ADX antecipadamente para definir a marcha do mercado
  const adx = stages?.adx?.value ?? stages?.adx?.adx ?? 0;
  const isRanging = adx > 0 && adx < 20;
  const isTrending = adx >= 25;
  const trend = stage1?.trend || 'ranging';
  const structuralRange = stage1?.regime === 'range' || stage1?.isRange === true || trend === 'ranging';
  const currentPrice = klines?.[klines.length - 1]?.close || 0;
  const atr = calculateATR(klines, 14) || (currentPrice * 0.01);
  const stage3 = stages?.stage3 || stages?.zones || {};
  const stage4 = stages?.stage4 || {};
  const recentRange = klines.slice(-10);
  const avgRangePct = currentPrice > 0 && recentRange.length > 0
    ? (recentRange.reduce((sum, k) => sum + (k.high - k.low), 0) / recentRange.length) / currentPrice
    : 0;
  const vol20 = klines.slice(-20).map(k => Number(k.volume || 0));
  const avgVol20 = vol20.length ? vol20.reduce((a, b) => a + b, 0) / vol20.length : 0;
  const avgVol5 = vol20.slice(-5).length ? vol20.slice(-5).reduce((a, b) => a + b, 0) / vol20.slice(-5).length : 0;
  const hardChopRegime = structuralRange
    && adx > 0
    && adx < 18
    && avgRangePct > 0
    && avgRangePct < 0.006
    && (!avgVol20 || avgVol5 <= avgVol20 * 0.9)
    && !stage4?.volumeSpike;

  // 1. ESTRUTURA (SMC) E REGIME
  if (hardChopRegime) {
    addScore(-2.5, 'hard_chop_regime_no_trade');
  }

  if (stage1.choch) {
    addScore(3.5, 'choch_after_liquidity');
  } else if (stage1.bos) {
    if (isRanging) {
      // ⚠️ PUNIÇÃO SEVERA: BOS em mercado lateral é caça de liquidez (Fakeout)
      addScore(-1.0, 'bos_in_low_adx_range');
      logger.debug(`[REGIME] BOS Penalizado (-1.0): ADX baixo (${adx.toFixed(1)}). Possível falso rompimento.`);
    } else {
      addScore(1.5, 'bos_continuation');
      if (isTrending) {
        addScore(0.75, 'bos_with_strong_adx');
      }
    }
  }

  if (stage1.phase === 'pullback' && trend !== 'ranging') {
    addScore(0.75, 'protected_structure_pullback');
  }

  // --- V5 UPGRADE: VCP SQUEEZE ---
  const squeezeData = calculateSqueeze(klines);
  if (squeezeData.isSqueeze) {
    // Squeeze é excelente tanto em tendência quanto em range
    addScore(1.5, 'volatility_squeeze');
    if (!options.backtestMode) {
      logger.info('[VCP] Compressao Squeeze detectada. Bonus bruto limitado pela familia momentum.');
    }
  }

  if (trend === 'bullish' && stage1.positionInZone < 0.4) {
    addScore(isTrending ? 2.5 : 2.0, 'bullish_discount_zone');
  }
  if (trend === 'bearish' && stage1.positionInZone > 0.6) {
    addScore(isTrending ? 2.5 : 2.0, 'bearish_premium_zone');
  }

  // SMC location: OB/FVG improves precision, but does not blind the scanner.
  const orderBlocks = stage3?.orderBlocks || [];
  const fairValueGaps = stage3?.fairValueGaps || [];
  const relevantOBs = trend === 'bullish'
    ? orderBlocks.filter(ob => ob.type === 'bullish')
    : trend === 'bearish'
      ? orderBlocks.filter(ob => ob.type === 'bearish')
      : [];
  const relevantFVGs = trend === 'bullish'
    ? fairValueGaps.filter(fvg => fvg.type === 'bullish')
    : trend === 'bearish'
      ? fairValueGaps.filter(fvg => fvg.type === 'bearish')
      : [];

  if (currentPrice > 0 && relevantOBs.length > 0) {
    const closestOB = relevantOBs.reduce((prev, curr) =>
      Math.abs(curr.midpoint - currentPrice) < Math.abs(prev.midpoint - currentPrice) ? curr : prev
    );
    const distToOB = Math.abs(currentPrice - closestOB.midpoint);
    const zoneBuffer = Math.max(atr * 0.75, currentPrice * 0.004);
    if (distToOB <= zoneBuffer) {
      addScore(0.9, 'price_near_relevant_order_block');
    } else {
      addScore(-0.35, 'price_extended_from_order_block');
    }
  } else if (trend !== 'ranging') {
    addScore(-0.25, 'missing_directional_order_block');
  }

  if (relevantFVGs.length > 0) {
    addScore(0.35, 'directional_fvg_present');
  }

  // Flow consolidado (Volume + OI como fator único — evita colinearidade)
  const hasVolumeFlow = stage4?.volumeSpike;
  const hasOIFlow = stage4?.oiConfirmation === 'OI_EXPANDING';
  if (hasVolumeFlow && hasOIFlow) {
    addScore(0.8, 'volume_and_oi_confluence');
  } else if (hasVolumeFlow || hasOIFlow) {
    addScore(0.4, 'partial_flow_confirmation');
  }

  const matchingFlow = trend === 'bearish' ? stages?.institutionalFlowShort : stages?.institutionalFlow;
  const opposingFlow = trend === 'bearish' ? stages?.institutionalFlow : stages?.institutionalFlowShort;
  if (matchingFlow?.score >= 7) {
    addScore(1.2, 'strong_matching_institutional_flow');
  } else if (matchingFlow?.score >= 4) {
    addScore(0.6, 'moderate_matching_institutional_flow');
  }
  if (opposingFlow?.score >= 7) {
    addScore(-0.45, 'opposing_institutional_flow');
  }

  // 🚀 PENALIZAÇÃO CRUZADA INSTITUCIONAL (Cross Penalty)
  // Trava a colinearidade limitando scores altos caso o fluxo indique manipulação contrária
  const instFlowScore = stages?.institutionalFlow?.score || 0;
  const instShortFlowScore = stages?.institutionalFlowShort?.score || 0;

  if (trend === 'bullish' && instShortFlowScore > instFlowScore + 2 && adx < 25) {
    addScore(-3.5, 'cross_penalty_bullish_structure_with_bearish_flow');
  }
  if (trend === 'bearish' && instFlowScore > instShortFlowScore + 2 && adx < 25) {
    addScore(-3.5, 'cross_penalty_bearish_structure_with_bullish_flow');
  }

  // 2. ALINHAMENTO HTF (4H/1D)
  if (htfBias) {
    if (trend === htfBias.stage1_4h.trend) addScore(isTrending ? 2.0 : 1.5, 'aligned_4h_bias');
    else if (htfBias.stage1_4h.trend !== 'ranging') addScore(-1.0, 'against_4h_bias');

    if (trend === htfBias.stage1_1d?.trend) addScore(0.5, 'aligned_1d_bias');
    else if (htfBias.stage1_1d?.trend && htfBias.stage1_1d.trend !== 'ranging') addScore(-0.5, 'against_1d_bias');
  }

  // MACD removido como fator independente (já contabilizado via institutional flow — anti-colinearidade)

  // 4. CONFLUÊNCIA MULTI-TIMEFRAME (MTF)
  if (mtf && mtf.score >= 60) {
    addScore(1.5, 'strong_multi_timeframe_confluence');
  } else if (mtf && mtf.score >= 35) {
    addScore(0.75, 'moderate_multi_timeframe_confluence');
  }

  // 6. EXAUSTÃO / REVERSAL CONTEXT
  const exhaustion = stages?.stage6?.exhaustionScore || 0;
  const divergenceType = stages?.stage6?.divergenceType || 'none';
  if (trend === 'bullish' && divergenceType === 'bearish') addScore(-1.0, 'bearish_divergence_against_long');
  if (trend === 'bearish' && divergenceType === 'bullish') addScore(-1.0, 'bullish_divergence_against_short');
  if (exhaustion > 0.75) addScore(-0.5, 'high_exhaustion');

  // 6.5. PATTERN ENGINE (Stage 5) — Padrões gráficos detectados
  const detectedPatterns = stages?.stage5?.patterns || [];
  if (detectedPatterns.length > 0) {
    // Pegar o padrão de maior confiança
    const bestPattern = detectedPatterns[0]; // já vem sorted por confidence desc
    const patternAligned =
      (trend === 'bullish' && bestPattern.direction === 'LONG') ||
      (trend === 'bearish' && bestPattern.direction === 'SHORT');
    const patternContraTrend =
      (trend === 'bullish' && bestPattern.direction === 'SHORT') ||
      (trend === 'bearish' && bestPattern.direction === 'LONG');

    if (bestPattern.confirmed && patternAligned) {
      addScore(1.2, `confirmed_pattern_aligned: ${bestPattern.name}`);
    } else if (bestPattern.confirmed && patternContraTrend) {
      addScore(-0.8, `confirmed_pattern_contra_trend: ${bestPattern.name}`);
    } else if (!bestPattern.confirmed && patternAligned) {
      addScore(0.5, `forming_pattern_aligned: ${bestPattern.name}`);
    }
  }

  // 7. PREMIUM/DISCOUNT FILTER (Fibo 50%) — migrado do backtest
  const fibLookback = Math.min(50, klines.length);
  const fibRecent = klines.slice(-fibLookback);
  const fibHigh = Math.max(...fibRecent.map(c => c.high));
  const fibLow = Math.min(...fibRecent.map(c => c.low));
  const fibMid = (fibHigh + fibLow) / 2;

  if (trend === 'bullish' && currentPrice > fibMid) {
    addScore(-0.5, 'premium_zone_long_penalty');
  } else if (trend === 'bullish' && currentPrice < fibMid) {
    addScore(0.5, 'discount_zone_long_bonus');
  }
  if (trend === 'bearish' && currentPrice < fibMid) {
    addScore(-0.5, 'discount_zone_short_penalty');
  } else if (trend === 'bearish' && currentPrice > fibMid) {
    addScore(0.5, 'premium_zone_short_bonus');
  }

  // 8. CANDLE COLOR CONFIRMATION — migrado do backtest
  const lastCandleForConfirm = klines[klines.length - 1];
  if (lastCandleForConfirm) {
    const isBullishCandle = lastCandleForConfirm.close > lastCandleForConfirm.open;
    if (trend === 'bullish' && !isBullishCandle) addScore(-0.3, 'no_bullish_candle_confirm');
    if (trend === 'bearish' && isBullishCandle) addScore(-0.3, 'no_bearish_candle_confirm');
  }

  const classifyFamily = (reason) => {
    if (/penalty|against|opposing|extended|missing|divergence|exhaustion|no_/.test(reason)) return 'penalty';
    if (/choch|bos|protected_structure/.test(reason)) return 'structure';
    if (/zone|order_block|fvg/.test(reason)) return 'location';
    if (/volume|oi|institutional_flow/.test(reason)) return 'flow';
    if (/4h|1d|multi_timeframe/.test(reason)) return 'htf';
    if (/squeeze|pattern/.test(reason)) return 'momentum';
    return 'penalty';
  };
  const caps = {
    structure: { value: 0, min: -1.5, max: 3.0 },
    location: { value: 0, min: -1.0, max: 2.0 },
    flow: { value: 0, min: -1.0, max: 2.0 },
    htf: { value: 0, min: -1.5, max: 2.0 },
    momentum: { value: 0, min: -1.0, max: 1.0 },
    penalty: { value: 0, min: -3.0, max: 0 }
  };
  for (const item of scoreBreakdown) {
    const family = classifyFamily(item.reason);
    item.family = family;
    caps[family].value += item.points;
  }
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const familyScores = Object.fromEntries(
    Object.entries(caps).map(([family, cfg]) => [family, clamp(cfg.value, cfg.min, cfg.max)])
  );
  const calibratedScore = clamp(
    2.0 + Object.values(familyScores).reduce((sum, value) => sum + value, 0),
    0,
    10
  );

  return {
    rawScore: calibratedScore,
    confidence: calibratedScore >= 8 ? 'high' : calibratedScore >= 6.5 ? 'medium' : 'low',
    breakdown: scoreBreakdown,
    familyScores,
    hardBlockers: hardChopRegime ? ['HARD_CHOP_REGIME'] : [],
    regime: {
      adx,
      avgRangePct,
      avgVol5,
      avgVol20,
      hardChop: hardChopRegime
    },
    uncappedScore: Math.max(0, Math.min(10, score))
  };
}
export function getAiSignal(klines, liq1h, liq4h, liq1d, scoreObj, stages, timeframe, macd, options = {}) {
  if (!klines || klines.length === 0) {
    return { signal: 'NO_TRADE', entry: 0, stopLoss: 0, confidenceScore: 0, reason: 'Dados ausentes' };
  }

  const lastCandle = klines[klines.length - 1];
  const currentPrice = lastCandle ? lastCandle.close : 0;

  const safeStages = stages || {};
  const stage1 = safeStages.stage1 || { trend: 'ranging' };
  const directionalDecision = safeStages.directionalDecision || scoreObj?.directionalDecision || null;
  const atr = calculateATR(klines, 14);

  let signal = 'NO_TRADE';
  let reason = directionalDecision?.primaryReason || scoreObj?.confidence || 'NO_TRADE';
  let executionBlocked = false;
  let executionBlocker = null;
  const executionWarnings = [];

  const backtestMode = options.backtestMode || false;

  if (scoreObj?.hardBlockers?.includes('HARD_CHOP_REGIME')) {
    return {
      signal: 'NO_TRADE',
      entry: 0,
      stopLoss: 0,
      takeProfit1: 0,
      takeProfit2: 0,
      takeProfit3: 0,
      confidenceScore: scoreObj.rawScore * 10,
      riskRewardRatio: 0,
      reason: 'HARD_CHOP_REGIME',
      tpSource: null,
      hasStructuralTP: false,
      executionBlocked: true,
      executionBlocker: 'HARD_CHOP_REGIME'
    };
  }

  if (directionalDecision?.signal === 'LONG' || directionalDecision?.signal === 'SHORT') {
    signal = directionalDecision.signal;
    reason = directionalDecision.primaryReason || `${directionalDecision.setupType}_${signal}`;
  } else if (directionalDecision?.signal === 'NO_TRADE') {
    signal = 'NO_TRADE';
    reason = directionalDecision.primaryReason || 'NO_TRADE';
    if (reason === 'RANGE_PREMOVEMENT_NO_EXECUTION') {
      logger.info('ðŸŽ¯ [RANGE RADAR] Setup lateral monitorado, sem execuÃ§Ã£o automÃ¡tica.');
    }
  } else if (scoreObj.rawScore >= 5.0) {
    if (stage1.trend !== 'ranging') {
      signal = stage1.trend === 'bullish' ? 'LONG' : 'SHORT';
    } else if (scoreObj.rawScore >= 7.5) {
      reason = 'RANGE_PREMOVEMENT_NO_EXECUTION';
      logger.info('🎯 [RANGE RADAR] Setup lateral monitorado, sem execução automática.');
    }
  }

  // --- 🛡️ HTF TREND GUARD (ABSOLUTE FILTER) ---
  const htfTrend = stages?.stage1_4h?.trend || stages?.htfBias?.trend4h || 'neutral';
  if (signal === 'SHORT' && htfTrend === 'bullish') {
    signal = 'NO_TRADE';
    reason = 'AGAINST_ASSET_4H_TREND';
    logger.warn(`🚫 [HTF GUARD] Short bloqueado em ${options.symbol || 'Asset'}: Tendência 4H é BULLISH.`);
  } else if (signal === 'LONG' && htfTrend === 'bearish') {
    signal = 'NO_TRADE';
    reason = 'AGAINST_ASSET_4H_TREND';
    logger.warn(`🚫 [HTF GUARD] Long bloqueado em ${options.symbol || 'Asset'}: Tendência 4H é BEARISH.`);
  }

  // --- 🛡️ SLIPPAGE GUARD (LATE ENTRY PREVENTION) ---
  if (signal !== 'NO_TRADE') {
    const obZones = stages?.stage3?.orderBlocks || stages?.zones?.orderBlocks || [];
    const relevantOBs = signal === 'LONG' ? obZones.filter(ob => ob.type === 'bullish') : obZones.filter(ob => ob.type === 'bearish');

    if (relevantOBs.length > 0) {
      // Busca o OB mais próximo para calcular o Pullback real
      const closestOB = relevantOBs.reduce((prev, curr) => {
        return Math.abs(curr.midpoint - currentPrice) < Math.abs(prev.midpoint - currentPrice) ? curr : prev;
      });

      const distToOB = Math.abs(currentPrice - closestOB.midpoint) / closestOB.midpoint;
      // Distancia do OB e um aviso de timing, nao um cancelamento automatico.
      // Breakouts validos frequentemente nao voltam ao OB; o executor ainda valida slippage real no momento da ordem.
      const warningDistancePct = Math.max(0.004, Math.min(0.015, (atr * 0.45) / currentPrice));
      const severeDistancePct = Math.max(0.018, Math.min(0.04, (atr * 1.2) / currentPrice));

      if (distToOB > severeDistancePct) {
        executionBlocked = true;
        executionBlocker = 'LATE_ENTRY_SEVERE';
        reason = 'LATE_ENTRY_SEVERE';
        if (!backtestMode) logger.info(`🚨 [TIMING GUARD] Execucao bloqueada. Preco escapou ${(distToOB * 100).toFixed(2)}% do OB (Severo ${(severeDistancePct * 100).toFixed(2)}%).`);
      } else if (distToOB > warningDistancePct) {
        executionWarnings.push('EXTENDED_FROM_ORDER_BLOCK');
        reason = 'EXTENDED_FROM_ORDER_BLOCK';
        if (!backtestMode) logger.info(`⚠️ [TIMING GUARD] Preco estendido ${(distToOB * 100).toFixed(2)}% do OB, mas sinal mantido para breakout/continuacao.`);
      }
    }
  }

  if (signal === 'NO_TRADE') {
    return {
      signal,
      entry: 0,
      stopLoss: 0,
      takeProfit1: 0,
      takeProfit2: 0,
      takeProfit3: 0,
      confidenceScore: scoreObj.rawScore * 10,
      riskRewardRatio: 0,
      reason,
      tpSource: null,
      hasStructuralTP: false,
      executionBlocked: true,
      executionBlocker: reason,
      executionWarnings
    };
  }

  // --- DINAMIC LIQUIDITY TARGETS ---
  const buffer = Math.max(atr * 0.5, currentPrice * 0.002); // Mín 0.2%, adaptado ao ATR

  const getClosestTarget = (zones, direction, minPrice, structure = null) => {
    // ✅ FIX: detectLiquidity() retorna { internal: { highs, lows }, ... }
    const highs = [...(zones?.internal?.highs || zones?.highs || [])];
    const lows = [...(zones?.internal?.lows || zones?.lows || [])];

    // 🚀 UPGRADE SMC: Ancorando alvos nos topos/fundos estruturais reais do timeframe
    if (structure) {
      if (structure.lastHigh) highs.push(structure.lastHigh);
      if (structure.rangeHigh) highs.push(structure.rangeHigh);
      if (structure.lastLow) lows.push(structure.lastLow);
      if (structure.rangeLow) lows.push(structure.rangeLow);
    }

    if (highs.length === 0 && lows.length === 0) return null;

    const candidates = direction === 'LONG'
      ? highs.filter(p => p > minPrice + buffer)
      : lows.filter(p => p < minPrice - buffer);

    if (candidates.length === 0) return null;
    return direction === 'LONG' ? Math.min(...candidates) : Math.max(...candidates);
  };

  // 1. STOP LOSS ESTRUTURAL (via Swing Points reais)
  // ✅ FIX: Usar findSwings() para achar pivôs reais em vez do min/max genérico
  const slSwings = findSwings(klines, 5);
  const recentSwingLows = slSwings.lows.filter(s => s.index >= klines.length - 30).map(s => s.price);
  const recentSwingHighs = slSwings.highs.filter(s => s.index >= klines.length - 30).map(s => s.price);

  // Fallback: se não há swing points recentes, usar min/max das últimas 20 velas
  const lastSwingLow = recentSwingLows.length > 0
    ? Math.min(...recentSwingLows)
    : Math.min(...klines.slice(-20).map(k => k.low));
  const lastSwingHigh = recentSwingHighs.length > 0
    ? Math.max(...recentSwingHighs)
    : Math.max(...klines.slice(-20).map(k => k.high));

  // 🚀 SL INSTITUCIONAL: Ancorado na "Protected Structure" do SMC para não ser caçado cedo
  const baseSlLong = stage1.protectedLow || lastSwingLow;
  const baseSlShort = stage1.protectedHigh || lastSwingHigh;

  let stopLoss = signal === 'LONG'
    ? Math.min(baseSlLong - (atr * 0.5), currentPrice - (currentPrice * 0.006))
    : Math.max(baseSlShort + (atr * 0.5), currentPrice + (currentPrice * 0.006));

  // Proteção contra Stop Loss muito longo (> 5%)
  const slPercent = Math.abs(currentPrice - stopLoss) / currentPrice;
  if (slPercent > 0.05) {
    stopLoss = signal === 'LONG' ? currentPrice * 0.95 : currentPrice * 1.05;
  }

  // 2. TAKE PROFITS BASEADOS EM LIQUIDEZ
  let tp1 = getClosestTarget(liq1h, signal, currentPrice, stage1);
  let tp2 = getClosestTarget(liq4h, signal, tp1 || currentPrice, stages?.stage1_4h);
  let tp3 = getClosestTarget(liq1d, signal, tp2 || tp1 || currentPrice, stages?.stage1_1d);
  const structuralTP1 = tp1;
  const structuralTP2 = tp2;
  const structuralTP3 = tp3;

  // 3. VALIDAÇÃO DE RR 3:1 (Mínimo Institucional)
  const riskAmount = Math.abs(currentPrice - stopLoss);
  const minTarget = currentPrice + (signal === 'LONG' ? riskAmount * 3 : -riskAmount * 3);

  let tpSource = 'Structural Liquidity';
  if (!tp1 || (signal === 'LONG' ? tp1 < minTarget : tp1 > minTarget)) {
    tp1 = minTarget;
    tpSource = 'Mathematical RR 3:1';
  }

  if (!tp2 || (signal === 'LONG' ? tp2 < tp1 : tp2 > tp1)) tp2 = signal === 'LONG' ? tp1 + (riskAmount * 1.5) : tp1 - (riskAmount * 1.5);
  if (!tp3 || (signal === 'LONG' ? tp3 < tp2 : tp3 > tp2)) tp3 = signal === 'LONG' ? tp2 + (riskAmount * 1.5) : tp2 - (riskAmount * 1.5);

  let tp1AdjustedForMinimum = false;

  // Validação final de Sanidade (TP > Entry para Long, etc)
  if (signal === 'LONG') {
    if (stopLoss >= currentPrice) stopLoss = currentPrice - (currentPrice * 0.01);
    const minOperationalTP = currentPrice + (currentPrice * 0.015);
    if (tp1 < minOperationalTP) {
      tp1 = minOperationalTP; // Mínimo 1.5% de alvo
      tpSource = 'Mathematical RR 3:1';
      tp1AdjustedForMinimum = true;
    }
  } else if (signal === 'SHORT') {
    if (stopLoss <= currentPrice) stopLoss = currentPrice + (currentPrice * 0.01);
    const minOperationalTP = currentPrice - (currentPrice * 0.015);
    if (tp1 > minOperationalTP) {
      tp1 = minOperationalTP; // Mínimo 1.5% de alvo
      tpSource = 'Mathematical RR 3:1';
      tp1AdjustedForMinimum = true;
    }
  }

  // --- 🛡️ ADR LIMIT GUARD (P0 PRIORIDADE) ---
  // Evitar Take Profits matemáticos inatingíveis limitando a 80% do Average Daily Range
  let adr = 0;
  if (stages?.klines1d && stages.klines1d.length > 1) {
    const dKlines = stages.klines1d.slice(-14);
    adr = dKlines.reduce((sum, c) => sum + (c.high - c.low), 0) / dKlines.length;
  } else {
    adr = atr * 4.89; // Aproximação determinística de ADR para array intradiário de 1H (~sqrt(24))
  }

  const maxAdrDistance = adr * 0.80;
  if (tpSource === 'Mathematical RR 3:1' && maxAdrDistance > 0) {
    const requestedDistance = Math.abs(tp1 - currentPrice);
    if (requestedDistance > maxAdrDistance) {
      tp1 = signal === 'LONG' ? currentPrice + maxAdrDistance : currentPrice - maxAdrDistance;
      executionWarnings.push('TP1_MATHEMATICAL_CAPPED_BY_ADR_80PCT');
      if (!options.backtestMode) logger.info(`🛡️ [ADR GUARD] TP1 Matemático excedia 80% do ADR. Ajustado para o teto realizável de ${(maxAdrDistance / currentPrice * 100).toFixed(2)}%.`);

      // Reajustar extensões TP2/TP3 se baseadas no TP1 anterior
      if (!structuralTP2) tp2 = signal === 'LONG' ? tp1 + (riskAmount * 1.5) : tp1 - (riskAmount * 1.5);
      if (!structuralTP3) tp3 = signal === 'LONG' ? tp2 + (riskAmount * 1.5) : tp2 - (riskAmount * 1.5);
    }
  }

  // Execução só é liberada quando o primeiro alvo continua estrutural após todas as validações.
  // TP2/TP3 estruturais ajudam a leitura, mas não justificam entrada se o primeiro saque é matemático.
  const higherStructuralTargets = [structuralTP2, structuralTP3].filter(Boolean);
  const hasHigherStructuralTargetBeyondMin = higherStructuralTargets.some(target =>
    signal === 'LONG' ? target >= minTarget : target <= minTarget
  );
  const directionalFlowScore = signal === 'LONG'
    ? Number(stages?.institutionalFlow?.score || 0)
    : Number(stages?.institutionalFlowShort?.score || 0);
  const adxValue = Number(stages?.adx?.value || stages?.adx?.adx || 0);
  const stage4Flow = stages?.stage4 || {};
  const hasStrongFlowOrTrend =
    directionalFlowScore >= 6 ||
    stage4Flow.volumeSpike === true ||
    stage4Flow.oiConfirmation === 'OI_EXPANDING' ||
    adxValue >= 25;
  const structuralContinuationOk =
    stage1.trend !== 'ranging' &&
    (stage1.bos || stage1.choch || stages?.stage1_4h?.trend === stage1.trend);

  // 🚀 UPGRADE: Aliviando restrição extrema sobre alvos matemáticos
  // Se o score for alto e o fluxo direcional for claro, permite o trade mesmo sem um alvo estrutural óbvio (ex: price discovery)
  const qualifiedMathematicalTP =
    tpSource === 'Mathematical RR 3:1' &&
    scoreObj.rawScore >= 8.2 &&
    riskAmount > 0 &&
    hasStrongFlowOrTrend &&
    structuralContinuationOk &&
    !executionBlocked;

  const hasStructuralTP1 = tpSource === 'Structural Liquidity' && Boolean(structuralTP1) && !tp1AdjustedForMinimum;
  const hasAnyStructuralTP = Boolean(structuralTP1 || structuralTP2 || structuralTP3);
  const hasQualifiedTarget = hasStructuralTP1 || qualifiedMathematicalTP;
  const targetExecutionBlocked = !hasQualifiedTarget;
  if (targetExecutionBlocked) {
    executionBlocked = true;
    executionBlocker = tpSource === 'Mathematical RR 3:1'
      ? 'TP1_MATHEMATICAL_NOT_EXECUTABLE'
      : 'NO_STRUCTURAL_LIQUIDITY_TARGET';
    reason = executionBlocker;
  } else if (qualifiedMathematicalTP) {
    executionWarnings.push('TP1_MATHEMATICAL_ALLOWED_WITH_STRUCTURAL_TP2_TP3');
    reason = 'QUALIFIED_MATHEMATICAL_TP1_STRUCTURAL_EXTENSION';
  }

  return {
    signal,
    entry: currentPrice,
    stopLoss,
    takeProfit1: tp1,
    takeProfit2: tp2,
    takeProfit3: tp3,
    confidenceScore: scoreObj.rawScore * 10,
    riskRewardRatio: Math.abs(tp1 - currentPrice) / Math.abs(currentPrice - stopLoss),
    reason: reason,
    tpSource,
    hasStructuralTP: hasQualifiedTarget,
    hasStructuralTP1,
    hasAnyStructuralTP,
    hasHigherStructuralTarget: hasHigherStructuralTargetBeyondMin,
    qualifiedMathematicalTP,
    management: {
      partialAtR: 1.0,
      partialWeight: 0.5,
      breakevenAtR: 0.7,
      tp1_weight: 0.20,
      tp2_weight: 0.15,
      tp3_weight: 0.15
    },
    executionBlocked,
    executionBlocker,
    executionWarnings
  };
}

// analyze() removido — versão simplificada sem safeSlice representava risco de repaint.
// Usar analyzeAsset() no index.js que aplica safeSlice corretamente.
