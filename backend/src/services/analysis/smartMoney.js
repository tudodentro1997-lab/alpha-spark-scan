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
  const lookbackSMC = Math.min(klines.length - 1, 40); // ✅ Aumentado de 15 para 40 para capturar tendências estabelecidas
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

  // 1. GATEKEEPER: Estrutura Institucional (BOS/CHoCH ou Tendência Forte)
  const hasStructure = stage1.lastBOS || stage1.lastCHoCH;
  const isTrending = stage1.trend !== 'ranging';

  if (!hasStructure && !isTrending) {
    return { confidence: 'none', rawScore: 0, reason: 'Aguardando quebra de estrutura (BOS/CHoCH) ou tendência clara.' };
  }

  const direction = stage1.trend === 'bearish' ? 'SHORT' : 'LONG';
  let detailedConfluences = [];
  let reasonTokens = [];
  
  // Base Score: 5.0 se tiver quebra recente, 3.0 se apenas tendência estabelecida
  let confidenceScore = hasStructure ? 5.0 : 3.0;
  if (!hasStructure && isTrending) {
    detailedConfluences.push(`Tendência de ${direction === 'LONG' ? 'ALTA' : 'BAIXA'} estabelecida (sem quebra recente)`);
  }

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
  
  if (stage3.orderBlocks.length > 0) {
    const atrForOB = calculateATR(klines, 14) || (lastPrice * 0.005);
    const relevantOB = stage3.orderBlocks.find(ob => ob.type === (direction === 'LONG' ? 'bullish' : 'bearish'));
    if (relevantOB) {
      const distToOB = direction === 'LONG'
        ? lastPrice - relevantOB.top   // preço acima do topo do OB bullish = longe
        : relevantOB.bottom - lastPrice; // preço abaixo do fundo do OB bearish = longe
      const isInsideOB = distToOB <= 0; // preço dentro do OB
      const isNearOB   = Math.abs(distToOB) <= atrForOB * 1.5; // dentro de 1.5 ATR
      
      if (isInsideOB) {
        confidenceScore += 2.5; // ✅ Entrada DENTRO do OB = máxima precisão
        detailedConfluences.push(`✅ Preço DENTRO do Order Block (${relevantOB.type}) — entrada de alta precisão`);
      } else if (isNearOB) {
        confidenceScore += 1.5; // Próximo do OB = bom
        detailedConfluences.push(`Order Block (${relevantOB.type}) próximo — boa zona de interesse`);
      } else {
        confidenceScore += 0.5; // OB existe mas está longe
        detailedConfluences.push(`Order Block (${relevantOB.type}) distante — monitorar`);
      }
    } else {
      confidenceScore += 0.5; // OB do lado oposto
      detailedConfluences.push('Order Block detectado (lado oposto)');
    }
  }
  if (stage3.fairValueGaps.length > 0) { confidenceScore += 0.5; detailedConfluences.push('Presença de FVG (Imbalanço)'); }

  // 5. ADX GATEKEEPER — Bloqueia mercado sem tendência (simétrico LONG e SHORT)
  const adxValue = stages.adx?.value || 0;
  if (adxValue < 20) {
    // ADX < 20 = mercado lateral = sinais falsos garantidos para AMBOS os lados
    return {
      confidence: 'none',
      rawScore: 0,
      reason: `Mercado sem tendência (ADX ${adxValue.toFixed(1)} < 20). Nenhuma operação aberta — nem LONG nem SHORT.`,
      detailedConfluences: [],
      blockedByExhaustion: false,
    };
  }

  // 5b. PADRÕES E FLUXO (Stage 4 & 5)
  if (stage5.score > 0) { confidenceScore += 1.0; detailedConfluences.push(`Padrão gráfico ${stage5.dominantPattern.name} confirmado`); }
  if (stage4.volumeStrength === 'STRONG') { confidenceScore += 1.0; detailedConfluences.push('Volume Institucional Acima da Média'); }
  
  if (adxValue > 25) {
    const adxBonus = adxValue > 40 ? 1.5 : 0.8;
    confidenceScore += adxBonus;
    detailedConfluences.push(`Tendência com Forte Momentum (ADX: ${adxValue.toFixed(1)})`);
  }

  // 5c. MACD NO SCORE (simétrico para LONG e SHORT)
  if (macdData) {
    const hist = macdData.histogram || 0;
    const prevHist = macdData.previousHistogram || 0;
    const histGrowing = hist > prevHist; // Momentum crescente
    const histShrinking = hist < prevHist; // Momentum enfraquecendo

    if (direction === 'LONG') {
      if (hist > 0 && histGrowing) {
        confidenceScore += 1.0;
        detailedConfluences.push('📈 MACD histograma positivo e crescendo (momentum de LONG confirmado)');
      } else if (hist > 0 && !histGrowing) {
        confidenceScore += 0.3;
        detailedConfluences.push('MACD positivo mas enfraquecendo (LONG com cautela)');
      } else if (hist < 0) {
        confidenceScore -= 0.8;
        detailedConfluences.push('⚠️ MACD negativo contrariando LONG');
      }
    } else { // SHORT
      if (hist < 0 && histShrinking) {
        confidenceScore += 1.0;
        detailedConfluences.push('📉 MACD histograma negativo e caindo (momentum de SHORT confirmado)');
      } else if (hist < 0 && !histShrinking) {
        confidenceScore += 0.3;
        detailedConfluences.push('MACD negativo mas enfraquecendo (SHORT com cautela)');
      } else if (hist > 0) {
        confidenceScore -= 0.8;
        detailedConfluences.push('⚠️ MACD positivo contrariando SHORT');
      }
    }
  }

  // 5d. Fluxo Institucional (LONG)
  const instFlow = stages.institutionalFlow;
  if (instFlow) {
    if (instFlow.signal === 'STRONG_LONG' && direction === 'LONG') {
      confidenceScore += 1.5;
      detailedConfluences.push('🔥 Fluxo Institucional FORTE confirmando LONG (Volume + Breakout)');
    } else if (instFlow.signal === 'MODERATE_LONG' && direction === 'LONG') {
      confidenceScore += 0.8;
      detailedConfluences.push('📈 Fluxo Institucional moderado confirmando LONG');
    }
    if (instFlow.shortSqueeze) {
      confidenceScore += 1.0;
      detailedConfluences.push('⚡ Short Squeeze detectado — combustível para alta');
    }
    // Penalidade simétrica: Fluxo FORTE de LONG quando estamos em SHORT
    if (instFlow.signal === 'STRONG_LONG' && direction === 'SHORT') {
      confidenceScore -= 1.0;
      detailedConfluences.push('⚠️ Fluxo comprador FORTE resistindo ao SHORT');
    }
  }
  // Fluxo Institucional (SHORT)
  const instFlowShort = stages.institutionalFlowShort;
  if (instFlowShort) {
    if (instFlowShort.signal === 'STRONG_SHORT' && direction === 'SHORT') {
      confidenceScore += 1.5;
      detailedConfluences.push('🔥 Fluxo Institucional FORTE confirmando SHORT');
    } else if (instFlowShort.signal === 'MODERATE_SHORT' && direction === 'SHORT') {
      confidenceScore += 0.8;
      detailedConfluences.push('📉 Fluxo Institucional moderado confirmando SHORT');
    }
    // Penalidade simétrica: Fluxo FORTE de SHORT quando estamos em LONG
    if (instFlowShort.signal === 'STRONG_SHORT' && direction === 'LONG') {
      confidenceScore -= 1.0;
      detailedConfluences.push('⚠️ Fluxo vendedor FORTE resistindo ao LONG');
    }
    if (instFlowShort.longSqueeze) {
      confidenceScore += 1.0;
      detailedConfluences.push('⚡ Long Squeeze detectado — combustível para queda');
    }
  }

  // 6. FUNDING RATE — Simétrico e com veto extremo para AMBOS os lados
  const fr = stage4.fundingRate || 0;
  const FR_HIGH_WARN  =  CONFIG.fundingRate_high  || 0.0003;  // +0.03% — penalidade leve LONG
  const FR_LOW_WARN   =  CONFIG.fundingRate_low   || -0.0003; // -0.03% — penalidade leve SHORT
  const FR_EXTREME_LONG  =  0.001;  // +0.1% — Funding extremo: LONGs pagando muito → veto LONG
  const FR_EXTREME_SHORT = -0.001;  // -0.1% — Funding extremo: SHORTs pagando muito → Short Squeeze, veto SHORT

  if (direction === 'LONG') {
    if (fr >= FR_EXTREME_LONG) {
      // Funding extremamente alto: todo mercado está comprado = risco de cascata de liquidação
      return { confidence: 'none', rawScore: 0, reason: `Funding extremo positivo (${(fr*100).toFixed(4)}%) — LONG vetado. Risco crítico de Long Squeeze.`, detailedConfluences: [], blockedByExhaustion: false };
    } else if (fr > FR_HIGH_WARN) {
      confidenceScore -= 1.5;
      detailedConfluences.push(`Funding alto (+${(fr*100).toFixed(4)}%) — Risco de Long Squeeze`);
    }
  } else { // SHORT
    if (fr <= FR_EXTREME_SHORT) {
      // Funding extremamente negativo: todo mercado está vendido = Short Squeeze iminente
      return { confidence: 'none', rawScore: 0, reason: `Funding extremo negativo (${(fr*100).toFixed(4)}%) — SHORT vetado. Risco crítico de Short Squeeze.`, detailedConfluences: [], blockedByExhaustion: false };
    } else if (fr < FR_LOW_WARN) {
      confidenceScore -= 1.5;
      detailedConfluences.push(`Funding negativo (${(fr*100).toFixed(4)}%) — Risco de Short Squeeze`);
    }
  }

  // 7. EXAUSTÃO E DIVERGÊNCIA (Stage 6 - Penalidades)
  let exhaustionPenalty = 0;
  let blockedByExhaustion = false;
  let scoreAdjustmentReason = null;

  if (stages.stage6) {
    const s6 = stages.stage6;
    
    if (s6.isWeakening) {
      exhaustionPenalty -= 2.0;
      detailedConfluences.push('⚠️ Perda de Momentum (Exaustão)');
    }
    
    if (s6.divergenceType === 'bearish' && direction === 'LONG') {
      exhaustionPenalty -= 3.0;
      detailedConfluences.push('🚨 Divergência Bearish contra LONG');
    } else if (s6.divergenceType === 'bullish' && direction === 'SHORT') {
      exhaustionPenalty -= 3.0;
      detailedConfluences.push('🚨 Divergência Bullish contra SHORT');
    }
    
    if (s6.exhaustionScore > 0.7) {
      exhaustionPenalty -= 1.5;
      detailedConfluences.push('⚠️ Nível de Exaustão Crítico (>70%)');
    }

    // As penalidades são limitadas a -5.0 no total
    exhaustionPenalty = Math.max(-5.0, exhaustionPenalty);
    confidenceScore += exhaustionPenalty;

    // Bloqueio de upgrade para 'high_confidence'
    if (s6.isWeakening || s6.exhaustionScore > 0.6) {
      blockedByExhaustion = true;
    }
  }

  // Converter para Confidence Level
  let confidence = 'low';
  let finalScore = Math.max(0, Math.min(10, confidenceScore));
  
  // 8. BLOQUEIO DE EXECUÇÃO ELITE (Rebaixamento)
  if (finalScore >= 8.0 && stages.stage6) {
    const s6 = stages.stage6;
    if ((s6.divergenceType === 'bearish' && direction === 'LONG') || 
        (s6.divergenceType === 'bullish' && direction === 'SHORT')) {
      finalScore = 7.9;
      scoreAdjustmentReason = 'Rebaixado de Elite (7.9) devido à divergência de reversão ativa.';
      detailedConfluences.push(scoreAdjustmentReason);
    }
  }
  
  if (finalScore >= 8.0 && !blockedByExhaustion) {
    confidence = 'high';
  } else if (finalScore >= 6.0) {
    confidence = 'medium';
  }

  return {
    confidence,
    rawScore: finalScore,
    reason: detailedConfluences.length > 0 ? detailedConfluences.join(' + ') : 'Estrutura Base Confirmada',
    detailedConfluences,
    blockedByExhaustion,
    scoreAdjustmentReason
  };
}


function calculateBollingerBands(closes, period = 20, stdDev = 2) {
  if (closes.length < period) return null;
  const recent = closes.slice(-period);
  const middle = recent.reduce((a, b) => a + b, 0) / period;
  const variance = recent.reduce((a, b) => a + Math.pow(b - middle, 2), 0) / period;
  const std = Math.sqrt(variance);
  const upper = middle + (stdDev * std);
  const lower = middle - (stdDev * std);
  const width = middle > 0 ? (upper - lower) / middle : 0;
  return { middle, upper, lower, width };
}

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

  // ── FILTRO FINAL: ANTI-ENTRADA BURRA (OVEREXTENDED VIA BOLLINGER BANDS) ─────
  const atrLast = calculateATR(klines, 14);
  const closes = klines.map(k => k.close);
  
  const bb = calculateBollingerBands(closes, 20, 2);
  let bbWidth = 0;
  let bbPosition = 'inside';
  let breakoutMode = false;

  if (bb) {
    bbWidth = parseFloat(bb.width.toFixed(4));
    const isExpanding = bb.width >= 0.04;
    
    if (direction === 'LONG') {
      if (lastPrice > bb.upper) {
        bbPosition = 'above_upper';
        if (lastPrice > bb.upper * 1.03) {
          return { signal: 'NO_TRADE', score, reason: 'Extensão excessiva (>3% acima da Banda Superior).', confidence: 'none' };
        }
        if (!isExpanding) {
          return { signal: 'NO_TRADE', score, reason: 'FOMO em banda estreita (Preço acima da Banda Superior sem expansão).', confidence: 'none' };
        }
        breakoutMode = true; // Breakout institucional válido
      } else if (lastPrice < bb.lower) {
        bbPosition = 'below_lower';
      }
    } else { // SHORT
      if (lastPrice < bb.lower) {
        bbPosition = 'below_lower';
        if (lastPrice < bb.lower * 0.97) {
          return { signal: 'NO_TRADE', score, reason: 'Extensão excessiva (>3% abaixo da Banda Inferior).', confidence: 'none' };
        }
        if (!isExpanding) {
          return { signal: 'NO_TRADE', score, reason: 'FOMO em banda estreita (Preço abaixo da Banda Inferior sem expansão).', confidence: 'none' };
        }
        breakoutMode = true; // Breakdown institucional válido
      } else if (lastPrice > bb.upper) {
        bbPosition = 'above_upper';
      }
    }
  }

  // ── CONFIRMAÇÃO DE MOMENTUM (ANTI-FOMO) ──────────────────────────────
  const isGreen = lastCandle.close > lastCandle.open;
  const candleConfirms = (direction === 'LONG') ? isGreen : !isGreen;

  // ✅ FIX: Não bloquear análise manual por candle não confirmado.
  // Em vez de NO_TRADE, marcamos como "pendente de confirmação" e ajustamos a entrada
  // para o nível de pullback ideal (não a mercado).
  let pendingConfirmation = false;
  if (!candleConfirms) {
    pendingConfirmation = true;
    // Não retornamos NO_TRADE — a análise continua com uma nota de atenção
  }

  // Entrada: a mercado se confirmado, ou no pullback se não confirmado
  let entry = pendingConfirmation
    ? (direction === 'LONG' ? lastPrice - (atrLast * 0.3) : lastPrice + (atrLast * 0.3))
    : lastPrice;

  // ── NOVO STOP: HIERARQUIA ESTRUTURAL (OB -> CHoCH -> SWEEP) ─────────
  let stopLoss;
  let slAnchor = 'swing_fallback';

  const orderBlocks = stages.stage3?.orderBlocks || [];
  const currentOB = orderBlocks.find(ob => ob.type === (direction === 'LONG' ? 'bullish' : 'bearish'));
  const lastChoch = stages.stage1?.lastCHoCH;

  if (direction === 'LONG') {
    // 1. Âncora Primária: Order Block
    if (currentOB && (entry - currentOB.bottom) <= (atrLast * 3)) {
      stopLoss = currentOB.bottom - (atrLast * 0.3);
      slAnchor = 'order_block';
    } 
    // 2. Âncora Secundária: CHoCH
    else if (lastChoch && (entry - lastChoch.price) <= (atrLast * 4)) {
      stopLoss = lastChoch.price - (atrLast * 0.3);
      slAnchor = 'choch';
    } 
    // 3. Âncora Terciária: Mínima das últimas 10 velas
    else {
      const recent10 = klines.slice(-10);
      const sweepLow = Math.min(...recent10.map(c => c.low));
      stopLoss = sweepLow - (atrLast * 0.3);
      slAnchor = 'swing_fallback';
    }
  } else { // SHORT
    // 1. Âncora Primária: Order Block
    if (currentOB && (currentOB.top - entry) <= (atrLast * 3)) {
      stopLoss = currentOB.top + (atrLast * 0.3);
      slAnchor = 'order_block';
    } 
    // 2. Âncora Secundária: CHoCH
    else if (lastChoch && (lastChoch.price - entry) <= (atrLast * 4)) {
      stopLoss = lastChoch.price + (atrLast * 0.3);
      slAnchor = 'choch';
    } 
    // 3. Âncora Terciária: Máxima das últimas 10 velas
    else {
      const recent10 = klines.slice(-10);
      const sweepHigh = Math.max(...recent10.map(c => c.high));
      stopLoss = sweepHigh + (atrLast * 0.3);
      slAnchor = 'swing_fallback';
    }
  }

  // ── Validações Obrigatórias de Risco ─────────
  let risk = Math.abs(entry - stopLoss);

  // ✅ VALIDAÇÃO CRÍTICA: SL deve estar SEMPRE do lado correto da entrada
  // Para SHORT: SL deve ser MAIOR que a entrada (acima do preço)
  // Para LONG:  SL deve ser MENOR que a entrada (abaixo do preço)
  if (direction === 'SHORT' && stopLoss <= entry) {
    // SL está abaixo ou igual à entrada num SHORT — erro fatal que causaria perdas imediatas!
    const recent10 = klines.slice(-10);
    const swingHigh = Math.max(...recent10.map(c => c.high));
    stopLoss = Math.max(swingHigh, entry + atrLast) + (atrLast * 0.3);
    slAnchor = 'forced_swing_high';
    risk = Math.abs(stopLoss - entry);
  }
  if (direction === 'LONG' && stopLoss >= entry) {
    // SL está acima ou igual à entrada num LONG — erro fatal!
    const recent10 = klines.slice(-10);
    const swingLow = Math.min(...recent10.map(c => c.low));
    stopLoss = Math.min(swingLow, entry - atrLast) - (atrLast * 0.3);
    slAnchor = 'forced_swing_low';
    risk = Math.abs(entry - stopLoss);
  }

  if (risk > atrLast * 5) {
    return { signal: 'NO_TRADE', score, reason: `Risco excessivo no Stop Loss (> 5x ATR). Risco atual: ${(risk/atrLast).toFixed(1)}x ATR.`, confidence: 'none' };
  }
  
  if (risk < atrLast * 0.5) {
    risk = atrLast * 0.5;
    stopLoss = direction === 'LONG' ? entry - risk : entry + risk;
  }

  if (risk === 0) return { signal: 'NO_TRADE', score, reason: 'Risco inválido (SL na Entrada).' };


  // ── TAKE PROFIT DINÂMICO INSTITUCIONAL (Ancorado à Liquidez) ──

  // 1. Calcular Fallbacks (Matemática Fixa)
  // ✅ Melhoria: TP1 em 1R (mínimo para breakeven), TP2 em 2R, TP3 em 4R (runner de alta probabilidade)
  const tp1_fb = direction === 'LONG' ? entry + (risk * 1.0) : entry - (risk * 1.0);
  const tp2_fb = direction === 'LONG' ? entry + (risk * 2.0) : entry - (risk * 2.0);
  const tp3_fb = direction === 'LONG' ? entry + (risk * 4.0) : entry - (risk * 4.0); // ✅ Elevado de 3R para 4R

  let takeProfit1, takeProfit2, takeProfit3;
  let tpSource = 'liquidity'; // 'liquidity' ou 'atr_fallback'

  // Helper para buscar a zona de liquidez mais próxima e válida (R:R mínimo)
  const getValidZone = (zones, referencePrice, minRR) => {
    if (!zones || !Array.isArray(zones)) return null;
    const targetType = direction === 'LONG' ? 'high_liq' : 'low_liq';
    const validZones = zones.filter(z => z.type === targetType);
    
    let bestPrice = null;
    let closestDist = Infinity;

    for (const z of validZones) {
      if (direction === 'LONG' && z.price <= referencePrice) continue;
      if (direction === 'SHORT' && z.price >= referencePrice) continue;

      const rewardAmount = Math.abs(z.price - entry);
      const rr = rewardAmount / risk;
      if (rr < minRR) continue;

      const dist = Math.abs(z.price - referencePrice);
      if (dist < closestDist) {
        closestDist = dist;
        bestPrice = z.price;
      }
    }
    return bestPrice;
  };

  // 2. Definir TP1 (Alvo: Liquidez 1H)
  takeProfit1 = getValidZone(stage2_exec?.liquidityZones, entry, 0.8);
  if (!takeProfit1) {
    takeProfit1 = tp1_fb;
    tpSource = 'atr_fallback';
  }

  // 3. Definir TP2 (Alvo: Liquidez 4H)
  takeProfit2 = getValidZone(stage2_4h?.liquidityZones, takeProfit1, 1.2);
  if (!takeProfit2) {
    // Garante que o TP2 fique acima/abaixo do TP1
    takeProfit2 = direction === 'LONG' 
      ? Math.max(tp2_fb, takeProfit1 + (risk * 0.5)) 
      : Math.min(tp2_fb, takeProfit1 - (risk * 0.5));
    tpSource = 'atr_fallback';
  }

  // 4. Definir TP3 (Alvo: Liquidez 1D)
  takeProfit3 = getValidZone(stage2_1d?.liquidityZones, takeProfit2, 2.0);
  if (!takeProfit3) {
    // Busca FVGs extremos do 1H se 1D falhar (Stage 3)
    const fvgs = stages.stage3?.fairValueGaps;
    const validFvg = getValidZone(
      fvgs?.map(f => ({ price: direction === 'LONG' ? f.bottom : f.top, type: direction === 'LONG' ? 'high_liq' : 'low_liq' })), 
      takeProfit2, 
      2.0
    );
    
    if (validFvg) {
      takeProfit3 = validFvg;
    } else {
      takeProfit3 = direction === 'LONG' 
        ? Math.max(tp3_fb, takeProfit2 + (risk * 1.0)) 
        : Math.min(tp3_fb, takeProfit2 - (risk * 1.0));
      tpSource = 'atr_fallback';
    }
  }

  // ── FILTRO RSI GRADUADO (baseado em melhores práticas SMC) ────────────
  // ✅ Pesquisa: RSI não deve ser bloqueio absoluto em trending markets.
  // Em tendência forte, RSI fica 70-85 por horas — melhores continuations acontecem aí.
  // Abordagem correta: penalidade/bônus graduado + divergência como alerta de exaustão.
  const closesForRsi = klines.map(k => k.close);
  const rsiNow = (() => {
    const c = closesForRsi.slice(-16);
    if (c.length < 15) return 50;
    let gains = 0, losses = 0;
    for (let i = 1; i <= 14; i++) {
      const d = c[i] - c[i - 1];
      if (d > 0) gains += d; else losses -= d;
    }
    const ag = gains / 14, al = losses / 14;
    return al === 0 ? 100 : 100 - 100 / (1 + ag / al);
  })();

  // Bloqueio APENAS em extremos absolutos (RSI > 85 ou < 15) onde momentum é insustentável
  if (direction === 'LONG' && rsiNow > 85) {
    return { signal: 'NO_TRADE', score, reason: `RSI extremo (${rsiNow.toFixed(1)}) — momentum insustentável. Aguardar normalização abaixo de 80.`, confidence: 'none' };
  }
  if (direction === 'SHORT' && rsiNow < 15) {
    return { signal: 'NO_TRADE', score, reason: `RSI extremo (${rsiNow.toFixed(1)}) — oversold absoluto. Aguardar recuperação acima de 20.`, confidence: 'none' };
  }

  // Penalidade graduada quando RSI está em zona de sobrecompra/sobrevenda (não bloqueia)
  // Bônus quando RSI está na zona ideal de momentum confirmando a direção
  // Baseado em: "Use RSI como timing tool, not standalone signal" (melhores práticas SMC)
  if (direction === 'LONG') {
    if (rsiNow > 72 && rsiNow <= 85) {
      score = Math.max(0, score - 0.5); // Leve penalidade — pode continuar em trending
      detailedConfluences?.push?.(`⚠️ RSI em zona de sobrecompra (${rsiNow.toFixed(0)}) — monitorar exaustão`);
    } else if (rsiNow >= 50 && rsiNow <= 65) {
      score = Math.min(10, score + 0.3); // Bônus — zona ideal de momentum bullish
      detailedConfluences?.push?.(`✅ RSI em zona ideal para LONG (${rsiNow.toFixed(0)})`);
    }
  } else { // SHORT
    if (rsiNow < 28 && rsiNow >= 15) {
      score = Math.max(0, score - 0.5); // Leve penalidade
      detailedConfluences?.push?.(`⚠️ RSI em zona de sobrevenda (${rsiNow.toFixed(0)}) — monitorar squeeze`);
    } else if (rsiNow >= 35 && rsiNow <= 50) {
      score = Math.min(10, score + 0.3); // Bônus — zona ideal de momentum bearish
      detailedConfluences?.push?.(`✅ RSI em zona ideal para SHORT (${rsiNow.toFixed(0)})`);
    }
  }

  // ── R:R Gate (1.5x mínimo) ──
  const reward = Math.abs(takeProfit2 - entry);
  const riskRewardRatio = risk > 0 ? reward / risk : 0;
  const minRR = breakoutMode ? 1.0 : 1.5;
  
  // Validação adicional: TP deve estar do lado correto da entrada
  if (direction === 'SHORT' && (takeProfit1 >= entry || takeProfit2 >= entry)) {
    signal = 'NO_TRADE';
    reason = 'TP de SHORT está acima da entrada — configuração inválida. Aguardar estrutura válida.';
  } else if (direction === 'LONG' && (takeProfit1 <= entry || takeProfit2 <= entry)) {
    signal = 'NO_TRADE';
    reason = 'TP de LONG está abaixo da entrada — configuração inválida. Aguardar estrutura válida.';
  } else if (signal !== 'NO_TRADE' && riskRewardRatio < minRR) {
    signal = 'NO_TRADE';
    reason = `R:R insuficiente (${riskRewardRatio.toFixed(2)}x < ${minRR}x mínimo). Aguardar melhor posicionamento.`;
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
    reason: pendingConfirmation
      ? `⏳ [AGUARDAR CONFIRMAÇÃO] ${generateDetailedReason(signal, score, detailedConfluences, stage1)} — Entrada ideal em pullback (~${entry.toFixed(4)})`
      : breakoutMode
        ? `🚀 [BREAKOUT INSTITUCIONAL] ${generateDetailedReason(signal, score, detailedConfluences, stage1)}`
        : generateDetailedReason(signal, score, detailedConfluences, stage1),
    pendingConfirmation, // ✅ Frontend pode exibir badge "Aguardar Candle"
    tpSource,
    slAnchor,
    bbWidth,
    bbPosition,
    breakoutMode,
    tradeContext,
    probability_pct: pendingConfirmation
      ? Math.min(80, 35 + score * 5) // ✅ Score reduzido quando aguardando confirmação
      : Math.min(95, 45 + score * 5),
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

