import logger from '../../utils/logger.js';
import { analyzeMarketStructure } from './marketStructureEngine.js';
import {
  distanceToZonePct,
  getZoneTargetPrice,
  selectEntryZone,
  selectStopZone,
  selectTargetZones
} from './zoneEngine.js';
import { refineSetupAwarePlan } from './setupAwarePlanBuilder.js';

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

export function buildLiquidityClusters(points, atr, clusterDistanceMultiplier = 0.25) {
  if (!points || points.length === 0) return [];
  const sortedPoints = [...points].sort((a, b) => a.price - b.price);
  const clusters = [];
  let currentCluster = [sortedPoints[0]];
  const threshold = atr * clusterDistanceMultiplier;

  for (let i = 1; i < sortedPoints.length; i++) {
    const pt = sortedPoints[i];
    const prev = currentCluster[currentCluster.length - 1];
    if (pt.price - prev.price <= threshold) {
      currentCluster.push(pt);
    } else {
      clusters.push([...currentCluster]);
      currentCluster = [pt];
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  return clusters.map(cluster => {
    const min = Math.min(...cluster.map(p => p.price));
    const max = Math.max(...cluster.map(p => p.price));
    return {
      price: cluster[0].type.includes('BSL') ? min : max, // BSL (resistência) ancora na base do cluster para ser tocada, SSL ancora no topo
      min,
      max,
      points: cluster.length,
      type: cluster[0].type
    };
  });
}

// --- EQUAL HIGHS / EQUAL LOWS (EQH/EQL) DETECTION ---
// Alvos primários de manipulação institucional: pivôs que param no mesmo preço
// formam piscinas de stop-loss visíveis que o Smart Money caça.
export function detectEqualLevels(swings, atr, type = 'high') {
  const points = type === 'high' ? (swings.highs || []) : (swings.lows || []);
  if (points.length < 2 || !atr || atr <= 0) return [];

  const tolerance = atr * 0.15; // 15% do ATR — pivôs "iguais" dentro dessa faixa
  const equalLevels = [];
  const used = new Set();

  for (let i = 0; i < points.length; i++) {
    if (used.has(i)) continue;
    const group = [points[i]];
    for (let j = i + 1; j < points.length; j++) {
      if (used.has(j)) continue;
      if (Math.abs(points[j].price - points[i].price) <= tolerance) {
        group.push(points[j]);
        used.add(j);
      }
    }
    if (group.length >= 2) {
      used.add(i);
      const avgPrice = group.reduce((sum, p) => sum + p.price, 0) / group.length;
      const minPrice = Math.min(...group.map(p => p.price));
      const maxPrice = Math.max(...group.map(p => p.price));
      const lastIndex = Math.max(...group.map(p => p.index));
      equalLevels.push({
        type: type === 'high' ? 'EQH (Equal Highs)' : 'EQL (Equal Lows)',
        price: avgPrice,
        min: minPrice,
        max: maxPrice,
        points: group.length,
        lastIndex,
        indices: group.map(p => p.index),
        magnetStrength: Math.min(100, group.length * 35) // 2 toques = 70, 3+ = 100
      });
    }
  }

  return equalLevels;
}

export function detectLiquidity(klines) {
  if (!klines || klines.length < 20) return { internal: { highs: [], lows: [] }, external: { rangeHigh: 0, rangeLow: 0 }, liquidityZones: [], equalHighs: [], equalLows: [] };
  const swings = findSwings(klines, 10);
  const sweeps = detectLiquiditySweeps(klines);
  const atr = calculateATR(klines, 14);

  const rawHighs = swings.highs.map(h => ({ price: h.price, type: 'BSL (Buy Side Liquidity)' }));
  const rawLows = swings.lows.map(l => ({ price: l.price, type: 'SSL (Sell Side Liquidity)' }));

  const clusteredHighs = buildLiquidityClusters(rawHighs, atr, 0.25);
  const clusteredLows = buildLiquidityClusters(rawLows, atr, 0.25);

  // P0 FIX: Equal Highs / Equal Lows — alvos primários de manipulação
  const equalHighs = detectEqualLevels(swings, atr, 'high');
  const equalLows = detectEqualLevels(swings, atr, 'low');

  const liquidityZones = [...clusteredHighs, ...clusteredLows];

  return {
    internal: {
      highs: clusteredHighs.map(h => h.price),
      lows: clusteredLows.map(l => l.price),
      highClusters: clusteredHighs,
      lowClusters: clusteredLows
    },
    external: {
      rangeHigh: Math.max(...klines.map(k => k.high)),
      rangeLow: Math.min(...klines.map(k => k.low))
    },
    liquidityZones,
    equalHighs,
    equalLows,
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

    const age = klines.length - 1 - i;
    const lifecycle = {
      status: age <= 3 ? 'fresh' : age <= 6 ? 'active' : 'stale',
      age,
      tradable: age <= 6
    };

    if (current.high > highest + tolerance && current.close < highest && upperWick >= body * 0.5 && volumeOk) {
      sweeps.push({ type: 'BEARISH_SWEEP', price: current.high, sweptLevel: highest, time: current.time ?? current.openTime, index: i, age, lifecycle });
    }
    if (current.low < lowest - tolerance && current.close > lowest && lowerWick >= body * 0.5 && volumeOk) {
      sweeps.push({ type: 'BULLISH_SWEEP', price: current.low, sweptLevel: lowest, time: current.time ?? current.openTime, index: i, age, lifecycle });
    }
  }
  return sweeps;
}

function normalizeSmcBounds(zone = {}) {
  const top = Math.max(Number(zone.top), Number(zone.bottom));
  const bottom = Math.min(Number(zone.top), Number(zone.bottom));
  return {
    top,
    bottom,
    midpoint: Number.isFinite(Number(zone.midpoint)) ? Number(zone.midpoint) : (top + bottom) / 2
  };
}

function candleTouchesBounds(candle, bounds) {
  return Number(candle?.low) <= bounds.top && Number(candle?.high) >= bounds.bottom;
}

export function classifySmcZoneLifecycle(zone = {}, candles = [], kind = 'orderBlock', options = {}) {
  const localIndex = Number.isFinite(Number(zone.localIndex))
    ? Number(zone.localIndex)
    : Number.isFinite(Number(zone.index))
      ? Number(zone.index)
      : null;
  const staleAfter = Number(options.staleAfter ?? 42);
  const bounds = normalizeSmcBounds(zone);
  const age = localIndex === null ? null : Math.max(0, candles.length - 1 - localIndex);
  let touches = 0;
  let lastTouchIndex = null;
  let mitigatedAt = null;
  let invalidatedAt = null;
  let reason = 'ZONE_ACTIVE_UNTOUCHED';

  if (!Number.isFinite(bounds.top) || !Number.isFinite(bounds.bottom) || localIndex === null) {
    return {
      status: 'unknown',
      tradable: false,
      age,
      touches,
      createdIndex: localIndex,
      reason: 'ZONE_LIFECYCLE_UNCLASSIFIED'
    };
  }

  for (let j = localIndex + 1; j < candles.length; j += 1) {
    const candle = candles[j];
    if (!candleTouchesBounds(candle, bounds)) continue;
    touches += 1;
    lastTouchIndex = j;

    if (zone.type === 'bullish') {
      if (Number(candle.low) < bounds.bottom) {
        invalidatedAt = j;
        reason = kind === 'fairValueGap' ? 'BULLISH_FVG_FILLED_THROUGH' : 'BULLISH_ZONE_BREACHED';
        break;
      }
      if (mitigatedAt === null && Number(candle.low) <= bounds.midpoint) {
        mitigatedAt = j;
      }
    } else if (zone.type === 'bearish') {
      if (Number(candle.high) > bounds.top) {
        invalidatedAt = j;
        reason = kind === 'fairValueGap' ? 'BEARISH_FVG_FILLED_THROUGH' : 'BEARISH_ZONE_BREACHED';
        break;
      }
      if (mitigatedAt === null && Number(candle.high) >= bounds.midpoint) {
        mitigatedAt = j;
      }
    }
  }

  let status = 'active';
  if (invalidatedAt !== null) status = 'invalidated';
  else if (age !== null && age > staleAfter) status = 'stale';
  else if (mitigatedAt !== null) status = 'mitigated';
  else if (touches > 0) status = 'touched';

  if (status === 'active') reason = 'ZONE_ACTIVE_UNTOUCHED';
  if (status === 'touched') reason = 'ZONE_TOUCHED_NOT_MITIGATED';
  if (status === 'mitigated') reason = 'ZONE_MITIGATED_MIDPOINT_REACHED';
  if (status === 'stale') reason = 'ZONE_STALE_BY_AGE';

  return {
    status,
    tradable: status === 'active' || status === 'touched',
    age,
    touches,
    createdIndex: localIndex,
    lastTouchIndex,
    mitigatedAt,
    invalidatedAt,
    createdTime: getCandleTime(candles[localIndex]),
    lastTouchTime: lastTouchIndex !== null ? getCandleTime(candles[lastTouchIndex]) : null,
    mitigatedTime: mitigatedAt !== null ? getCandleTime(candles[mitigatedAt]) : null,
    invalidatedTime: invalidatedAt !== null ? getCandleTime(candles[invalidatedAt]) : null,
    reason
  };
}

function summarizeLifecycle(zones = []) {
  return zones.reduce((acc, zone) => {
    const status = zone.lifecycle?.status || zone.status || 'unknown';
    acc[status] = (acc[status] || 0) + 1;
    return acc;
  }, {});
}

// AUDIT: detectStructureLegacy removida — dead code substituído por analyzeMarketStructure()
// que tem displacement validation, trend memory e liquidity sweep rejection.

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
  const offset = klines.length - lookback.length;
  const atr = calculateATR(klines, 14);

  // TRUE ORIGIN: OBs só são válidos se ancorados em Swings Estruturais Reais
  const swings = findSwings(lookback, 4);
  const swingLows = new Set(swings.lows.map(s => s.index));
  const swingHighs = new Set(swings.highs.map(s => s.index));

  for (let i = 1; i < lookback.length - 3; i++) {
    const c1 = lookback[i - 1], c2 = lookback[i], c3 = lookback[i + 1];

    // FVG (Fair Value Gap) - Filtro de tamanho mínimo (volatilidade)
    const bullishGapSize = c3.low - c1.high;
    const bearishGapSize = c1.low - c3.high;
    if (c1.high < c3.low && bullishGapSize > (atr * 0.5)) {
      fvgs.push({ type: 'bullish', top: c3.low, bottom: c1.high, size: bullishGapSize, index: offset + i, localIndex: i, time: getCandleTime(c2) });
    }
    if (c1.low > c3.high && bearishGapSize > (atr * 0.5)) {
      fvgs.push({ type: 'bearish', top: c1.low, bottom: c3.high, size: bearishGapSize, index: offset + i, localIndex: i, time: getCandleTime(c2) });
    }

    // OB (Order Block) - Exige Displacement e ser raiz do movimento (Swing)
    const next3 = lookback.slice(i + 1, i + 4);
    const moveSize = Math.abs(next3[next3.length - 1].close - c2.close);

    if (c2.close < c2.open && next3.every(c => c.close > c.open) && moveSize > atr) {
      if (swingLows.has(i) || swingLows.has(i - 1) || swingLows.has(i + 1)) {
        orderBlocks.push({ type: 'bullish', top: c2.high, bottom: c2.low, midpoint: (c2.high + c2.low) / 2, volume_score: 1.2, index: offset + i, localIndex: i, time: getCandleTime(c2) });
      }
    }
    if (c2.close > c2.open && next3.every(c => c.close < c.open) && moveSize > atr) {
      if (swingHighs.has(i) || swingHighs.has(i - 1) || swingHighs.has(i + 1)) {
        orderBlocks.push({ type: 'bearish', top: c2.high, bottom: c2.low, midpoint: (c2.high + c2.low) / 2, volume_score: 1.2, index: offset + i, localIndex: i, time: getCandleTime(c2) });
      }
    }
  }

  // TRUE MITIGATION: Varredura temporal
  // Se qualquer vela depois da criação furou a zona, a zona é invalidada.
  const annotateZone = (zone, kind) => {
    const lifecycle = classifySmcZoneLifecycle(zone, lookback, kind);
    return {
      ...zone,
      lifecycle,
      status: lifecycle.status,
      lifecycleStatus: lifecycle.status,
      touches: lifecycle.touches,
      age: lifecycle.age,
      tradable: lifecycle.tradable
    };
  };

  const allOrderBlocks = orderBlocks.map(zone => annotateZone(zone, 'orderBlock'));
  const allFairValueGaps = fvgs.map(zone => annotateZone(zone, 'fairValueGap'));
  const validOBs = allOrderBlocks.filter(zone => zone.tradable);
  const validFVGs = allFairValueGaps.filter(zone => zone.tradable);

  const vpoc = calculateVPOC(klines);
  return {
    orderBlocks: validOBs,
    fairValueGaps: validFVGs,
    allOrderBlocks,
    allFairValueGaps,
    invalidatedOrderBlocks: allOrderBlocks.filter(zone => zone.status === 'invalidated'),
    mitigatedOrderBlocks: allOrderBlocks.filter(zone => zone.status === 'mitigated'),
    invalidatedFairValueGaps: allFairValueGaps.filter(zone => zone.status === 'invalidated'),
    mitigatedFairValueGaps: allFairValueGaps.filter(zone => zone.status === 'mitigated'),
    lifecycleSummary: {
      orderBlocks: summarizeLifecycle(allOrderBlocks),
      fairValueGaps: summarizeLifecycle(allFairValueGaps)
    },
    vpoc
  };
}

export function detectDerivativesAndVolume(klines, ticker, derivatives) {
  if (!klines || klines.length === 0) return { volumeSpike: false, volumeStrength: 'NORMAL', oiConfirmation: 'NEUTRAL' };

  const volumes = klines.slice(-20).map(k => k.volume);
  const avgVol = volumes.reduce((a, b) => a + b, 0) / volumes.length;
  const lastVol = klines[klines.length - 1].volume;

  const volumeSpike = lastVol > avgVol * 1.5;
  const volumeStrength = volumeSpike ? 'STRONG' : 'NORMAL';

  // Lógica simples de OI se disponível
  const measured = value => value != null && typeof value !== 'boolean' && typeof value !== 'object'
    && !(typeof value === 'string' && !value.trim()) && Number.isFinite(Number(value)) ? Number(value) : null;
  const oi = derivatives?.available === false ? null : measured(derivatives?.openInterest ?? derivatives?.openInterestUsd);
  const oiChangePct = derivatives?.available === false ? null : measured(
    derivatives?.oiChangePct ??
    derivatives?.openInterestChangePct ??
    derivatives?.oiChange24h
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
    fundingRate: derivatives?.available === false ? null : measured(derivatives?.fundingRate),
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

  // P0 FIX: EQUAL HIGHS / EQUAL LOWS como ímãs de preço
  // EQH acima do preço = alvo para LONG (BSL), EQL abaixo = alvo para SHORT (SSL)
  // Mas EQH próximo ao preço em SHORT = preço vai ser caçado primeiro (penalidade)
  const eqHighs = stages?.stage2?.equalHighs || [];
  const eqLows = stages?.stage2?.equalLows || [];
  const eqhAbove = (currentPrice > 0 && atr > 0) ? eqHighs.filter(eq => eq.price > currentPrice && Math.abs(eq.price - currentPrice) <= atr * 3) : [];
  const eqlBelow = (currentPrice > 0 && atr > 0) ? eqLows.filter(eq => eq.price < currentPrice && Math.abs(currentPrice - eq.price) <= atr * 3) : [];
  if (currentPrice > 0 && atr > 0) {
    
    if (trend === 'bullish' && eqhAbove.length > 0) {
      // EQH acima do preço em trend bullish = TP magnet (positivo para LONG)
      addScore(0.45, 'eqh_target_magnet_above');
    }
    if (trend === 'bearish' && eqlBelow.length > 0) {
      // EQL abaixo do preço em trend bearish = TP magnet (positivo para SHORT)
      addScore(0.45, 'eql_target_magnet_below');
    }
    // Contratrend: EQH perto do preço em SHORT = stop hunt risk
    if (trend === 'bearish' && eqhAbove.length > 0 && eqhAbove.some(eq => Math.abs(eq.price - currentPrice) <= atr * 1.5)) {
      addScore(-2.0, 'eqh_stophunt_risk_nearby');
    }
    if (trend === 'bullish' && eqlBelow.length > 0 && eqlBelow.some(eq => Math.abs(currentPrice - eq.price) <= atr * 1.5)) {
      addScore(-2.0, 'eql_stophunt_risk_nearby');
    }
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
  const trendDirection = trend === 'bullish' ? 'LONG' : trend === 'bearish' ? 'SHORT' : 'NEUTRAL';
  const mtfOpposesCurrentTrend = mtf?.direction &&
    mtf.direction !== 'NEUTRAL' &&
    trendDirection !== 'NEUTRAL' &&
    mtf.direction !== trendDirection;
  if (mtfOpposesCurrentTrend && mtf.score >= 35) {
    addScore(-0.75, 'opposing_reversal_multi_timeframe_context');
  } else if (mtf && mtf.score >= 60) {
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

  // 6.5. PATTERN ENGINE (Stage 5) — somente padrões operáveis pontuam.
  // Padrões em formação seguem visíveis no painel, mas não inflacionam score.
  const detectedPatterns = stages?.stage5?.tradablePatterns || [];
  if (detectedPatterns.length > 0) {
    // Pegar o padrão de maior confiança
    const bestPattern = detectedPatterns[0]; // já vem sorted por confidence desc
    const patternAligned =
      (trend === 'bullish' && bestPattern.direction === 'LONG') ||
      (trend === 'bearish' && bestPattern.direction === 'SHORT');
    const patternContraTrend =
      (trend === 'bullish' && bestPattern.direction === 'SHORT') ||
      (trend === 'bearish' && bestPattern.direction === 'LONG');

    if (bestPattern.tradable && patternAligned) {
      addScore(1.2, `confirmed_pattern_aligned: ${bestPattern.name}`);
    } else if (bestPattern.tradable && patternContraTrend) {
      addScore(-0.8, `confirmed_pattern_contra_trend: ${bestPattern.name}`);
    }
  }

  // 7. PREMIUM/DISCOUNT FILTER (Fibo 50%) — migrado do backtest
  // 6.6. CANDLESTICK ENGINE - confirmacao contextual, sem virar gatilho isolado.
  const candlestickPatterns = stages?.stage5?.candlestickPatterns || [];
  if (candlestickPatterns.length > 0) {
    const bestCandle = [...candlestickPatterns].sort((a, b) => Number(b.confidence || 0) - Number(a.confidence || 0))[0];
    const candleAligned =
      (trend === 'bullish' && bestCandle.direction === 'LONG') ||
      (trend === 'bearish' && bestCandle.direction === 'SHORT');
    const candleContraTrend =
      (trend === 'bullish' && bestCandle.direction === 'SHORT') ||
      (trend === 'bearish' && bestCandle.direction === 'LONG');

    if (bestCandle.confirmed && candleAligned) {
      addScore(0.6, `confirmed_candlestick_aligned: ${bestCandle.name}`);
    } else if (bestCandle.confirmed && candleContraTrend) {
      addScore(-0.6, `confirmed_candlestick_contra_trend: ${bestCandle.name}`);
    } else if (bestCandle.requiresConfirmation && candleContraTrend) {
      addScore(-0.25, `forming_candlestick_contra_trend: ${bestCandle.name}`);
    }
  }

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
    if (/zone|order_block|fvg|eqh_|eql_/.test(reason)) return 'location';
    if (/volume|oi|institutional_flow/.test(reason)) return 'flow';
    if (/4h|1d|multi_timeframe/.test(reason)) return 'htf';
    if (/squeeze|pattern|candlestick/.test(reason)) return 'momentum';
    return 'penalty';
  };
  const caps = {
    structure: { value: 0, min: -1.5, max: 3.0 },
    location: { value: 0, min: -1.0, max: 2.0 },
    flow: { value: 0, min: -1.0, max: 2.0 },
    htf: { value: 0, min: -1.5, max: 2.0 },
    momentum: { value: 0, min: -1.5, max: 2.0 },  // P0 FIX: Era 1.0 — truncava squeeze (+1.5). Ajustado para 2.0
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
  // 5. ADX FILTER (evita continuidade em mercado morto)

  // 6. EXAUSTÃO / REVERSAL CONTEXT

  return {
    rawScore: calibratedScore,
    confidence: calibratedScore >= 8 ? 'high' : calibratedScore >= 6.5 ? 'medium' : 'low',
    breakdown: scoreBreakdown,
    familyScores,
    hardBlockers: [
      ...(hardChopRegime ? ['HARD_CHOP_REGIME'] : []),
      ...(trend === 'bullish' && eqlBelow.some(eq => Math.abs(currentPrice - eq.price) <= atr * 1.0) ? ['EQL_STOPHUNT_RISK'] : []),
      ...(trend === 'bearish' && eqhAbove.some(eq => Math.abs(eq.price - currentPrice) <= atr * 1.0) ? ['EQH_STOPHUNT_RISK'] : [])
    ],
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

function clampScore(value, min = 0, max = 100) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function getCandleTime(candle) {
  return candle?.time ?? candle?.openTime ?? candle?.timestamp ?? null;
}

function pctDistanceFromPrice(price, target) {
  const p = Number(price);
  const t = Number(target);
  if (!Number.isFinite(p) || p <= 0 || !Number.isFinite(t)) return null;
  return Math.abs(p - t) / p;
}

function distanceToZoneBoundsPct(price, zone) {
  if (!zone || !Number.isFinite(Number(price)) || Number(price) <= 0) return null;
  const top = Number(zone.top);
  const bottom = Number(zone.bottom);
  if (!Number.isFinite(top) || !Number.isFinite(bottom)) return null;
  const high = Math.max(top, bottom);
  const low = Math.min(top, bottom);
  if (price >= low && price <= high) return 0;
  return Math.min(Math.abs(price - low), Math.abs(price - high)) / price;
}

function getNearestDirectionalZoneDistance(zones = [], signal, price, selector) {
  const relevant = (zones || []).filter(selector);
  if (!relevant.length) return null;
  const distances = relevant
    .map(zone => {
      if (Number.isFinite(Number(zone.midpoint))) return pctDistanceFromPrice(price, zone.midpoint);
      return distanceToZoneBoundsPct(price, zone);
    })
    .filter(value => Number.isFinite(value));
  return distances.length ? Math.min(...distances) : null;
}

function getLatestFavorableSweepAge(klines = [], sweeps = [], signal) {
  const favorableType = signal === 'LONG' ? 'BULLISH_SWEEP' : signal === 'SHORT' ? 'BEARISH_SWEEP' : null;
  if (!favorableType || !Array.isArray(sweeps) || !sweeps.length) return null;
  const favorable = sweeps.filter(sweep => sweep.type === favorableType);
  if (!favorable.length) return null;
  const latest = favorable[favorable.length - 1];
  const sweepTime = latest.time ?? latest.openTime ?? latest.timestamp ?? null;
  if (!sweepTime) return null;
  const idx = klines.findIndex(candle => getCandleTime(candle) === sweepTime);
  return idx >= 0 ? Math.max(0, klines.length - 1 - idx) : null;
}

function getLastSwingAge(klines = [], structure = {}) {
  const combined = structure?.swings?.combined || [];
  if (!combined.length) return null;
  const lastSwing = combined[combined.length - 1];
  return Number.isFinite(Number(lastSwing.index))
    ? Math.max(0, klines.length - 1 - Number(lastSwing.index))
    : null;
}

export function assessExecutionQuality({
  signal,
  klines = [],
  stages = {},
  currentPrice = 0,
  entryZone = null,
  riskRewardRatio = 0,
  stopLoss = 0,
  tpSource = null,
  hasStructuralTP1 = false,
  qualifiedMathematicalTP = false,
  setupClass = null,
  riskPlanQuality = null,
  executionWarnings = []
} = {}) {
  if (signal !== 'LONG' && signal !== 'SHORT') {
    return {
      timingScore: 0,
      riskRewardScore: 0,
      label: 'no_trade',
      warnings: [],
      metrics: {}
    };
  }

  const stage1 = stages?.stage1 || {};
  const stage3 = stages?.stage3 || {};
  const stage2 = stages?.stage2 || {};
  const adx = Number(stages?.adx?.value ?? stages?.adx?.adx ?? 0);
  const trend4h = stages?.stage1_4h?.trend || stages?.htfBias?.trend4h || null;
  const warnings = [];
  const reasons = [];

  const entryZoneDistancePct = entryZone ? (distanceToZonePct(currentPrice, entryZone) ?? null) : null;
  const obDistancePct = getNearestDirectionalZoneDistance(
    stage3.orderBlocks,
    signal,
    currentPrice,
    zone => signal === 'LONG' ? zone.type === 'bullish' : zone.type === 'bearish'
  );
  const fvgDistancePct = getNearestDirectionalZoneDistance(
    stage3.fairValueGaps,
    signal,
    currentPrice,
    zone => signal === 'LONG' ? zone.type === 'bullish' : zone.type === 'bearish'
  );
  const sweepAge = getLatestFavorableSweepAge(klines, stage2.sweeps, signal);
  const swingAge = getLastSwingAge(klines, stage1);
  const recent = klines.slice(-20);
  const avgRange = recent.length
    ? recent.reduce((sum, candle) => sum + Math.max((candle.high || 0) - (candle.low || 0), 0), 0) / recent.length
    : 0;
  const last = klines[klines.length - 1] || {};
  const lastRange = Math.max((last.high || 0) - (last.low || 0), 0);
  const expansionRatio = avgRange > 0 ? lastRange / avgRange : 0;
  const closePosition = lastRange > 0 ? (currentPrice - last.low) / lastRange : 0.5;
  const chaseCandle =
    expansionRatio >= 1.8 &&
    ((signal === 'LONG' && closePosition >= 0.78) || (signal === 'SHORT' && closePosition <= 0.22)) &&
    (stage1.bos || adx >= 25);
  const htfAligned = trend4h === stage1.trend;
  const htfOpposed = trend4h && trend4h !== 'ranging' && trend4h !== stage1.trend;

  let timingScore = 70;
  if (entryZoneDistancePct !== null) {
    if (entryZoneDistancePct <= 0.004) {
      timingScore += 12;
      reasons.push('near_entry_zone');
    } else if (entryZoneDistancePct <= 0.015) {
      timingScore += 5;
      reasons.push('acceptable_entry_zone_distance');
    } else if (entryZoneDistancePct <= 0.03) {
      timingScore -= 15;
      warnings.push('ENTRY_TIMING_EXTENDED_FROM_ZONE');
    } else {
      timingScore -= 35;
      warnings.push('ENTRY_TIMING_LATE_FROM_ZONE');
    }
  } else if (obDistancePct === null && fvgDistancePct === null) {
    timingScore -= 8;
    warnings.push('NO_OPERATIONAL_ZONE_FOR_TIMING');
  }

  if (obDistancePct !== null) {
    if (obDistancePct <= 0.008) timingScore += 8;
    else if (obDistancePct > 0.03) {
      timingScore -= 20;
      warnings.push('ENTRY_FAR_FROM_ORDER_BLOCK');
    }
  }

  if (fvgDistancePct !== null && fvgDistancePct <= 0.006) {
    timingScore += 5;
  }

  if (stage1.phase === 'pullback') timingScore += 8;
  if (stage1.choch) timingScore += 4;
  if (stage1.bos && expansionRatio > 1.8) {
    timingScore -= 12;
    warnings.push('BOS_AFTER_LARGE_EXPANSION');
  }
  if (chaseCandle) {
    timingScore -= 18;
    warnings.push('CHASE_CANDLE_RISK');
  }
  if (sweepAge !== null) {
    if (sweepAge <= 3) timingScore += 8;
    else if (sweepAge <= 6) timingScore += 2;
    else {
      timingScore -= 12;
      warnings.push('LIQUIDITY_SWEEP_STALE');
    }
  }
  if (htfAligned) timingScore += 5;
  if (htfOpposed) timingScore -= 10;
  if ((executionWarnings || []).some(w => /LATE|EXTENDED|AWAY/.test(String(w)))) timingScore -= 10;

  const rr = Number(riskRewardRatio || 0);
  let riskRewardScore = rr >= 4 ? 100
    : rr >= 3 ? 90
      : rr >= 2.5 ? 78
        : rr >= 2 ? 66
          : rr >= 1.5 ? 50
            : rr >= 1 ? 35
              : 15;

  const stopDistancePct = pctDistanceFromPrice(currentPrice, stopLoss);
  if (hasStructuralTP1) riskRewardScore += 10;
  if (tpSource === 'Mathematical RR 3:1') riskRewardScore += qualifiedMathematicalTP ? 2 : -12;
  if (stopDistancePct !== null && stopDistancePct > 0.05) riskRewardScore -= 30;
  else if (stopDistancePct !== null && stopDistancePct > 0.035) riskRewardScore -= 12;
  else if (stopDistancePct !== null && stopDistancePct < 0.004) {
    riskRewardScore -= 10;
    warnings.push('STOP_TOO_TIGHT_FOR_FUTURES_NOISE');
  }
  if ((executionWarnings || []).includes('TP1_MATHEMATICAL_CAPPED_BY_ADR_80PCT')) riskRewardScore -= 5;
  const riskPlanScoreRaw = riskPlanQuality?.score;
  const riskPlanScore = Number(riskPlanScoreRaw);
  if (riskPlanScoreRaw !== null && riskPlanScoreRaw !== undefined && Number.isFinite(riskPlanScore)) {
    if (riskPlanScore < 45) {
      riskRewardScore -= 24;
      warnings.push('RISK_PLAN_QUALITY_POOR');
    } else if (riskPlanScore < 60) {
      riskRewardScore -= 12;
      warnings.push('RISK_PLAN_QUALITY_FRAGILE');
    } else if (riskPlanScore >= 80) {
      riskRewardScore += 6;
      reasons.push('risk_plan_quality_strong');
    }
  }

  if (['PULLBACK', 'CONTINUATION'].includes(String(setupClass || '').toUpperCase()) && stopDistancePct !== null && stopDistancePct < 0.008) {
    riskRewardScore -= 8;
    warnings.push('STOP_TOO_TIGHT_FOR_TREND_SETUP');
  }

  timingScore = Math.round(clampScore(timingScore));
  riskRewardScore = Math.round(clampScore(riskRewardScore));
  const label = timingScore >= 80 && riskRewardScore >= 75
    ? 'institutional_timing'
    : timingScore >= 65 && riskRewardScore >= 60
      ? 'acceptable'
      : timingScore >= 45
        ? 'late_or_fragile'
        : 'poor_timing';

  return {
    timingScore,
    riskRewardScore,
    label,
    warnings: [...new Set(warnings)],
    reasons,
    metrics: {
      entryZoneDistancePct,
      orderBlockDistancePct: obDistancePct,
      fvgDistancePct,
      candlesSinceFavorableSweep: sweepAge,
      candlesSinceLastConfirmedSwing: swingAge,
      expansionRatio: Number(expansionRatio.toFixed(2)),
      closePositionInCandle: Number(closePosition.toFixed(2)),
      htfAligned,
      htfOpposed,
      rr,
      stopDistancePct,
      setupClass,
      riskPlanQuality
    }
  };
}

function buildTradeQuality({
  signal,
  directionalDecision = {},
  executionQuality = {},
  setupAwarePlan = {},
  hasQualifiedTarget = false,
  executionBlocked = false,
  executionBlocker = null
} = {}) {
  const directionalScore = Number(directionalDecision?.selectedScore || 0);
  const edgeDelta = Number(directionalDecision?.edgeDelta || 0);
  const timingScore = Number(executionQuality?.timingScore || 0);
  const riskRewardScore = Number(executionQuality?.riskRewardScore || 0);
  const riskPlanScore = Number(setupAwarePlan?.riskPlanQuality?.score ?? riskRewardScore ?? 0);
  const directionBias = signal === 'LONG' || signal === 'SHORT'
    ? {
      side: signal,
      score: Math.max(0, Math.min(100, Math.round(directionalScore))),
      edgeDelta: Math.round(edgeDelta),
      label: directionalScore >= 70 && edgeDelta >= 10
        ? 'strong_directional_bias'
        : directionalScore >= 55
          ? 'directional_bias'
          : 'weak_directional_bias'
    }
    : { side: 'NEUTRAL', score: 0, edgeDelta: 0, label: 'no_directional_bias' };

  let grade = 'no_trade';
  let action = 'WATCH';
  const blockers = [];

  if (signal !== 'LONG' && signal !== 'SHORT') {
    blockers.push('NO_DIRECTIONAL_SIGNAL');
  } else {
    if (!hasQualifiedTarget) blockers.push('NO_QUALIFIED_TARGET');
    if (executionBlocked && executionBlocker) blockers.push(executionBlocker);
    if (timingScore < 45) blockers.push('POOR_TIMING');
    if (riskRewardScore < 45) blockers.push('POOR_RISK_REWARD');
    if (riskPlanScore < 50) blockers.push('POOR_RISK_PLAN');

    if (blockers.length > 0) {
      grade = 'poor';
      action = 'WATCH';
    } else if (timingScore >= 75 && riskRewardScore >= 70 && riskPlanScore >= 70 && directionBias.score >= 65) {
      grade = 'executable_quality';
      action = 'EXECUTABLE_CANDIDATE';
    } else if (timingScore >= 58 && riskRewardScore >= 58 && riskPlanScore >= 60) {
      grade = 'watch_quality';
      action = 'WATCH_FOR_TRIGGER';
    } else {
      grade = 'fragile';
      action = 'WATCH';
    }
  }

  return {
    directionBias,
    tradeQuality: {
      grade,
      action,
      timingScore: Math.round(Math.max(0, Math.min(100, timingScore))),
      riskRewardScore: Math.round(Math.max(0, Math.min(100, riskRewardScore))),
      riskPlanQuality: setupAwarePlan?.riskPlanQuality || null,
      setupClass: setupAwarePlan?.setupClass || null,
      blockers: [...new Set(blockers)]
    }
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
  const zoneMap = safeStages.zoneMap || null;
  let entryZone = null;

  let signal = 'NO_TRADE';
  let reason = directionalDecision?.primaryReason || scoreObj?.confidence || 'NO_TRADE';
  let executionBlocked = false;
  let executionBlocker = null;
  const executionWarnings = [];

  const backtestMode = options.backtestMode || false;
  const noTradeQuality = (label = 'no_trade') => ({
    timingScore: 0,
    riskRewardScore: 0,
    label,
    warnings: [],
    metrics: {}
  });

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
      executionBlocker: 'HARD_CHOP_REGIME',
      executionQuality: noTradeQuality('hard_chop')
    };

  }

  if (directionalDecision?.signal === 'LONG' || directionalDecision?.signal === 'SHORT') {
    signal = directionalDecision.signal;
    reason = directionalDecision.primaryReason || `${directionalDecision.setupType}_${signal}`;
  } else if (directionalDecision?.signal === 'NO_TRADE') {
    signal = 'NO_TRADE';
    reason = directionalDecision.primaryReason || 'NO_TRADE';
    if (reason === 'RANGE_PREMOVEMENT_NO_EXECUTION') {
      logger.info('🎯 [RANGE RADAR] Setup lateral monitorado, sem execução automática.');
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
  const dailyTrend = stages?.stage1_1d?.trend || stages?.htfBias?.trend1d || 'neutral';
  const directionalFlowEarly = signal === 'LONG'
    ? Number(safeStages?.institutionalFlow?.score || 0)
    : signal === 'SHORT'
      ? Number(safeStages?.institutionalFlowShort?.score || 0)
      : 0;
  const favorableSweepType = signal === 'LONG' ? 'BULLISH_SWEEP' : signal === 'SHORT' ? 'BEARISH_SWEEP' : null;
  const hasFreshDirectionalSweep = favorableSweepType
    ? (safeStages?.stage2?.sweeps || []).some(sweep => sweep.type === favorableSweepType)
    : false;
  const reversalAgainstHtfAllowed =
    directionalDecision?.setupType === 'REVERSAL' &&
    (stage1.choch || stage1.isReversalWarning) &&
    directionalFlowEarly >= 4 &&
    hasFreshDirectionalSweep;
    
  const isHunter = options.operationalMode === 'HUNTER_STANDARD';
  const hunterHtfAllowed = isHunter && 
    stage1.choch && 
    hasFreshDirectionalSweep && 
    directionalFlowEarly >= 4;

  const isShortAgainstHtf = (htfTrend === 'bullish' || dailyTrend === 'bullish');
  const isLongAgainstHtf = (htfTrend === 'bearish' || dailyTrend === 'bearish');
    
  if (signal === 'SHORT' && isShortAgainstHtf && !reversalAgainstHtfAllowed && !hunterHtfAllowed) {
    signal = 'NO_TRADE';
    reason = 'AGAINST_ASSET_4H_TREND';
    if (!backtestMode) logger.warn(`🚫 [HTF GUARD] Short bloqueado em ${options.symbol || 'Asset'}: Tendência 4H ou Diária é BULLISH.`);
  } else if (signal === 'LONG' && isLongAgainstHtf && !reversalAgainstHtfAllowed && !hunterHtfAllowed) {
    signal = 'NO_TRADE';
    reason = 'AGAINST_ASSET_4H_TREND';
    if (!backtestMode) logger.warn(`🚫 [HTF GUARD] Long bloqueado em ${options.symbol || 'Asset'}: Tendência 4H ou Diária é BEARISH.`);
  } else if (reversalAgainstHtfAllowed) {
    executionWarnings.push('HTF_REVERSAL_EXCEPTION_REQUIRES_FAST_CONFIRMATION');
  }

  // --- 🛡️ SLIPPAGE GUARD (LATE ENTRY PREVENTION) ---
  if (signal !== 'NO_TRADE' && zoneMap) {
    entryZone = selectEntryZone(zoneMap, signal, currentPrice);
    if (entryZone) {
      const distToZone = distanceToZonePct(currentPrice, entryZone) || 0;
      const warningDistancePct = Math.max(0.004, Math.min(0.015, (atr * 0.45) / currentPrice));
      const severeDistancePct = Math.max(0.018, Math.min(0.045, (atr * 1.35) / currentPrice));
      const continuationOk = stage1.bos || stage1.phase === 'pullback' || safeStages?.stage1_4h?.trend === stage1.trend;

      if (distToZone > severeDistancePct && !continuationOk) {
        executionBlocked = true;
        executionBlocker = 'ENTRY_AWAY_FROM_OPERATIONAL_ZONE';
        reason = 'ENTRY_AWAY_FROM_OPERATIONAL_ZONE';
        if (!backtestMode) logger.info(`[TIMING GUARD] Execucao bloqueada. Preco ${(distToZone * 100).toFixed(2)}% longe da zona operacional ${entryZone.source}/${entryZone.timeframe}.`);
      } else if (distToZone > warningDistancePct) {
        executionWarnings.push('EXTENDED_FROM_OPERATIONAL_ZONE');
        reason = 'EXTENDED_FROM_OPERATIONAL_ZONE';
        if (!backtestMode) logger.info(`[TIMING GUARD] Preco ${(distToZone * 100).toFixed(2)}% longe da zona operacional, sinal mantido como continuacao/pullback valido.`);
      }
    }
  }

  if (signal !== 'NO_TRADE' && !entryZone) {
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
      const continuationOk = stage1.bos || stage1.phase === 'pullback' || safeStages?.stage1_4h?.trend === stage1.trend;
      const currentAdx = stages?.adx?.value ?? stages?.adx?.adx ?? 0;
      const momentumStillAlive = continuationOk && (stage1.bos || currentAdx >= 25);

      if (distToOB > severeDistancePct && !momentumStillAlive) {
        executionBlocked = true;
        executionBlocker = 'LATE_ENTRY_SEVERE';
        reason = 'LATE_ENTRY_SEVERE';
        if (!backtestMode) logger.info(`🚨 [TIMING GUARD] Execucao bloqueada. Preco escapou ${(distToOB * 100).toFixed(2)}% do OB (Severo ${(severeDistancePct * 100).toFixed(2)}%).`);
      } else if (distToOB > severeDistancePct && momentumStillAlive) {
        executionWarnings.push('MOMENTUM_EXTENDED_REDUCED_SCOUT_ONLY');
        reason = 'MOMENTUM_EXTENDED_REDUCED_SCOUT_ONLY';
        if (!backtestMode) logger.info(`[TIMING GUARD] Preco estendido ${(distToOB * 100).toFixed(2)}% do OB, mas tendencia segue viva. Reduzindo para scout pequeno.`);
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
      executionWarnings,
      executionQuality: noTradeQuality(reason)
    };
  }

  // 1. STOP LOSS ESTRUTURAL (via Swing Points reais)
  const slSwings = findSwings(klines, 5);
  const recentSwingLows = slSwings.lows.filter(s => s.index >= klines.length - 30).map(s => s.price);
  const recentSwingHighs = slSwings.highs.filter(s => s.index >= klines.length - 30).map(s => s.price);

  const lastSwingLow = recentSwingLows.length > 0
    ? Math.min(...recentSwingLows)
    : Math.min(...klines.slice(-20).map(k => k.low));
  const lastSwingHigh = recentSwingHighs.length > 0
    ? Math.max(...recentSwingHighs)
    : Math.max(...klines.slice(-20).map(k => k.high));

  // SL INSTITUCIONAL: Ancorado na "Protected Structure" do SMC para não ser caçado cedo
  const baseSlLong = stage1.protectedLow || lastSwingLow;
  const baseSlShort = stage1.protectedHigh || lastSwingHigh;

  const stopZone = zoneMap ? selectStopZone(zoneMap, signal, currentPrice, entryZone) : null;
  const stopBuffer = Math.max(atr * 0.20, currentPrice * 0.002); // Buffer reduzido de 0.35 para 0.20
  let slAnchor = 'protected_structure';
  
  // FIX: Limitando o buffer do ATR em altcoins muito voláteis
  const distToBaseSlLong = Math.abs(currentPrice - baseSlLong) / currentPrice;
  const distToBaseSlShort = Math.abs(currentPrice - baseSlShort) / currentPrice;
  
  // Se a estrutura já está 2%+ longe, não inflamos o risco com ATR
  const dynamicBufferLong = distToBaseSlLong > 0.02 ? 0 : Math.max(atr * 0.2, currentPrice * 0.002);
  const dynamicBufferShort = distToBaseSlShort > 0.02 ? 0 : Math.max(atr * 0.2, currentPrice * 0.002);

  let stopLoss = signal === 'LONG'
    ? Math.min(baseSlLong - dynamicBufferLong, currentPrice - (currentPrice * 0.006))
    : Math.max(baseSlShort + dynamicBufferShort, currentPrice + (currentPrice * 0.006));

  if (stopZone) {
    stopLoss = signal === 'LONG'
      ? Math.min(stopZone.bottom - stopBuffer, currentPrice - (currentPrice * 0.006))
      : Math.max(stopZone.top + stopBuffer, currentPrice + (currentPrice * 0.006));
    slAnchor = `${stopZone.source}_${stopZone.timeframe}`;
  }

  // Proteção contra Stop Loss muito longo (> 5%)
  const slPercent = Math.abs(currentPrice - stopLoss) / currentPrice;
  if (slPercent > 0.05) {
    executionBlocked = true;
    executionBlocker = 'STRUCTURAL_STOP_TOO_WIDE';
    reason = 'STRUCTURAL_STOP_TOO_WIDE';
    executionWarnings.push('TECHNICAL_STOP_PRESERVED_NOT_RISK_CAPPED');
  }

  let riskAmount = Math.abs(currentPrice - stopLoss);

  // --- DINAMIC LIQUIDITY TARGETS ---
  const buffer = Math.max(atr * 0.5, currentPrice * 0.002); // Mín 0.2%, adaptado ao ATR

  const getClosestTarget = (zones, direction, minPrice, structure = null) => {
    // Consumindo Liquidity Clusters (Piscinas)
    const highs = [...(zones?.internal?.highClusters || zones?.internal?.highs || zones?.highs || [])];
    const lows = [...(zones?.internal?.lowClusters || zones?.internal?.lows || zones?.lows || [])];

    if (structure) {
      if (structure.lastHigh) highs.push({ price: structure.lastHigh, type: 'BSL' });
      if (structure.rangeHigh) highs.push({ price: structure.rangeHigh, type: 'BSL' });
      if (structure.lastLow) lows.push({ price: structure.lastLow, type: 'SSL' });
      if (structure.rangeLow) lows.push({ price: structure.rangeLow, type: 'SSL' });
    }

    if (highs.length === 0 && lows.length === 0) return null;

    const getPrice = (obj) => typeof obj === 'number' ? obj : obj.price;
    const candidates = direction === 'LONG'
      ? highs.map(getPrice).filter(p => p > minPrice + buffer)
      : lows.map(getPrice).filter(p => p < minPrice - buffer);

    if (candidates.length === 0) return null;

    // SNAPPING LOGIC: Atrair o alvo para piscinas reais de liquidez a partir de RR 2.5:1
    const flexibleDist = riskAmount * 2.5;
    const flexibleCandidates = direction === 'LONG'
      ? candidates.filter(p => p >= currentPrice + flexibleDist)
      : candidates.filter(p => p <= currentPrice - flexibleDist);
    
    if (flexibleCandidates.length > 0) {
      return direction === 'LONG' ? Math.min(...flexibleCandidates) : Math.max(...flexibleCandidates);
    }

    return direction === 'LONG' ? Math.min(...candidates) : Math.max(...candidates);
  };

  // 2. TAKE PROFITS baseados em zonas operacionais reais; liquidez antiga fica como fallback.
  const targetZones = zoneMap ? selectTargetZones(zoneMap, signal, currentPrice, { minDistance: buffer }) : [];
  let tpSource = 'Structural Liquidity Pool';
  let tp1 = null;
  let tp2 = null;
  let tp3 = null;
  let structuralTP1 = null;
  let structuralTP2 = null;
  let structuralTP3 = null;

  if (targetZones.length > 0) {
    tp1 = getZoneTargetPrice(targetZones[0], signal);
    tp2 = targetZones[1] ? getZoneTargetPrice(targetZones[1], signal) : null;
    tp3 = targetZones[2] ? getZoneTargetPrice(targetZones[2], signal) : null;
    structuralTP1 = tp1;
    structuralTP2 = tp2;
    structuralTP3 = tp3;
    tpSource = 'Operational Zone';
  }

  if (!tp1) {
    tp1 = getClosestTarget(liq1h, signal, currentPrice, stage1);
    tp2 = getClosestTarget(liq4h, signal, tp1 || currentPrice, stages?.stage1_4h);
    tp3 = getClosestTarget(liq1d, signal, tp2 || tp1 || currentPrice, stages?.stage1_1d);
    structuralTP1 = tp1;
    structuralTP2 = tp2;
    structuralTP3 = tp3;
  }

  // 3. VALIDAÇÃO DE RR (Flexível)
  const isHunterMode = options.operationalMode === 'HUNTER_STANDARD';
  const minStrictRR = isHunterMode ? 1.5 : 3;
  const minFlexibleRR = isHunterMode ? 1.0 : 2.5;
  const minZoneRR = isHunterMode ? 0.8 : 1.2;

  let minTargetStrict = currentPrice + (signal === 'LONG' ? riskAmount * minStrictRR : -riskAmount * minStrictRR);
  let minTargetFlexible = currentPrice + (signal === 'LONG' ? riskAmount * minFlexibleRR : -riskAmount * minFlexibleRR);

  let minTargetZone = currentPrice + (signal === 'LONG' ? riskAmount * minZoneRR : -riskAmount * minZoneRR);
  if (tpSource === 'Operational Zone' && (signal === 'LONG' ? tp1 < minTargetZone : tp1 > minTargetZone)) {
    // FIX: Se o TP1 não paga a conta, verifica se o TP2 salva o trade
    const tp2Ok = tp2 && (signal === 'LONG' ? tp2 >= minTargetZone : tp2 <= minTargetZone);
    if (tp2Ok) {
      executionWarnings.push('TP1_RR_LOW_USING_TP2_SCOUT');
      tp1 = tp2; // Promove o TP2 a TP1
      tp2 = tp3 || (signal === 'LONG' ? tp1 + (riskAmount * 1.5) : tp1 - (riskAmount * 1.5));
      tp3 = signal === 'LONG' ? tp2 + (riskAmount * 1.5) : tp2 - (riskAmount * 1.5);
    } else {
      executionBlocked = true;
      executionBlocker = 'TARGET_ZONE_RR_TOO_LOW';
      reason = 'TARGET_ZONE_RR_TOO_LOW';
    }
  } else if (!tp1 || (tpSource !== 'Operational Zone' && (signal === 'LONG' ? tp1 < minTargetFlexible : tp1 > minTargetFlexible))) {
    tp1 = minTargetStrict;
    tpSource = 'Mathematical RR 3:1';
  }

  if (!tp2 || (signal === 'LONG' ? tp2 < tp1 : tp2 > tp1)) tp2 = signal === 'LONG' ? tp1 + (riskAmount * 1.5) : tp1 - (riskAmount * 1.5);
  if (!tp3 || (signal === 'LONG' ? tp3 < tp2 : tp3 > tp2)) tp3 = signal === 'LONG' ? tp2 + (riskAmount * 1.5) : tp2 - (riskAmount * 1.5);

  let tp1AdjustedForMinimum = false;
  if (!tp2 || (signal === 'LONG' ? tp2 < tp1 : tp2 > tp1)) tp2 = signal === 'LONG' ? tp1 + (riskAmount * 1.5) : tp1 - (riskAmount * 1.5);
  if (!tp3 || (signal === 'LONG' ? tp3 < tp2 : tp3 > tp2)) tp3 = signal === 'LONG' ? tp2 + (riskAmount * 1.5) : tp2 - (riskAmount * 1.5);

  // Validação final de Sanidade (TP > Entry para Long, etc)
  if (signal === 'LONG') {
    if (stopLoss >= currentPrice) stopLoss = currentPrice - (currentPrice * 0.01);
    const minOperationalTP = currentPrice + (currentPrice * 0.015);
    if (tpSource !== 'Operational Zone' && tp1 < minOperationalTP) {
      tp1 = minOperationalTP; // Mínimo 1.5% de alvo
      tpSource = 'Mathematical RR 3:1';
      tp1AdjustedForMinimum = true;
    }
  } else if (signal === 'SHORT') {
    if (stopLoss <= currentPrice) stopLoss = currentPrice + (currentPrice * 0.01);
    const minOperationalTP = currentPrice - (currentPrice * 0.015);
    if (tpSource !== 'Operational Zone' && tp1 > minOperationalTP) {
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

      executionWarnings.push('TECHNICAL_STOP_PRESERVED_AFTER_ADR_TARGET_CAP');
      const cappedTargetRr = riskAmount > 0 ? maxAdrDistance / riskAmount : 0;
      if (cappedTargetRr < minFlexibleRR) {
        executionBlocked = true;
        executionBlocker = 'ADR_CAPPED_TARGET_RR_TOO_LOW';
        reason = 'ADR_CAPPED_TARGET_RR_TOO_LOW';
      }
      // Preserve the technical stop and the remaining targets. Capping TP1
      // must not manufacture a better RR by moving the invalidation.
    }
  }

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
  const setupAwareTargetBlockers = ['TARGET_ZONE_RR_TOO_LOW', 'TP1_MATHEMATICAL_NOT_EXECUTABLE', 'NO_STRUCTURAL_LIQUIDITY_TARGET', 'ADR_CAPPED_TARGET_RR_TOO_LOW'];

  const setupAwarePlan = refineSetupAwarePlan({
    signal,
    currentPrice,
    atr,
    klines,
    stages: safeStages,
    directionalDecision,
    entryZone,
    stopZone,
    plan: {
      entry: currentPrice,
      stopLoss,
      takeProfit1: tp1,
      takeProfit2: tp2,
      takeProfit3: tp3,
      tpSource,
      slAnchor,
      tpReason: null,
      slReason: null
    }
  });

  const nonTargetExecutionBlocked = executionBlocked && !setupAwareTargetBlockers.includes(executionBlocker);
  const lifecycleForPlan = safeStages?.movementLifecycle || {};
  const earlyMoveForPlan = safeStages?.earlyMove || {};
  const lifecycleOnlyCompression =
    lifecycleForPlan.direction === signal &&
    String(lifecycleForPlan.phase || '').toUpperCase() === 'COMPRESSION' &&
    lifecycleForPlan.allowsScout !== true;
  const lifecycleOpposesSignal =
    (lifecycleForPlan.direction && lifecycleForPlan.direction !== signal && lifecycleForPlan.shouldWatch === true) ||
    (earlyMoveForPlan.direction && earlyMoveForPlan.direction !== signal && Number(earlyMoveForPlan.score || 0) >= 55);
  const setupAwareTargetCandidateOk =
    setupAwarePlan.valid === true &&
    setupAwarePlan.targetQuality === 'setup_aware' &&
    setupAwarePlan.targetMinRMet === true &&
    setupAwarePlan.riskAmount > 0 &&
    scoreObj.rawScore >= (isHunterMode ? 5.0 : 8.4) &&
    hasStrongFlowOrTrend &&
    structuralContinuationOk &&
    !lifecycleOnlyCompression &&
    !lifecycleOpposesSignal &&
    !nonTargetExecutionBlocked;
  let setupAwareApplied = false;

  if (
    setupAwarePlan.valid &&
    setupAwarePlan.adjusted &&
    (setupAwarePlan.targetQuality !== 'setup_aware' || setupAwareTargetCandidateOk)
  ) {
    stopLoss = setupAwarePlan.stopLoss;
    tp1 = setupAwarePlan.takeProfit1;
    tp2 = setupAwarePlan.takeProfit2;
    tp3 = setupAwarePlan.takeProfit3;
    tpSource = setupAwarePlan.tpSource || tpSource;
    slAnchor = setupAwarePlan.slAnchor || slAnchor;
    riskAmount = Math.abs(currentPrice - stopLoss);
    minTargetStrict = currentPrice + (signal === 'LONG' ? riskAmount * minStrictRR : -riskAmount * minStrictRR);
    minTargetFlexible = currentPrice + (signal === 'LONG' ? riskAmount * minFlexibleRR : -riskAmount * minFlexibleRR);
    minTargetZone = currentPrice + (signal === 'LONG' ? riskAmount * minZoneRR : -riskAmount * minZoneRR);
    tp1AdjustedForMinimum = false;
    structuralTP1 = setupAwarePlan.targetQuality === 'setup_aware' ? null : structuralTP1;
    structuralTP2 = setupAwarePlan.targetQuality === 'setup_aware' ? null : structuralTP2;
    structuralTP3 = setupAwarePlan.targetQuality === 'setup_aware' ? null : structuralTP3;
    executionWarnings.push(...setupAwarePlan.warnings);
    setupAwareApplied = true;

    if (setupAwareTargetBlockers.includes(executionBlocker)) {
      executionBlocked = false;
      executionBlocker = null;
      reason = `SETUP_AWARE_${setupAwarePlan.setupClass}_PLAN`;
    }
  }

  // Execução só é liberada quando o primeiro alvo continua estrutural após todas as validações.
  // TP2/TP3 estruturais ajudam a leitura, mas não justificam entrada se o primeiro saque é matemático.
  const higherStructuralTargets = [structuralTP2, structuralTP3].filter(Boolean);
  const hasHigherStructuralTargetBeyondMin = higherStructuralTargets.some(target =>
    signal === 'LONG' ? target >= minTargetFlexible : target <= minTargetFlexible
  );
  // 🚀 UPGRADE: Aliviando restrição extrema sobre alvos matemáticos
  // Se o score for alto e o fluxo direcional for claro, permite o trade mesmo sem um alvo estrutural óbvio (ex: price discovery)
  const hunterMathematicalOk = isHunterMode && scoreObj.rawScore >= 7.0 && directionalFlowScore >= 4;
  const setupAwareTargetOk =
    setupAwareApplied === true &&
    setupAwareTargetCandidateOk &&
    !executionBlocked;
  
  const qualifiedMathematicalTP =
    tpSource === 'Mathematical RR 3:1' &&
    ((scoreObj.rawScore >= 8.2 && riskAmount > 0 && hasStrongFlowOrTrend && structuralContinuationOk) || hunterMathematicalOk);

  const structuralTpSources = ['Structural Liquidity', 'Structural Liquidity Pool', 'Operational Zone'];
  const hasStructuralTP1 = structuralTpSources.includes(tpSource) && Boolean(structuralTP1) && !tp1AdjustedForMinimum;
  const hasAnyStructuralTP = Boolean(structuralTP1 || structuralTP2 || structuralTP3);
  const targetPlanType = hasStructuralTP1
    ? 'structural'
    : setupAwareTargetOk
      ? 'setup_aware'
      : qualifiedMathematicalTP
        ? 'qualified_mathematical'
        : tpSource === 'Mathematical RR 3:1'
          ? 'mathematical_fallback'
          : 'unqualified';
  const hasQualifiedTarget = hasStructuralTP1 || setupAwareTargetOk;
  const targetExecutionBlocked = !hasQualifiedTarget;
  if (targetExecutionBlocked && !nonTargetExecutionBlocked) {
    executionBlocked = true;
    executionBlocker = tpSource === 'Mathematical RR 3:1'
      ? 'TP1_MATHEMATICAL_NOT_EXECUTABLE'
      : 'NO_STRUCTURAL_LIQUIDITY_TARGET';
    reason = executionBlocker;
  } else if (qualifiedMathematicalTP) {
    executionWarnings.push('TP1_MATHEMATICAL_DIAGNOSTIC_ONLY');
  } else if (setupAwareTargetOk) {
    executionWarnings.push('SETUP_AWARE_PLAN_ALLOWED');
    reason = `SETUP_AWARE_${setupAwarePlan.setupClass}_PLAN`;
  }

  const riskRewardRatio = Math.abs(tp1 - currentPrice) / Math.abs(currentPrice - stopLoss);
  const executionQuality = assessExecutionQuality({
    signal,
    klines,
    stages: safeStages,
    currentPrice,
    entryZone,
    riskRewardRatio,
    stopLoss,
    tpSource,
    hasStructuralTP1,
    qualifiedMathematicalTP,
    setupClass: setupAwarePlan?.setupClass,
    riskPlanQuality: setupAwarePlan?.riskPlanQuality,
    executionWarnings
  });
  const qualitySummary = buildTradeQuality({
    signal,
    directionalDecision,
    executionQuality,
    setupAwarePlan,
    hasQualifiedTarget,
    executionBlocked,
    executionBlocker
  });

  return {
    signal,
    entry: currentPrice,
    stopLoss,
    takeProfit1: tp1,
    takeProfit2: tp2,
    takeProfit3: tp3,
    confidenceScore: scoreObj.rawScore * 10,
    riskRewardRatio,
    reason: reason,
    tpSource,
    tpReason: tpSource === 'Operational Zone'
      ? 'TP ancorado na proxima zona operacional rankeada'
      : tpSource === 'Structural Liquidity Pool'
        ? 'TP ancorado em piscina estrutural de liquidez'
        : setupAwareTargetOk
          ? setupAwarePlan.tpReason
        : 'TP matematico usado apenas como fallback qualificado',
    slAnchor,
    slReason: setupAwarePlan?.adjusted && setupAwarePlan?.slReason
      ? setupAwarePlan.slReason
      : stopZone
      ? `SL atras da zona operacional ${stopZone.source}/${stopZone.timeframe}`
      : 'SL atras da estrutura protegida com buffer ATR',
    plannedEntry: entryZone?.midpoint || currentPrice,
    entryZone,
    stopZone,
    targetZones: targetZones.slice(0, 3),
    targetMetadata: [tp1, tp2, tp3].map((price, index) => {
      const zone = targetZones.find(z => Math.abs(price - getZoneTargetPrice(z, signal)) <= currentPrice * 1e-10);
      const originalIndex = [structuralTP1, structuralTP2, structuralTP3].findIndex(level => Number.isFinite(level) && Math.abs(price - level) <= currentPrice * 1e-10);
      const observed = Boolean(zone) || originalIndex >= 0;
      const sourceTimeframe = zone?.timeframe || ['1h', '4h', '1d'][originalIndex] || null;
      return { price, source: observed ? 'STRUCTURAL_LIQUIDITY' : setupAwareTargetOk ? 'SETUP_AWARE' : 'MATHEMATICAL_PROJECTION',
        sourceId: zone?.id || (observed ? `liquidity:${sourceTimeframe}:${price}` : null), sourceTimeframe,
        observedLevel: originalIndex >= 0 ? originalIndex + 1 : null,
        mathematical: !observed, diagnosticOnly: index === 0 && !observed && !setupAwareTargetOk,
        reason: observed ? 'Nivel observado em estrutura/zona' : 'Projecao em R, nao nivel estrutural observado' };
    }),
    hasStructuralTP: hasStructuralTP1,
    hasStructuralTP1,
    hasAnyStructuralTP,
    hasOperationalTarget: hasQualifiedTarget,
    targetPlanType,
    hasHigherStructuralTarget: hasHigherStructuralTargetBeyondMin,
    qualifiedMathematicalTP,
    qualifiedSetupAwareTP: setupAwareTargetOk,
    setupAwarePlan: {
      setupClass: setupAwarePlan?.setupClass || null,
      adjusted: setupAwarePlan?.adjusted === true,
      targetQuality: setupAwarePlan?.targetQuality || null
    },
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
    executionWarnings,
    executionQuality,
    directionBias: qualitySummary.directionBias,
    tradeQuality: qualitySummary.tradeQuality
  };
}

// analyze() removido — versão simplificada sem safeSlice representava risco de repaint.
// Usar analyzeAsset() no index.js que aplica safeSlice corretamente.
