import {
  calculateScenarioScore,
  calculateRiskRewardRatio,
  classifyScenario,
  hasActionableConditionalScenario as scoreHasActionableConditionalScenario,
  hasReliableMarketStructure as scoreHasReliableMarketStructure,
  SCENARIO_QUALITY,
  SCENARIO_SCORE_THRESHOLDS
} from './validationMapScoring.js';
import { getOfficialMultiTFTrend } from './mtfAdapter.js';
import { inspectCandleSeries } from './candleIntegrity.js';

export const VALIDATION_MAP_STATUS = Object.freeze({
  NO_TRADE: 'NO_TRADE',
  SETUP_FORMING: 'SETUP_FORMING'
});

export const VALIDATION_MAP_CONSTANTS = Object.freeze({
  MIN_CANDLES_REQUIRED: 50,
  ATR_LOOKBACK: 100,
  ATR_PERCENTILE_LOW: 5,
  ATR_PERCENTILE_HIGH: 95,
  STRUCTURE_QUALITY_THRESHOLD: SCENARIO_SCORE_THRESHOLDS.MIN_STRUCTURE_QUALITY,
  MIN_LEVEL_STRENGTH: 0.5,
  MIN_ZONE_SCORE: 50,
  RSI_OVERBOUGHT_EXTREME: 80,
  RSI_OVERSOLD_EXTREME: 20,
  VOLUME_DEAD_RATIO: 0.7,
  MIN_ATR_DISTANCE_TO_TARGET: 0.5,
  ATR_MARGIN_MIN_MULTIPLIER: 0.1,
  ATR_MARGIN_MAX_MULTIPLIER: 0.35,
  ATR_MARGIN_DEFAULT_MULTIPLIER: 0.2,
  STRUCTURE_STOP_ATR_BUFFER: 0.2,
  FALLBACK_STOP_ATR_MULTIPLIER: 1.2,
  TP2_R_MULTIPLIER: 1.5,
  TP3_R_MULTIPLIER: 2,
  MIN_RR_TP1: SCENARIO_SCORE_THRESHOLDS.MIN_RR_FULL,
  FLOAT_EPSILON: 1e-9
});

export const WAIT_LANGUAGE_TEMPLATES = Object.freeze({
  awaitingBreakout: (level) => `Se romper e fechar acima de ${formatPrice(level)}, e confirmar volume, o cenario de LONG passa a ser valido.`,
  awaitingBreakdown: (level) => `Caso perca ${formatPrice(level)} com fechamento e confirme volume vendedor, o cenario de SHORT passa a ser valido.`,
  neutralZone: () => 'Ativo em zona neutra. Entrada ainda nao validada - aguardar candle fechado e confirmacao tecnica.',
  setupForming: () => 'O ativo ainda nao validou entrada. Aguardar confirmacao.',
  noReliableStructure: () => 'Estrutura de suporte/resistencia insuficiente para projetar cenarios.',
  noActionableScenario: () => 'Estrutura existe, mas nenhum cenario condicional atinge criterio minimo de qualidade no momento.',
  insufficientData: () => 'O ativo nao apresenta estrutura tecnica suficiente para montar um mapa de validacao confiavel no momento.',
  decisionZone: () => 'Ativo em zona de decisao - ambos os cenarios sao tecnicamente possiveis.',
  waitClosedCandle: () => 'Aguardar candle fechado antes de validar entrada.',
  waitVolumeConfirmation: () => 'Aguardar volume acima da media para confirmar o movimento.',
  waitRetest: (min, max) => `Aguardar reteste na zona entre ${formatPrice(min)} e ${formatPrice(max)}.`,
  invalidatedBelow: (level) => `Fechamento abaixo de ${formatPrice(level)} apos o rompimento invalida o cenario.`,
  invalidatedAbove: (level) => `Fechamento acima de ${formatPrice(level)} apos a perda do suporte invalida o cenario.`
});

export const DECISION_LANGUAGE_BLOCKLIST = Object.freeze([
  'vai subir',
  'vai cair',
  'garantido',
  'garantida',
  'certo',
  'certeza',
  'infalivel',
  'sem risco'
]);

function asNumber(...values) {
  for (const value of values) {
    if (typeof value !== 'number' && typeof value !== 'string') continue;
    if (typeof value === 'string' && !value.trim()) continue;
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric;
  }
  return null;
}

export function buildValidationMapVolumeData(closedCandles = []) {
  const sample = Array.isArray(closedCandles) ? closedCandles.slice(-20) : [];
  const volumes = sample.map(candle => asNumber(candle?.volume));
  const currentVolume = volumes.at(-1) ?? null;
  const valid = sample.length === 20 && volumes.every(volume => volume !== null && volume >= 0);
  const avgVolume = valid ? volumes.reduce((sum, volume) => sum + volume, 0) / 20 : null;
  return {
    currentVolume: currentVolume !== null && currentVolume >= 0 ? currentVolume : null,
    avgVolume: Number.isFinite(avgVolume) ? avgVolume : null,
    source: 'closed-candles-volume20',
    sampleSize: sample.length
  };
}

function normalizeAntiRepaintVerdict(marketData, params) {
  const ledger = marketData.antiRepaintLedger;
  const verdict = ledger?.verdict;
  if (!verdict || typeof verdict !== 'object') return 'UNKNOWN';
  const row = ledger.timeframes?.[params.timeframe];
  const asOfTime = asNumber(ledger.asOfTime);
  if (ledger.executionTF !== params.timeframe || !row?.usable || asOfTime === null) return 'UNSAFE';
  // Recheck integrity when consuming the execution candles, not just a CLEAN label.
  const traditional = ['forex', 'stock', 'stocks', 'commodity', 'commodities'].includes(String(marketData.marketType || marketData.assetClass || '').toLowerCase());
  const integrity = inspectCandleSeries(params.candles, params.timeframe, asOfTime, { requireContinuity: !traditional, requireVolume: !traditional });
  if (!integrity.executionSafe || integrity.count !== row.closedCandles
    || integrity.lastCloseTime !== row.lastClosedCloseTime) return 'UNSAFE';
  return verdict.lookaheadProtected === true && verdict.repaintRisk === 'low'
    && (!Object.hasOwn(verdict, 'verdict') || verdict.verdict === 'CLEAN') ? 'CLEAN' : 'UNSAFE';
}

function formatPrice(value) {
  const numeric = asNumber(value);
  if (numeric === null) return 'N/A';
  if (Math.abs(numeric) >= 1000) return numeric.toFixed(2);
  if (Math.abs(numeric) >= 1) return numeric.toFixed(4);
  return numeric.toPrecision(6);
}

function normalizeTrend(trend) {
  const text = String(trend || '').toLowerCase();
  if (['bullish', 'long', 'up', 'alta', 'buy'].includes(text)) return 'bullish';
  if (['bearish', 'short', 'down', 'baixa', 'sell'].includes(text)) return 'bearish';
  if (['sideways', 'range', 'neutral', 'lateral', 'neutro'].includes(text)) return 'sideways';
  return text || 'unknown';
}

function normalizeStructureTrend(trend) {
  const text = String(trend || '').toUpperCase();
  if (['BULLISH', 'UPTREND', 'LONG'].includes(text)) return 'BULLISH';
  if (['BEARISH', 'DOWNTREND', 'SHORT'].includes(text)) return 'BEARISH';
  if (['RANGE', 'SIDEWAYS', 'NEUTRAL', 'CHOPPY'].includes(text)) return 'SIDEWAYS';
  return text || 'UNKNOWN';
}

function getLevelPrice(level) {
  return asNumber(level?.level, level?.price, level?.midpoint, level?.middle);
}

function getLevelTop(level) {
  return asNumber(level?.top, level?.max, level?.upper, getLevelPrice(level));
}

function getLevelBottom(level) {
  return asNumber(level?.bottom, level?.min, level?.lower, getLevelPrice(level));
}

function getLevelStrength(level) {
  const explicit = asNumber(level?.strength, level?.score, level?.quality, level?.weight);
  if (explicit === null) return null;
  return explicit > 1 ? explicit / 100 : explicit;
}

function levelTouches(level) {
  return asNumber(level?.touches, level?.validTouches, level?.reactions);
}

function getZoneStrength(zone) {
  const explicit = asNumber(zone?.strength, zone?.quality, zone?.weight);
  if (explicit !== null) return explicit > 1 ? explicit / 100 : explicit;
  const score = getZoneScore(zone);
  return score !== null ? score / 100 : null;
}

function getZoneScore(zone) {
  const explicit = asNumber(zone?.score, zone?.qualityScore, zone?.relevanceScore);
  if (explicit === null) return null;
  return explicit > 1 ? explicit : explicit * 100;
}

function normalizeZoneRole(role) {
  const text = String(role || '').toLowerCase();
  if (['support', 'suporte', 'demand', 'demand_zone'].includes(text)) return 'support';
  if (['resistance', 'resistencia', 'supply', 'supply_zone'].includes(text)) return 'resistance';
  return text;
}

function zoneToLegacyLevel(zone) {
  if (!zone) return null;
  const midpoint = asNumber(zone.midpoint, zone.middle, zone.level, zone.price);
  const top = asNumber(zone.top, zone.max, zone.upper, midpoint);
  const bottom = asNumber(zone.bottom, zone.min, zone.lower, midpoint);
  const score = getZoneScore(zone);
  return {
    level: midpoint,
    price: midpoint,
    midpoint,
    top,
    bottom,
    strength: getZoneStrength(zone),
    score,
    touches: levelTouches(zone),
    invalidationPrice: asNumber(zone.invalidationPrice, zone.invalidation, zone.invalidBelow, zone.invalidAbove)
  };
}

function getZoneCandidates(input = {}, role, direction = 'above') {
  const currentPrice = asNumber(input.currentPrice);
  if (currentPrice === null) return [];
  const zones = Array.isArray(input.zoneMap?.zones)
    ? input.zoneMap.zones
    : Array.isArray(input.zones)
      ? input.zones
      : [];
  return zones
    .filter((zone) => normalizeZoneRole(zone.role || zone.type) === role)
    .map((zone) => ({
      ...zone,
      midpoint: asNumber(zone.midpoint, zone.middle, zone.level, zone.price),
      top: asNumber(zone.top, zone.max, zone.upper, zone.midpoint, zone.level, zone.price),
      bottom: asNumber(zone.bottom, zone.min, zone.lower, zone.midpoint, zone.level, zone.price),
      score: getZoneScore(zone)
    }))
    .filter((zone) => zone.midpoint !== null)
    .filter((zone) => direction === 'below' ? zone.midpoint < currentPrice : zone.midpoint > currentPrice)
    .sort((a, b) => {
      const distanceA = Math.abs(a.midpoint - currentPrice);
      const distanceB = Math.abs(b.midpoint - currentPrice);
      if (distanceA !== distanceB) return distanceA - distanceB;
      return (b.score ?? 0) - (a.score ?? 0);
    });
}

function selectTargetZone(input = {}, role, direction = 'above') {
  return getZoneCandidates(input, role, direction)[0] || null;
}

function enforceMinimumZoneWidth(rawZone, minMargin) {
  const midpoint = asNumber(rawZone?.midpoint);
  const min = asNumber(rawZone?.min, rawZone?.bottom);
  const max = asNumber(rawZone?.max, rawZone?.top);
  if (min === null || max === null) return null;
  const width = Math.abs(max - min);
  if (width >= minMargin * 2) return { min, max };
  const center = midpoint ?? (min + max) / 2;
  return { min: center - minMargin, max: center + minMargin };
}

function buildAuditLog(input = {}) {
  return {
    generatedAt: new Date(0).toISOString(),
    engine: 'validation-map-v1',
    pureCalculation: true,
    ...input
  };
}

function noTrade({ message, reason, params, extra = {} }) {
  return {
    analysisStatus: VALIDATION_MAP_STATUS.NO_TRADE,
    validationMap: null,
    message,
    audit: buildAuditLog({
      finalStatus: VALIDATION_MAP_STATUS.NO_TRADE,
      symbol: params?.symbol,
      timeframe: params?.timeframe,
      reason,
      ...extra
    })
  };
}

function getCandleAtrValue(candle) {
  return asNumber(candle?.atr, candle?.atrValue);
}

export function calculatePercentileRank(value, candles = [], lookback = VALIDATION_MAP_CONSTANTS.ATR_LOOKBACK) {
  const numeric = asNumber(value);
  if (numeric === null) return null;
  const sampleCandles = candles.slice(-lookback);
  const values = [];
  sampleCandles.forEach((candle) => {
    const atrValue = getCandleAtrValue(candle);
    if (atrValue !== null && atrValue > 0) values.push(atrValue);
  });
  if (values.length < Math.min(VALIDATION_MAP_CONSTANTS.MIN_CANDLES_REQUIRED, lookback)) return null;
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  if (minValue === maxValue) {
    return numeric === minValue ? 50 : (numeric < minValue ? 0 : 100);
  }
  const belowOrEqual = values.filter((item) => item <= numeric).length;
  return (belowOrEqual / values.length) * 100;
}

function resolveAtrPercentile(marketData = {}, atr, candles = []) {
  const explicitPercentile = asNumber(
    marketData.atrPercentile,
    marketData.volatilityState?.atrPercentile,
    marketData.volatilityState?.percentile
  );
  if (explicitPercentile !== null) return explicitPercentile;
  return calculatePercentileRank(atr, candles, VALIDATION_MAP_CONSTANTS.ATR_LOOKBACK);
}

export function isVolatilityAnomalous(atr, candles = [], marketData = {}) {
  const percentile = resolveAtrPercentile(marketData, atr, candles);
  if (percentile === null) return false;
  return percentile > VALIDATION_MAP_CONSTANTS.ATR_PERCENTILE_HIGH ||
    percentile < VALIDATION_MAP_CONSTANTS.ATR_PERCENTILE_LOW;
}

export function hasConflictingIndicators(marketData = {}) {
  const trends = marketData.trend || {};
  const regime = String(marketData.structure?.regime || '').toUpperCase();
  const regimeUnstable = regime === 'CHOPPY' || regime === 'UNDEFINED';
  const normalized = [trends.d1, trends.h4, trends.h1].map(normalizeTrend);
  const trendsAllDiffer = new Set(normalized).size === 3 && normalized.every((trend) => trend !== 'unknown');
  const rsi = asNumber(marketData.rsi);
  const histogram = asNumber(marketData.macd?.histogram, marketData.macd?.histogramValue);
  const rsiMacdDisagree = rsi !== null && histogram !== null && (
    (rsi > 55 && histogram < 0) ||
    (rsi < 45 && histogram > 0)
  );
  return Boolean((trendsAllDiffer || regimeUnstable) && rsiMacdDisagree);
}

function determineNoTradeReason(marketData = {}, candles = []) {
  const hasOfficialZones = Array.isArray(marketData.zoneMap?.zones) && marketData.zoneMap.zones.length > 0;
  if (!Array.isArray(candles) || candles.length < VALIDATION_MAP_CONSTANTS.MIN_CANDLES_REQUIRED) {
    return `candles insuficientes (${candles?.length || 0} < ${VALIDATION_MAP_CONSTANTS.MIN_CANDLES_REQUIRED})`;
  }
  if (!hasOfficialZones && !marketData.support && !marketData.resistance) return 'sem suporte e resistencia confiaveis';
  if (asNumber(marketData.atr) === null || asNumber(marketData.atr) === 0) return 'ATR ausente ou zerado';
  if (isVolatilityAnomalous(marketData.atr, candles, marketData)) {
    const percentile = resolveAtrPercentile(marketData, marketData.atr, candles);
    return `ATR anomalo no percentil ${percentile?.toFixed(2)}`;
  }
  if (hasConflictingIndicators(marketData)) return 'tendencias principais e RSI/MACD em conflito';
  return 'estrutura tecnica insuficiente';
}

function normalizeVolumeData(marketDataOrVolume = {}) {
  const source = marketDataOrVolume.volumeData || marketDataOrVolume.volumeState || marketDataOrVolume;
  const current = asNumber(source.currentVolume, source.current, source.last, source.volume);
  const average = asNumber(source.avgVolume, source.averageVolume, source.average, source.avg);
  return {
    current,
    average,
    currentVolume: current,
    avgVolume: average,
    source: source.source || (marketDataOrVolume.volumeData ? 'raw-volumeData' : 'volumeState')
  };
}

function buildStructureForScore(marketData = {}, direction = 'LONG') {
  const targetZone = direction === 'LONG'
    ? selectTargetZone(marketData, 'support', 'below') || selectTargetZone(marketData, 'resistance', 'above')
    : selectTargetZone(marketData, 'resistance', 'above') || selectTargetZone(marketData, 'support', 'below');
  const level = zoneToLegacyLevel(targetZone) || (direction === 'LONG'
    ? marketData.support || marketData.resistance
    : marketData.resistance || marketData.support);
  const officialStructure = marketData.structure || marketData.marketStructure || {};
  const swingStructure = marketData.swingStructure || officialStructure || {};
  return {
    zone: level ? {
      midpoint: getLevelPrice(level),
      touches: levelTouches(level),
      score: getLevelStrength(level) !== null ? getLevelStrength(level) * 100 : undefined
    } : null,
    trend: officialStructure.trend || swingStructure.trend || swingStructure.structureTrend || marketData.trend?.h1,
    hasHHHL: Boolean(swingStructure.hasHHHL || swingStructure.hasHigherHigh && swingStructure.hasHigherLow),
    hasLHLL: Boolean(swingStructure.hasLHLL || swingStructure.hasLowerHigh && swingStructure.hasLowerLow),
    swings: swingStructure.swings || officialStructure.swings
  };
}

export function calculateStructureQuality(marketData = {}, currentPrice = 0) {
  const regime = String(marketData.structure?.regime || '').toUpperCase();
  const regimePenalty = (regime === 'CHOPPY' || regime === 'UNDEFINED') ? 0.7 : 1;
  const syntheticScore = calculateScenarioScore({
    direction: 'LONG',
    currentPrice,
    atr: marketData.atr,
    structure: buildStructureForScore(marketData, 'LONG'),
    trends: {
      '1d': marketData.trend?.d1,
      '4h': marketData.trend?.h4,
      '1h': marketData.trend?.h1
    },
    volumeRatio: 1,
    volatility: { atrPct: 1, p10: 0.1, p25: 0.5, p75: 2, p90: 4 },
    riskRewardRatio: 1,
    indicators: {
      rsi: 50,
      macdHistogram: 0,
      price: currentPrice,
      ema50: currentPrice,
      ema200: currentPrice
    }
  });
  return (syntheticScore.structureQuality || syntheticScore.structure / 20) * regimePenalty;
}

function classifyVolumeState(volumeState = {}) {
  const normalized = normalizeVolumeData(volumeState);
  const current = normalized.current;
  const average = normalized.average;
  if (current === null || current < 0 || average === null || average <= 0) return 'UNKNOWN';
  const ratio = current / average;
  if (!Number.isFinite(ratio)) return 'UNKNOWN';
  if (ratio >= 1.5) return 'STRONG';
  if (ratio >= 0.9) return 'NORMAL';
  if (ratio >= VALIDATION_MAP_CONSTANTS.VOLUME_DEAD_RATIO) return 'WEAK';
  return 'DEAD';
}

function classifyVolatility(atr, candles = [], marketData = {}) {
  const percentile = resolveAtrPercentile(marketData, atr, candles);
  if (percentile === null) return 'UNKNOWN';
  if (percentile > VALIDATION_MAP_CONSTANTS.ATR_PERCENTILE_HIGH) return 'EXTREME_HIGH';
  if (percentile < VALIDATION_MAP_CONSTANTS.ATR_PERCENTILE_LOW) return 'EXTREME_LOW';
  if (percentile >= 25 && percentile <= 75) return 'NORMAL';
  return 'ELEVATED';
}

function calculateATRMargin(atr) {
  const numericAtr = asNumber(atr) || 0;
  const defaultMargin = numericAtr * VALIDATION_MAP_CONSTANTS.ATR_MARGIN_DEFAULT_MULTIPLIER;
  const minMargin = numericAtr * VALIDATION_MAP_CONSTANTS.ATR_MARGIN_MIN_MULTIPLIER;
  const maxMargin = numericAtr * VALIDATION_MAP_CONSTANTS.ATR_MARGIN_MAX_MULTIPLIER;
  return Math.min(maxMargin, Math.max(minMargin, defaultMargin));
}

function isStrongDowntrendWithoutRecovery(trend = {}, swingStructure = {}, structure = {}) {
  if (normalizeStructureTrend(structure.trend) === 'BEARISH' && String(structure.phase || '').toUpperCase() !== 'RECOVERY') {
    return true;
  }
  const bearishCount = [trend.d1, trend.h4, trend.h1].filter((item) => normalizeTrend(item) === 'bearish').length;
  return bearishCount >= 2 && !swingStructure.choch && !swingStructure.bosBullish && !swingStructure.reclaim;
}

function isStrongUptrendWithoutWeakness(trend = {}, swingStructure = {}, structure = {}) {
  if (normalizeStructureTrend(structure.trend) === 'BULLISH' && String(structure.phase || '').toUpperCase() !== 'WEAKNESS') {
    return true;
  }
  const bullishCount = [trend.d1, trend.h4, trend.h1].filter((item) => normalizeTrend(item) === 'bullish').length;
  return bullishCount >= 2 && !swingStructure.choch && !swingStructure.bosBearish && !swingStructure.breakdown;
}

function calculateLongStop({ retestZone, nearestSupport, lastRelevantLow, atr }) {
  const invalidationPrice = asNumber(nearestSupport?.invalidationPrice);
  if (invalidationPrice !== null && invalidationPrice < retestZone.min) return invalidationPrice;
  const supportBottom = getLevelBottom(nearestSupport);
  const low = asNumber(lastRelevantLow?.price, lastRelevantLow);
  const candidates = [supportBottom, low].filter((item) => item !== null && item < retestZone.min);
  const anchor = candidates.length ? Math.max(...candidates) : retestZone.min - atr * VALIDATION_MAP_CONSTANTS.FALLBACK_STOP_ATR_MULTIPLIER;
  return anchor - atr * VALIDATION_MAP_CONSTANTS.STRUCTURE_STOP_ATR_BUFFER;
}

function calculateShortStop({ retestZone, nearestResistance, lastRelevantHigh, atr }) {
  const invalidationPrice = asNumber(nearestResistance?.invalidationPrice);
  if (invalidationPrice !== null && invalidationPrice > retestZone.max) return invalidationPrice;
  const resistanceTop = getLevelTop(nearestResistance);
  const high = asNumber(lastRelevantHigh?.price, lastRelevantHigh);
  const candidates = [resistanceTop, high].filter((item) => item !== null && item > retestZone.max);
  const anchor = candidates.length ? Math.min(...candidates) : retestZone.max + atr * VALIDATION_MAP_CONSTANTS.FALLBACK_STOP_ATR_MULTIPLIER;
  return anchor + atr * VALIDATION_MAP_CONSTANTS.STRUCTURE_STOP_ATR_BUFFER;
}

function uniqueSortedTargets(targets, direction, entry) {
  const unique = [...new Set(targets.filter((item) => Number.isFinite(item)).map((item) => Number(item.toFixed(8))))];
  const filtered = direction === 'LONG'
    ? unique.filter((item) => item > entry).sort((a, b) => a - b)
    : unique.filter((item) => item < entry).sort((a, b) => b - a);
  return filtered;
}

function calculateTargets({ direction, entry, stopLoss, atr, swingStructure = {}, volumeProfile = null, oppositeLevel = null }) {
  const risk = Math.abs(entry - stopLoss);
  const structuralLevels = direction === 'LONG'
    ? swingStructure.resistancesAbove || swingStructure.resistanceLevels || []
    : swingStructure.supportsBelow || swingStructure.supportLevels || [];
  const structuralPrices = structuralLevels.map((level) => getLevelPrice(level) ?? asNumber(level)).filter((item) => item !== null);
  const vpLevel = direction === 'LONG'
    ? asNumber(volumeProfile?.valueAreaHigh, volumeProfile?.vah, volumeProfile?.poc)
    : asNumber(volumeProfile?.valueAreaLow, volumeProfile?.val, volumeProfile?.poc);
  const oppositePrice = getLevelPrice(oppositeLevel);
  const mathematicalTargets = direction === 'LONG'
    ? [
      entry + risk * VALIDATION_MAP_CONSTANTS.MIN_RR_TP1,
      entry + risk * VALIDATION_MAP_CONSTANTS.TP2_R_MULTIPLIER,
      entry + risk * VALIDATION_MAP_CONSTANTS.TP3_R_MULTIPLIER,
      entry + atr * 2
    ]
    : [
      entry - risk * VALIDATION_MAP_CONSTANTS.MIN_RR_TP1,
      entry - risk * VALIDATION_MAP_CONSTANTS.TP2_R_MULTIPLIER,
      entry - risk * VALIDATION_MAP_CONSTANTS.TP3_R_MULTIPLIER,
      entry - atr * 2
    ];
  const sorted = uniqueSortedTargets([...structuralPrices, vpLevel, oppositePrice, ...mathematicalTargets], direction, entry);
  const fallback = mathematicalTargets;
  const selected = sorted.length >= 3 ? sorted.slice(0, 3) : uniqueSortedTargets([...sorted, ...fallback], direction, entry).slice(0, 3);
  return {
    tp1: selected[0] ?? null,
    tp2: selected[1] ?? null,
    tp3: selected[2] ?? null,
    source: sorted.length ? 'STRUCTURE_OR_LIQUIDITY' : 'R_MULTIPLE_FALLBACK'
  };
}

function isRiskRewardBelowMinimum(riskReward) {
  return (Number(riskReward) || 0) + VALIDATION_MAP_CONSTANTS.FLOAT_EPSILON < VALIDATION_MAP_CONSTANTS.MIN_RR_TP1;
}

function buildScoreInput({ direction, input, retestZone, stopLoss, targets, riskReward }) {
  const trend = input.trend || {};
  const volumeState = normalizeVolumeData(input);
  const volumeCurrent = volumeState.current;
  const volumeAverage = volumeState.average;
  return {
    direction,
    currentPrice: input.currentPrice,
    atr: input.atr,
    structure: {
      ...buildStructureForScore({
        support: input.support,
        resistance: input.resistance,
        swingStructure: input.swingStructure,
        structure: input.structure,
        trend
      }, direction),
      currentPrice: input.currentPrice,
      atr: input.atr
    },
    trends: { '1d': trend.d1, '4h': trend.h4, '1h': trend.h1 },
    volumeRatio: volumeAverage > 0 && volumeCurrent !== null ? volumeCurrent / volumeAverage : null,
    volatility: input.volatilityState || input.volatility || {},
    entry: direction === 'LONG' ? retestZone.max : retestZone.min,
    stop: stopLoss,
    tp1: targets.tp1,
    riskRewardRatio: riskReward.tp1,
    indicators: {
      rsi: input.rsi,
      macdHistogram: input.macd?.histogram ?? input.macd?.histogramValue,
      price: input.currentPrice,
      ema50: input.emas?.ema50,
      ema200: input.emas?.ema200
    },
    volumeProfile: input.volumeProfile || null
  };
}

function buildLongReasons(input, score) {
  const reasons = [];
  if (input.resistance) reasons.push(WAIT_LANGUAGE_TEMPLATES.awaitingBreakout(getLevelPrice(input.resistance)));
  if (score?.trendAlignment >= 10) reasons.push('Tendencia maior parcialmente alinhada com o cenario de LONG.');
  if (score?.volume >= 10) reasons.push(WAIT_LANGUAGE_TEMPLATES.waitVolumeConfirmation());
  return reasons.length ? reasons : [WAIT_LANGUAGE_TEMPLATES.neutralZone()];
}

function buildShortReasons(input, score) {
  const reasons = [];
  if (input.support) reasons.push(WAIT_LANGUAGE_TEMPLATES.awaitingBreakdown(getLevelPrice(input.support)));
  if (score?.trendAlignment >= 10) reasons.push('Tendencia maior parcialmente alinhada com o cenario de SHORT.');
  if (score?.volume >= 10) reasons.push(WAIT_LANGUAGE_TEMPLATES.waitVolumeConfirmation());
  return reasons.length ? reasons : [WAIT_LANGUAGE_TEMPLATES.neutralZone()];
}

function buildWarnings(input, score) {
  const warnings = [...(score?.warnings || [])];
  if (classifyVolumeState(input) === 'UNKNOWN') warnings.push('Volume indisponivel; confirmacao de volume ainda nao demonstrada.');
  if (classifyVolumeState(input) === 'WEAK') warnings.push('Volume abaixo do ideal; exigir confirmacao no candle fechado.');
  if (score?.quality === SCENARIO_QUALITY.WEAK) warnings.push('Cenario fraco; usar apenas como observacao ate novas confirmacoes.');
  return warnings;
}

export function buildLongScenario(input = {}) {
  const rejectedBecause = [];
  const targetZone = selectTargetZone(input, 'resistance', 'above');
  const nearestSupportZone = selectTargetZone(input, 'support', 'below');
  const effectiveResistance = zoneToLegacyLevel(targetZone) || input.resistance;
  const effectiveSupport = zoneToLegacyLevel(nearestSupportZone) || input.support;
  const resistanceLevel = getLevelPrice(effectiveResistance);
  const resistanceStrength = getLevelStrength(effectiveResistance);
  const resistanceZoneScore = targetZone ? getZoneScore(targetZone) : null;
  const volumeState = normalizeVolumeData(input);
  const volumeCurrent = volumeState.current;
  const volumeAverage = volumeState.average;
  const volumeRatio = volumeAverage > 0 && volumeCurrent !== null ? volumeCurrent / volumeAverage : null;

  if (!effectiveResistance || resistanceLevel === null || resistanceStrength === null || resistanceStrength < VALIDATION_MAP_CONSTANTS.MIN_LEVEL_STRENGTH) {
    rejectedBecause.push('Sem resistencia relevante identificada acima do preco');
  }
  if (targetZone && resistanceZoneScore !== null && resistanceZoneScore < VALIDATION_MAP_CONSTANTS.MIN_ZONE_SCORE) {
    rejectedBecause.push('Sem zona de resistencia relevante identificada');
  }
  if (asNumber(input.rsi) !== null && input.rsi >= VALIDATION_MAP_CONSTANTS.RSI_OVERBOUGHT_EXTREME) {
    rejectedBecause.push(`RSI em sobrecompra extrema (${input.rsi})`);
  }
  if (volumeRatio !== null && volumeRatio < VALIDATION_MAP_CONSTANTS.VOLUME_DEAD_RATIO) {
    rejectedBecause.push('Volume morto, insuficiente para sustentar rompimento');
  }
  if (resistanceLevel !== null && input.atr > 0) {
    const distanceToResistanceATR = (resistanceLevel - input.currentPrice) / input.atr;
    if (distanceToResistanceATR < VALIDATION_MAP_CONSTANTS.MIN_ATR_DISTANCE_TO_TARGET) {
      rejectedBecause.push('Resistencia muito proxima do preco atual para formar TP1 coerente');
    }
  }
  if (isStrongDowntrendWithoutRecovery(input.trend, input.swingStructure, input.structure)) {
    rejectedBecause.push('Ativo em tendencia de baixa forte sem sinal de recuperacao');
  }

  if (rejectedBecause.length > 0) {
    return { enabled: false, direction: 'LONG', scenarioQuality: SCENARIO_QUALITY.INVALID, rejectedBecause };
  }

  const breakoutLevel = resistanceLevel;
  const margin = calculateATRMargin(input.atr);
  const retestZone = targetZone
    ? enforceMinimumZoneWidth({ min: targetZone.bottom, max: targetZone.top, midpoint: targetZone.midpoint }, margin) || { min: breakoutLevel - margin, max: breakoutLevel + margin }
    : { min: breakoutLevel - margin, max: breakoutLevel + margin };
  const stopLoss = calculateLongStop({
    retestZone,
    nearestSupport: targetZone?.invalidationPrice ? zoneToLegacyLevel(targetZone) : effectiveSupport,
    lastRelevantLow: input.swingStructure?.lastLow,
    atr: input.atr
  });
  const targets = calculateTargets({
    direction: 'LONG',
    entry: retestZone.max,
    stopLoss,
    atr: input.atr,
    swingStructure: input.swingStructure,
    volumeProfile: input.volumeProfile,
    oppositeLevel: effectiveResistance
  });
  const rrTp1 = calculateRiskRewardRatio({ direction: 'LONG', entry: retestZone.max, stop: stopLoss, tp1: targets.tp1 });
  const riskReward = { tp1: rrTp1 ?? 0 };
  if (isRiskRewardBelowMinimum(riskReward.tp1)) {
    return {
      enabled: false,
      direction: 'LONG',
      scenarioQuality: SCENARIO_QUALITY.INVALID,
      rejectedBecause: [`R:R insuficiente para TP1 (${riskReward.tp1.toFixed(2)}R)`]
    };
  }

  const score = calculateScenarioScore(buildScoreInput({ direction: 'LONG', input, retestZone, stopLoss, targets, riskReward }));
  const scenarioQuality = classifyScenario(score.total, score.riskReward);
  return {
    enabled: scenarioQuality !== SCENARIO_QUALITY.INVALID,
    direction: 'LONG',
    scenarioQuality,
    breakoutLevel,
    resistanceLevel: breakoutLevel,
    resistanceZone: targetZone ? { top: targetZone.top, bottom: targetZone.bottom, midpoint: targetZone.midpoint, score: targetZone.score ?? resistanceZoneScore } : null,
    retestZone,
    suggestedEntryZone: retestZone,
    stopLoss,
    targets,
    riskReward,
    confidence: score.total,
    score,
    reasons: buildLongReasons(input, score),
    warnings: buildWarnings(input, score),
    confirmationRules: [
      `Candle fechado acima de ${formatPrice(breakoutLevel)}`,
      WAIT_LANGUAGE_TEMPLATES.waitRetest(retestZone.min, retestZone.max),
      'Rejeicao positiva no reteste com pavio inferior ou candle de forca compradora',
      'Volume comprador acima da media no rompimento e no reteste',
      'Manutencao da estrutura de alta com HH/HL preservados'
    ],
    invalidationCondition: WAIT_LANGUAGE_TEMPLATES.invalidatedBelow(retestZone.min)
  };
}

export function buildShortScenario(input = {}) {
  const rejectedBecause = [];
  const targetZone = selectTargetZone(input, 'support', 'below');
  const nearestResistanceZone = selectTargetZone(input, 'resistance', 'above');
  const effectiveSupport = zoneToLegacyLevel(targetZone) || input.support;
  const effectiveResistance = zoneToLegacyLevel(nearestResistanceZone) || input.resistance;
  const supportLevel = getLevelPrice(effectiveSupport);
  const supportStrength = getLevelStrength(effectiveSupport);
  const supportZoneScore = targetZone ? getZoneScore(targetZone) : null;
  const volumeState = normalizeVolumeData(input);
  const volumeCurrent = volumeState.current;
  const volumeAverage = volumeState.average;
  const volumeRatio = volumeAverage > 0 && volumeCurrent !== null ? volumeCurrent / volumeAverage : null;

  if (!effectiveSupport || supportLevel === null || supportStrength === null || supportStrength < VALIDATION_MAP_CONSTANTS.MIN_LEVEL_STRENGTH) {
    rejectedBecause.push('Sem suporte relevante identificado abaixo do preco');
  }
  if (targetZone && supportZoneScore !== null && supportZoneScore < VALIDATION_MAP_CONSTANTS.MIN_ZONE_SCORE) {
    rejectedBecause.push('Sem zona de suporte relevante identificada');
  }
  if (asNumber(input.rsi) !== null && input.rsi <= VALIDATION_MAP_CONSTANTS.RSI_OVERSOLD_EXTREME) {
    rejectedBecause.push(`RSI em sobrevenda extrema (${input.rsi})`);
  }
  if (volumeRatio !== null && volumeRatio < VALIDATION_MAP_CONSTANTS.VOLUME_DEAD_RATIO) {
    rejectedBecause.push('Volume morto, insuficiente para sustentar perda de suporte');
  }
  if (supportLevel !== null && input.atr > 0) {
    const distanceToSupportATR = (input.currentPrice - supportLevel) / input.atr;
    if (distanceToSupportATR < VALIDATION_MAP_CONSTANTS.MIN_ATR_DISTANCE_TO_TARGET) {
      rejectedBecause.push('Suporte muito proximo do preco atual para formar TP1 coerente');
    }
  }
  if (isStrongUptrendWithoutWeakness(input.trend, input.swingStructure, input.structure)) {
    rejectedBecause.push('Ativo em tendencia de alta forte sem sinal de fraqueza');
  }

  if (rejectedBecause.length > 0) {
    return { enabled: false, direction: 'SHORT', scenarioQuality: SCENARIO_QUALITY.INVALID, rejectedBecause };
  }

  const breakdownLevel = supportLevel;
  const margin = calculateATRMargin(input.atr);
  const retestZone = targetZone
    ? enforceMinimumZoneWidth({ min: targetZone.bottom, max: targetZone.top, midpoint: targetZone.midpoint }, margin) || { min: breakdownLevel - margin, max: breakdownLevel + margin }
    : { min: breakdownLevel - margin, max: breakdownLevel + margin };
  const stopLoss = calculateShortStop({
    retestZone,
    nearestResistance: targetZone?.invalidationPrice ? zoneToLegacyLevel(targetZone) : effectiveResistance,
    lastRelevantHigh: input.swingStructure?.lastHigh,
    atr: input.atr
  });
  const targets = calculateTargets({
    direction: 'SHORT',
    entry: retestZone.min,
    stopLoss,
    atr: input.atr,
    swingStructure: input.swingStructure,
    volumeProfile: input.volumeProfile,
    oppositeLevel: effectiveSupport
  });
  const rrTp1 = calculateRiskRewardRatio({ direction: 'SHORT', entry: retestZone.min, stop: stopLoss, tp1: targets.tp1 });
  const riskReward = { tp1: rrTp1 ?? 0 };
  if (isRiskRewardBelowMinimum(riskReward.tp1)) {
    return {
      enabled: false,
      direction: 'SHORT',
      scenarioQuality: SCENARIO_QUALITY.INVALID,
      rejectedBecause: [`R:R insuficiente para TP1 (${riskReward.tp1.toFixed(2)}R)`]
    };
  }

  const score = calculateScenarioScore(buildScoreInput({ direction: 'SHORT', input, retestZone, stopLoss, targets, riskReward }));
  const scenarioQuality = classifyScenario(score.total, score.riskReward);
  return {
    enabled: scenarioQuality !== SCENARIO_QUALITY.INVALID,
    direction: 'SHORT',
    scenarioQuality,
    breakdownLevel,
    supportLevel: breakdownLevel,
    supportZone: targetZone ? { top: targetZone.top, bottom: targetZone.bottom, midpoint: targetZone.midpoint, score: targetZone.score ?? supportZoneScore } : null,
    retestZone,
    suggestedEntryZone: retestZone,
    stopLoss,
    targets,
    riskReward,
    confidence: score.total,
    score,
    reasons: buildShortReasons(input, score),
    warnings: buildWarnings(input, score),
    confirmationRules: [
      `Candle fechado abaixo de ${formatPrice(breakdownLevel)}`,
      WAIT_LANGUAGE_TEMPLATES.waitRetest(retestZone.min, retestZone.max),
      'Rejeicao negativa no reteste com pavio superior ou candle de forca vendedora',
      'Volume vendedor acima da media na perda e no reteste',
      'Manutencao da estrutura de baixa com LH/LL preservados'
    ],
    invalidationCondition: WAIT_LANGUAGE_TEMPLATES.invalidatedAbove(retestZone.max)
  };
}

function formatScenarioOutput(candidate, direction) {
  if (!candidate) return null;
  return {
    direction,
    enabled: Boolean(candidate.enabled && candidate.scenarioQuality !== SCENARIO_QUALITY.INVALID),
    scenarioQuality: candidate.scenarioQuality,
    confidence: candidate.confidence ?? 0,
    rejectedBecause: candidate.rejectedBecause || [],
    breakoutLevel: candidate.breakoutLevel,
    breakdownLevel: candidate.breakdownLevel,
    resistanceLevel: candidate.resistanceLevel ?? null,
    supportLevel: candidate.supportLevel ?? null,
    resistanceZone: candidate.resistanceZone || null,
    supportZone: candidate.supportZone || null,
    retestZone: candidate.retestZone || null,
    suggestedEntryZone: candidate.suggestedEntryZone || null,
    stopLoss: candidate.stopLoss ?? null,
    targets: candidate.targets || null,
    riskReward: candidate.riskReward || null,
    score: candidate.score || null,
    reasons: candidate.reasons || [],
    warnings: candidate.warnings || [],
    confirmationRules: candidate.confirmationRules || [],
    invalidationCondition: candidate.invalidationCondition || null
  };
}

function listIndicatorsUsed(marketData = {}) {
  const indicators = ['support', 'resistance', 'zoneMap', 'atr', 'rsi', 'macd', 'emas', 'volumeState', 'volumeData', 'trend', 'multiTimeframeComposite', 'swingStructure', 'structure']
    .filter((key) => marketData[key] !== undefined && marketData[key] !== null);
  if (marketData.volumeProfile) indicators.push('volumeProfile');
  if (marketData.bollinger) indicators.push('bollinger');
  return indicators;
}

function buildContextNotes(marketData = {}) {
  const notes = [];
  if (classifyVolumeState(marketData) === 'UNKNOWN') notes.push('Volume atual ou media indisponivel; nao representa volume confirmado.');
  if (Array.isArray(marketData.zoneMap?.zones) && marketData.zoneMap.zones.length > 0) {
    notes.push(`${marketData.zoneMap.zones.length} zonas oficiais consideradas no mapa de validacao.`);
  }
  if (marketData.support) notes.push(`Suporte considerado em ${formatPrice(getLevelPrice(marketData.support))}.`);
  if (marketData.resistance) notes.push(`Resistencia considerada em ${formatPrice(getLevelPrice(marketData.resistance))}.`);
  if (!marketData.volumeProfile) notes.push('Volume Profile ausente; liquidez opcional nao foi usada como obrigatoria.');
  return notes;
}

function buildMainWaitReason(longCandidate, shortCandidate) {
  const longEnabled = Boolean(longCandidate?.enabled);
  const shortEnabled = Boolean(shortCandidate?.enabled);
  if (longEnabled && shortEnabled) return WAIT_LANGUAGE_TEMPLATES.decisionZone();
  if (longEnabled && longCandidate.breakoutLevel !== undefined) return WAIT_LANGUAGE_TEMPLATES.awaitingBreakout(longCandidate.breakoutLevel);
  if (shortEnabled && shortCandidate.breakdownLevel !== undefined) return WAIT_LANGUAGE_TEMPLATES.awaitingBreakdown(shortCandidate.breakdownLevel);
  return WAIT_LANGUAGE_TEMPLATES.neutralZone();
}

function buildMissingConfirmations(longCandidate, shortCandidate) {
  const rules = [];
  if (longCandidate?.enabled) rules.push(...longCandidate.confirmationRules);
  if (shortCandidate?.enabled) rules.push(...shortCandidate.confirmationRules);
  if (!rules.length) rules.push(WAIT_LANGUAGE_TEMPLATES.waitClosedCandle());
  return [...new Set(rules)];
}

function assertLanguageSafety(result) {
  const serialized = JSON.stringify(result).toLowerCase();
  const found = DECISION_LANGUAGE_BLOCKLIST.find((term) => serialized.includes(term));
  if (found) {
    throw new Error(`generateValidationMap gerou linguagem proibida: ${found}`);
  }
}

export function generateValidationMap(params = {}) {
  const signalStage = String(params.signalStage || '').toUpperCase();
  if (signalStage === 'EXECUTABLE' || signalStage === 'ENTRY') {
    throw new Error(
      `generateValidationMap nao deve ser chamado quando signalStage ja e ${signalStage}.`
    );
  }

  const candles = Array.isArray(params.candles) ? params.candles : [];
  const inputMarketData = params.marketData || {};
  const officialTrend = getOfficialMultiTFTrend(
    inputMarketData.multiTimeframeComposite || inputMarketData.mtfComposite,
    inputMarketData.trend || {}
  );
  const marketData = { ...inputMarketData, trend: officialTrend };
  const atr = asNumber(marketData.atr);
  const currentPrice = asNumber(params.currentPrice);

  const antiRepaintVerdict = normalizeAntiRepaintVerdict(marketData, params);
  if (antiRepaintVerdict !== 'CLEAN') {
    return noTrade({
      params,
      message: 'Dados de candle nao confirmados (anti-repaint).',
      reason: `antiRepaintVerdict: ${antiRepaintVerdict}`,
      extra: { antiRepaintVerdict }
    });
  }

  if (currentPrice === null || currentPrice <= 0 || atr === null || atr <= 0) {
    return noTrade({ params, message: WAIT_LANGUAGE_TEMPLATES.insufficientData(),
      reason: 'preco ou ATR ausente, invalido ou nao positivo' });
  }

  const insufficientData =
    candles.length < VALIDATION_MAP_CONSTANTS.MIN_CANDLES_REQUIRED ||
    (!(Array.isArray(marketData.zoneMap?.zones) && marketData.zoneMap.zones.length > 0) && !marketData.support && !marketData.resistance) ||
    atr === null ||
    atr === 0 ||
    isVolatilityAnomalous(atr, candles, marketData) ||
    hasConflictingIndicators(marketData);

  if (insufficientData) {
    return noTrade({
      params,
      message: WAIT_LANGUAGE_TEMPLATES.insufficientData(),
      reason: determineNoTradeReason(marketData, candles),
      extra: { candlesUsed: candles.length }
    });
  }

  const structureQuality = calculateStructureQuality(marketData, currentPrice);
  const hasReliableStructure = scoreHasReliableMarketStructure({
    structureQuality,
    structure: Math.round(structureQuality * 20)
  });

  if (!hasReliableStructure) {
    return noTrade({
      params,
      message: WAIT_LANGUAGE_TEMPLATES.noReliableStructure(),
      reason: `structureQuality abaixo do minimo (${structureQuality.toFixed(2)} < ${VALIDATION_MAP_CONSTANTS.STRUCTURE_QUALITY_THRESHOLD})`,
      extra: { structureQuality }
    });
  }

  const baseScenarioInput = {
    currentPrice,
    support: marketData.support,
    resistance: marketData.resistance,
    zoneMap: marketData.zoneMap,
    atr,
    rsi: marketData.rsi,
    macd: marketData.macd,
    emas: marketData.emas,
    volumeState: marketData.volumeState,
    volumeData: normalizeVolumeData(marketData),
    trend: officialTrend,
    swingStructure: marketData.swingStructure,
    structure: marketData.structure,
    volumeProfile: marketData.volumeProfile,
    bollinger: marketData.bollinger,
    volatilityState: {
      atrPct: currentPrice ? (atr / currentPrice) * 100 : null,
      p10: marketData.volatilityState?.p10 ?? marketData.atrPctP10 ?? 0.1,
      p25: marketData.volatilityState?.p25 ?? marketData.atrPctP25 ?? 0.5,
      p75: marketData.volatilityState?.p75 ?? marketData.atrPctP75 ?? 3,
      p90: marketData.volatilityState?.p90 ?? marketData.atrPctP90 ?? 6
    }
  };

  const longCandidate = buildLongScenario(baseScenarioInput);
  const shortCandidate = buildShortScenario(baseScenarioInput);
  if (longCandidate.scenarioQuality === SCENARIO_QUALITY.INVALID) longCandidate.enabled = false;
  if (shortCandidate.scenarioQuality === SCENARIO_QUALITY.INVALID) shortCandidate.enabled = false;

  const scoreGate = scoreHasActionableConditionalScenario(longCandidate.score, shortCandidate.score);
  const enabledGate = Boolean(
    (longCandidate.enabled && longCandidate.scenarioQuality !== SCENARIO_QUALITY.INVALID) ||
    (shortCandidate.enabled && shortCandidate.scenarioQuality !== SCENARIO_QUALITY.INVALID)
  );

  if (!scoreGate && !enabledGate) {
    return noTrade({
      params,
      message: WAIT_LANGUAGE_TEMPLATES.noActionableScenario(),
      reason: 'nenhum cenario condicional acionavel',
      extra: {
        structureQuality,
        longRejectedBecause: longCandidate.rejectedBecause || [],
        shortRejectedBecause: shortCandidate.rejectedBecause || []
      }
    });
  }

  const result = {
    analysisStatus: VALIDATION_MAP_STATUS.SETUP_FORMING,
    validationMap: {
      status: VALIDATION_MAP_STATUS.SETUP_FORMING,
      symbol: params.symbol,
      timeframe: params.timeframe,
      currentPrice,
      currentDecision: {
        action: 'WAIT',
        title: 'Setup em formacao',
        message: WAIT_LANGUAGE_TEMPLATES.setupForming(),
        mainReason: buildMainWaitReason(longCandidate, shortCandidate, marketData),
        missingConfirmations: buildMissingConfirmations(longCandidate, shortCandidate)
      },
      marketContext: {
        trend1D: officialTrend.d1,
        trend4H: officialTrend.h4,
        trend1H: officialTrend.h1,
        volatility: classifyVolatility(atr, candles, marketData),
        volumeState: classifyVolumeState(marketData),
        structureQuality,
        notes: buildContextNotes(marketData)
      },
      longScenario: formatScenarioOutput(longCandidate, 'LONG'),
      shortScenario: formatScenarioOutput(shortCandidate, 'SHORT'),
      chartAnnotations: null,
      audit: buildAuditLog({
        finalStatus: VALIDATION_MAP_STATUS.SETUP_FORMING,
        candlesUsed: candles.length,
        indicatorsUsed: listIndicatorsUsed(marketData),
        longRejectedBecause: longCandidate.rejectedBecause || [],
        shortRejectedBecause: shortCandidate.rejectedBecause || [],
        calculationNotes: [
          'ATR via marketData.atr upstream; origem esperada: indicators.calcATR(execKlines, 14, true)',
          `volumeData: ${normalizeVolumeData(marketData).source}`,
          `zones: ${Array.isArray(marketData.zoneMap?.zones) && marketData.zoneMap.zones.length ? 'zoneEngine.buildZoneMap' : 'legacy support/resistance fallback'}`,
          `structure: ${marketData.structure ? 'marketData.structure/analyzeMarketStructure' : 'swingStructure fallback'}`,
          `multiTimeframe: ${officialTrend.source}`,
          `structureQuality: ${structureQuality.toFixed(2)}`,
          `longScore: ${longCandidate.score?.total ?? 'N/A'}`,
          `shortScore: ${shortCandidate.score?.total ?? 'N/A'}`
        ],
        longScoreBreakdown: longCandidate.score?.breakdown || null,
        shortScoreBreakdown: shortCandidate.score?.breakdown || null
      })
    }
  };

  assertLanguageSafety(result);
  return result;
}
