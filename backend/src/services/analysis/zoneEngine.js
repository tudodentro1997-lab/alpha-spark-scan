import { findConfirmedSwings } from './marketStructureEngine.js';

const TF_WEIGHT = {
  '1m': 0.8,
  '5m': 0.9,
  '15m': 1.0,
  '1h': 1.25,
  '4h': 1.75,
  '1d': 2.25,
  '1w': 2.6
};

const SOURCE_WEIGHT = {
  swing_cluster: 1.2,
  structure: 1.15,
  order_block: 1.45,
  fair_value_gap: 1.0,
  liquidity: 1.1,
  confluence: 1.55
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function numberOr(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function calcATR(candles, period = 14) {
  if (!Array.isArray(candles) || candles.length < period + 1) return 0;
  const trs = [];
  for (let i = 1; i < candles.length; i++) {
    const current = candles[i];
    const previous = candles[i - 1];
    trs.push(Math.max(
      numberOr(current.high) - numberOr(current.low),
      Math.abs(numberOr(current.high) - numberOr(previous.close)),
      Math.abs(numberOr(current.low) - numberOr(previous.close))
    ));
  }
  const recent = trs.slice(-period);
  return recent.length ? recent.reduce((sum, tr) => sum + tr, 0) / recent.length : 0;
}

function getLookback(timeframe) {
  if (timeframe === '1w') return 12;
  if (timeframe === '1d') return 10;
  if (timeframe === '4h') return 7;
  if (timeframe === '1h') return 5;
  return 4;
}

function getTime(candle) {
  return candle?.time ?? candle?.openTime ?? candle?.timestamp ?? null;
}

function zoneMidpoint(zone) {
  return (numberOr(zone.top) + numberOr(zone.bottom)) / 2;
}

function normalizeZoneBounds(top, bottom) {
  const hi = Math.max(numberOr(top), numberOr(bottom));
  const lo = Math.min(numberOr(top), numberOr(bottom));
  return { top: hi, bottom: lo, midpoint: (hi + lo) / 2 };
}

function scoreZone({ source, timeframe, touches = 1, age = 0, currentPrice = 0, midpoint = 0, volumeScore = 0 }) {
  const tfWeight = TF_WEIGHT[timeframe] || 1;
  const srcWeight = SOURCE_WEIGHT[source] || 1;
  const touchScore = clamp(touches * 7, 4, 26);
  const freshnessScore = clamp(18 - (age * 0.18), 2, 18);
  const distancePct = currentPrice > 0 ? Math.abs(midpoint - currentPrice) / currentPrice : 0;
  const distancePenalty = clamp(distancePct * 120, 0, 16);
  return clamp(
    (22 * srcWeight) + (9 * tfWeight) + touchScore + freshnessScore + volumeScore - distancePenalty,
    1,
    100
  );
}

function createZone({
  type,
  role,
  side,
  top,
  bottom,
  timeframe,
  source,
  currentPrice,
  touches = 1,
  age = 0,
  index = null,
  time = null,
  status = 'valid',
  metadata = {}
}) {
  const bounds = normalizeZoneBounds(top, bottom);
  if (!Number.isFinite(bounds.top) || !Number.isFinite(bounds.bottom) || bounds.top <= 0 || bounds.bottom <= 0) {
    return null;
  }

  const score = scoreZone({
    source,
    timeframe,
    touches,
    age,
    currentPrice,
    midpoint: bounds.midpoint,
    volumeScore: numberOr(metadata.volumeScore, 0)
  });

  return {
    id: `${timeframe}:${source}:${role}:${Number(bounds.midpoint.toFixed(8))}:${index ?? 'na'}`,
    type,
    role,
    side,
    top: bounds.top,
    bottom: bounds.bottom,
    midpoint: bounds.midpoint,
    timeframe,
    source,
    sourceLabels: [source],
    status,
    score,
    touches,
    index,
    age,
    time,
    distancePct: currentPrice > 0 ? Math.abs(bounds.midpoint - currentPrice) / currentPrice : null,
    widthPct: bounds.midpoint > 0 ? (bounds.top - bounds.bottom) / bounds.midpoint : null,
    invalidationPrice: side === 'LONG' ? bounds.bottom : side === 'SHORT' ? bounds.top : null,
    metadata
  };
}

function clusterPoints(points, tolerance) {
  if (!Array.isArray(points) || points.length === 0) return [];
  const sorted = [...points].sort((a, b) => a.price - b.price);
  const clusters = [];
  let current = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    const point = sorted[i];
    const previous = current[current.length - 1];
    if (Math.abs(point.price - previous.price) <= tolerance) {
      current.push(point);
    } else {
      clusters.push(current);
      current = [point];
    }
  }
  clusters.push(current);
  return clusters;
}

function buildSwingZones({ candles, timeframe, currentPrice, atr }) {
  const lookback = getLookback(timeframe);
  const swings = findConfirmedSwings(candles, lookback);
  const pad = Math.max(atr * 0.18, currentPrice * 0.0008);
  const tolerance = Math.max(atr * 0.42, currentPrice * 0.0015);
  const zones = [];

  const makeSwingZone = (cluster, swingType) => {
    const prices = cluster.map(point => point.price);
    const midpoint = prices.reduce((sum, price) => sum + price, 0) / prices.length;
    const newestIndex = Math.max(...cluster.map(point => point.index));
    const age = Math.max(candles.length - 1 - newestIndex, 0);
    const top = Math.max(...prices) + pad;
    const bottom = Math.min(...prices) - pad;
    const role = swingType === 'low'
      ? (currentPrice >= midpoint ? 'support' : 'resistance')
      : (currentPrice <= midpoint ? 'resistance' : 'support');
    const side = role === 'support' ? 'LONG' : 'SHORT';

    return createZone({
      type: swingType === 'low' ? 'swing_low_cluster' : 'swing_high_cluster',
      role,
      side,
      top,
      bottom,
      timeframe,
      source: 'swing_cluster',
      currentPrice,
      touches: cluster.length,
      age,
      index: newestIndex,
      time: getTime(candles[newestIndex]),
      metadata: {
        swingType,
        flipped: (swingType === 'low' && role === 'resistance') || (swingType === 'high' && role === 'support')
      }
    });
  };

  for (const cluster of clusterPoints(swings.lows, tolerance)) {
    const zone = makeSwingZone(cluster, 'low');
    if (zone) zones.push(zone);
  }

  for (const cluster of clusterPoints(swings.highs, tolerance)) {
    const zone = makeSwingZone(cluster, 'high');
    if (zone) zones.push(zone);
  }

  return zones;
}

function buildStructureZones({ structure = {}, timeframe, currentPrice, atr }) {
  const pad = Math.max(atr * 0.16, currentPrice * 0.0008);
  const zones = [];
  const addLevel = (level, role, type) => {
    if (!Number.isFinite(Number(level)) || Number(level) <= 0) return;
    const price = Number(level);
    const side = role === 'support' ? 'LONG' : 'SHORT';
    const zone = createZone({
      type,
      role,
      side,
      top: price + pad,
      bottom: price - pad,
      timeframe,
      source: 'structure',
      currentPrice,
      touches: 2,
      age: 4,
      metadata: { structureType: type }
    });
    if (zone) zones.push(zone);
  };

  if (structure.rangeLow && currentPrice >= structure.rangeLow) {
    addLevel(structure.rangeLow, 'support', 'range_low');
  }
  if (structure.rangeHigh && currentPrice <= structure.rangeHigh) {
    addLevel(structure.rangeHigh, 'resistance', 'range_high');
  }
  if (structure.protectedLow && currentPrice >= structure.protectedLow) {
    addLevel(structure.protectedLow, 'support', 'protected_low');
  }
  if (structure.protectedHigh && currentPrice <= structure.protectedHigh) {
    addLevel(structure.protectedHigh, 'resistance', 'protected_high');
  }

  return zones;
}

function buildSmartMoneyZones({ smartMoneyZones = {}, timeframe, currentPrice, atr, candlesLength }) {
  const zones = [];
  const pad = Math.max(atr * 0.08, currentPrice * 0.0004);

  for (const ob of smartMoneyZones.orderBlocks || []) {
    if (ob.lifecycle && ob.lifecycle.tradable === false) continue;
    if (['invalidated', 'mitigated', 'stale'].includes(ob.status)) continue;
    const role = ob.type === 'bullish' ? 'support' : 'resistance';
    const side = ob.type === 'bullish' ? 'LONG' : 'SHORT';
    const bounds = normalizeZoneBounds(ob.top, ob.bottom);
    const invalidated =
      (ob.type === 'bullish' && currentPrice < bounds.bottom) ||
      (ob.type === 'bearish' && currentPrice > bounds.top);
    if (invalidated) continue;

    const index = Number.isFinite(Number(ob.index)) ? Number(ob.index) : null;
    const zone = createZone({
      type: `${ob.type}_order_block`,
      role,
      side,
      top: bounds.top + pad,
      bottom: bounds.bottom - pad,
      timeframe,
      source: 'order_block',
      currentPrice,
      touches: 2,
      age: Number.isFinite(Number(ob.lifecycle?.age)) ? Number(ob.lifecycle.age) : index === null ? 10 : Math.max(candlesLength - 1 - index, 0),
      index,
      status: ob.status || ob.lifecycle?.status || 'valid',
      metadata: {
        original: ob,
        lifecycle: ob.lifecycle || null,
        volumeScore: numberOr(ob.volume_score, 1) * 4
      }
    });
    if (zone) zones.push(zone);
  }

  for (const fvg of smartMoneyZones.fairValueGaps || []) {
    if (fvg.lifecycle && fvg.lifecycle.tradable === false) continue;
    if (['invalidated', 'mitigated', 'stale'].includes(fvg.status)) continue;
    const role = fvg.type === 'bullish' ? 'support' : 'resistance';
    const side = fvg.type === 'bullish' ? 'LONG' : 'SHORT';
    const bounds = normalizeZoneBounds(fvg.top, fvg.bottom);
    const invalidated =
      (fvg.type === 'bullish' && currentPrice < bounds.bottom) ||
      (fvg.type === 'bearish' && currentPrice > bounds.top);
    if (invalidated) continue;

    const index = Number.isFinite(Number(fvg.index)) ? Number(fvg.index) : null;
    const zone = createZone({
      type: `${fvg.type}_fair_value_gap`,
      role,
      side,
      top: bounds.top,
      bottom: bounds.bottom,
      timeframe,
      source: 'fair_value_gap',
      currentPrice,
      touches: 1,
      age: Number.isFinite(Number(fvg.lifecycle?.age)) ? Number(fvg.lifecycle.age) : index === null ? 12 : Math.max(candlesLength - 1 - index, 0),
      index,
      status: fvg.status || fvg.lifecycle?.status || 'valid',
      metadata: { original: fvg, lifecycle: fvg.lifecycle || null, gapSize: fvg.size }
    });
    if (zone) zones.push(zone);
  }

  return zones;
}

function normalizeLiquidityCluster(cluster, fallbackType) {
  if (typeof cluster === 'number') {
    return { price: cluster, min: cluster, max: cluster, points: 1, type: fallbackType };
  }
  const price = numberOr(cluster?.price);
  const min = Number.isFinite(Number(cluster?.min)) ? Number(cluster.min) : price;
  const max = Number.isFinite(Number(cluster?.max)) ? Number(cluster.max) : price;
  return {
    price,
    min: Math.min(min, max),
    max: Math.max(min, max),
    points: numberOr(cluster?.points, 1),
    type: cluster?.type || fallbackType
  };
}

function buildLiquidityZones({ liquidity = {}, timeframe, currentPrice, atr }) {
  const zones = [];
  const pad = Math.max(atr * 0.12, currentPrice * 0.0008);
  const highClusters = liquidity?.internal?.highClusters || liquidity?.internal?.highs || [];
  const lowClusters = liquidity?.internal?.lowClusters || liquidity?.internal?.lows || [];

  for (const raw of highClusters) {
    const cluster = normalizeLiquidityCluster(raw, 'BSL');
    if (!cluster.price || cluster.price <= currentPrice) continue;
    const zone = createZone({
      type: 'buy_side_liquidity',
      role: 'liquidity',
      side: 'ABOVE',
      top: cluster.max + pad,
      bottom: cluster.min - pad,
      timeframe,
      source: 'liquidity',
      currentPrice,
      touches: cluster.points,
      age: 8,
      metadata: { liquidityType: 'above', original: raw }
    });
    if (zone) zones.push(zone);
  }

  for (const raw of lowClusters) {
    const cluster = normalizeLiquidityCluster(raw, 'SSL');
    if (!cluster.price || cluster.price >= currentPrice) continue;
    const zone = createZone({
      type: 'sell_side_liquidity',
      role: 'liquidity',
      side: 'BELOW',
      top: cluster.max + pad,
      bottom: cluster.min - pad,
      timeframe,
      source: 'liquidity',
      currentPrice,
      touches: cluster.points,
      age: 8,
      metadata: { liquidityType: 'below', original: raw }
    });
    if (zone) zones.push(zone);
  }

  return zones;
}

function zonesOverlapOrTouch(a, b, tolerance) {
  return a.bottom <= b.top + tolerance && b.bottom <= a.top + tolerance;
}

function mergeOperationalZones(zones, currentPrice, atr) {
  const result = [];
  const tolerance = Math.max(atr * 0.25, currentPrice * 0.001);
  const sorted = [...zones].sort((a, b) => {
    if (a.role !== b.role) return a.role.localeCompare(b.role);
    return a.bottom - b.bottom;
  });

  for (const zone of sorted) {
    const last = result[result.length - 1];
    if (last && last.role === zone.role && zonesOverlapOrTouch(last, zone, tolerance)) {
      last.top = Math.max(last.top, zone.top);
      last.bottom = Math.min(last.bottom, zone.bottom);
      last.midpoint = zoneMidpoint(last);
      last.touches += zone.touches;
      last.score = clamp(Math.max(last.score, zone.score) + Math.min(24, zone.score * 0.22), 1, 100);
      last.source = 'confluence';
      last.sourceLabels = [...new Set([...(last.sourceLabels || []), ...(zone.sourceLabels || [zone.source])])];
      last.timeframes = [...new Set([...(last.timeframes || [last.timeframe]), zone.timeframe])];
      last.distancePct = currentPrice > 0 ? Math.abs(last.midpoint - currentPrice) / currentPrice : null;
      last.widthPct = last.midpoint > 0 ? (last.top - last.bottom) / last.midpoint : null;
      last.metadata = {
        ...(last.metadata || {}),
        mergedZones: [...(last.metadata?.mergedZones || []), zone]
      };
    } else {
      result.push({
        ...zone,
        timeframes: zone.timeframes || [zone.timeframe]
      });
    }
  }

  return result;
}

function sortByOperationalDistance(a, b, currentPrice) {
  const da = zoneDistanceAbs(a, currentPrice);
  const db = zoneDistanceAbs(b, currentPrice);
  if (Math.abs(da - db) > currentPrice * 0.001) return da - db;
  return b.score - a.score;
}

function dedupeTargetZones(zones, currentPrice) {
  const tolerance = Math.max(currentPrice * 0.001, 0.00000001);
  const result = [];
  for (const zone of zones) {
    const target = zone.midpoint;
    if (!result.some(existing => Math.abs(existing.midpoint - target) <= tolerance)) {
      result.push(zone);
    }
  }
  return result;
}

export function priceInZone(price, zone, buffer = 0) {
  if (!zone || !Number.isFinite(Number(price))) return false;
  return price >= zone.bottom - buffer && price <= zone.top + buffer;
}

export function zoneDistanceAbs(zone, price) {
  if (!zone || !Number.isFinite(Number(price))) return Infinity;
  if (priceInZone(price, zone)) return 0;
  return Math.min(Math.abs(price - zone.top), Math.abs(price - zone.bottom));
}

export function distanceToZonePct(price, zone) {
  if (!Number.isFinite(Number(price)) || price <= 0) return null;
  return zoneDistanceAbs(zone, price) / price;
}

export function getZoneTargetPrice(zone, direction) {
  if (!zone) return null;
  if (direction === 'LONG') return zone.bottom;
  if (direction === 'SHORT') return zone.top;
  return zone.midpoint;
}

export function buildZoneMap({ currentPrice, contexts = [] } = {}) {
  const cleanCurrentPrice = numberOr(currentPrice);
  const allZones = [];
  const atrValues = [];

  for (const context of contexts) {
    const candles = Array.isArray(context?.candles) ? context.candles : [];
    if (candles.length < 12) continue;

    const timeframe = context.timeframe || '1h';
    const contextPrice = cleanCurrentPrice || numberOr(candles[candles.length - 1]?.close);
    const atr = calcATR(candles, 14) || contextPrice * 0.01;
    atrValues.push(atr);

    allZones.push(...buildSwingZones({ candles, timeframe, currentPrice: contextPrice, atr }));
    allZones.push(...buildStructureZones({
      structure: context.structure,
      timeframe,
      currentPrice: contextPrice,
      atr
    }));
    allZones.push(...buildSmartMoneyZones({
      smartMoneyZones: context.smartMoneyZones,
      timeframe,
      currentPrice: contextPrice,
      atr,
      candlesLength: candles.length
    }));
    allZones.push(...buildLiquidityZones({
      liquidity: context.liquidity,
      timeframe,
      currentPrice: contextPrice,
      atr
    }));
  }

  const globalAtr = atrValues.length
    ? atrValues.reduce((sum, value) => sum + value, 0) / atrValues.length
    : cleanCurrentPrice * 0.01;

  const operational = mergeOperationalZones(
    allZones.filter(zone => zone.role === 'support' || zone.role === 'resistance'),
    cleanCurrentPrice,
    globalAtr
  );

  const supports = operational
    .filter(zone => zone.role === 'support' && zone.bottom <= cleanCurrentPrice)
    .sort((a, b) => sortByOperationalDistance(a, b, cleanCurrentPrice));

  const resistances = operational
    .filter(zone => zone.role === 'resistance' && zone.top >= cleanCurrentPrice)
    .sort((a, b) => sortByOperationalDistance(a, b, cleanCurrentPrice));

  const liquidityZones = allZones.filter(zone => zone.role === 'liquidity');
  const liquidityAbove = dedupeTargetZones(
    liquidityZones.filter(zone => zone.midpoint > cleanCurrentPrice).sort((a, b) => a.midpoint - b.midpoint),
    cleanCurrentPrice
  );
  const liquidityBelow = dedupeTargetZones(
    liquidityZones.filter(zone => zone.midpoint < cleanCurrentPrice).sort((a, b) => b.midpoint - a.midpoint),
    cleanCurrentPrice
  );

  return {
    version: 'zone-engine-v1',
    currentPrice: cleanCurrentPrice,
    atr: globalAtr,
    zones: [...operational, ...liquidityZones].sort((a, b) => b.score - a.score),
    operationalZones: operational.sort((a, b) => b.score - a.score),
    supports,
    resistances,
    liquidityAbove,
    liquidityBelow,
    primarySupport: supports[0] || null,
    primaryResistance: resistances[0] || null,
    diagnostics: {
      contexts: contexts.length,
      totalZones: allZones.length,
      operationalZones: operational.length,
      supportCount: supports.length,
      resistanceCount: resistances.length,
      liquidityAboveCount: liquidityAbove.length,
      liquidityBelowCount: liquidityBelow.length
    }
  };
}

export function selectEntryZone(zoneMap, direction, currentPrice = zoneMap?.currentPrice) {
  if (!zoneMap || !direction) return null;
  const zones = direction === 'LONG' ? zoneMap.supports || [] : zoneMap.resistances || [];
  if (!zones.length) return null;
  return [...zones].sort((a, b) => sortByOperationalDistance(a, b, currentPrice || zoneMap.currentPrice))[0] || null;
}

export function selectStopZone(zoneMap, direction, currentPrice = zoneMap?.currentPrice, entryZone = null) {
  if (!zoneMap || !direction) return null;
  if (entryZone) return entryZone;
  return selectEntryZone(zoneMap, direction, currentPrice);
}

export function selectTargetZones(zoneMap, direction, currentPrice = zoneMap?.currentPrice, options = {}) {
  if (!zoneMap || !direction || !Number.isFinite(Number(currentPrice))) return [];
  const minDistance = Number(options.minDistance || 0);
  const candidates = direction === 'LONG'
    ? [...(zoneMap.resistances || []), ...(zoneMap.liquidityAbove || [])]
      .filter(zone => getZoneTargetPrice(zone, 'LONG') > currentPrice + minDistance)
      .sort((a, b) => getZoneTargetPrice(a, 'LONG') - getZoneTargetPrice(b, 'LONG') || b.score - a.score)
    : [...(zoneMap.supports || []), ...(zoneMap.liquidityBelow || [])]
      .filter(zone => getZoneTargetPrice(zone, 'SHORT') < currentPrice - minDistance)
      .sort((a, b) => getZoneTargetPrice(b, 'SHORT') - getZoneTargetPrice(a, 'SHORT') || b.score - a.score);

  return dedupeTargetZones(candidates, currentPrice).slice(0, 6);
}
