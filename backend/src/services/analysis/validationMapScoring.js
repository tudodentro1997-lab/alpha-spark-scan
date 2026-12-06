const SCENARIO_DIRECTIONS = Object.freeze({
  LONG: 'LONG',
  SHORT: 'SHORT'
});

export const SCENARIO_QUALITY = Object.freeze({
  STRONG: 'STRONG',
  MEDIUM: 'MEDIUM',
  WEAK: 'WEAK',
  INVALID: 'INVALID'
});

export const SCENARIO_SCORE_WEIGHTS = Object.freeze({
  structure: 20,
  trendAlignment: 15,
  volume: 15,
  volatility: 15,
  riskReward: 20,
  indicatorAgreement: 10,
  liquidityRoom: 5
});

export const SCENARIO_SCORE_THRESHOLDS = Object.freeze({
  STRONG_TOTAL: 80,
  MEDIUM_TOTAL: 60,
  WEAK_TOTAL: 40,
  MIN_STRUCTURE_QUALITY: 0.5,
  MIN_ACTIONABLE_TOTAL: 40,
  MIN_RR_INVALID: 0.7,
  MIN_RR_FULL: 1.0,
  VOLUME_STRONG_RATIO: 1.5,
  VOLUME_HEALTHY_RATIO: 1.2,
  VOLUME_ALIVE_RATIO: 0.9,
  RSI_LONG_OVERHEATED: 70,
  RSI_SHORT_OVERSOLD: 30,
  MIN_ZONE_TOUCHES_FOR_FULL_CLARITY: 4,
  MIN_ATR_DISTANCE_GOOD: 0.5,
  MAX_ATR_DISTANCE_GOOD: 2.5,
  MIN_ATR_DISTANCE_ACCEPTABLE: 0.25,
  MAX_ATR_DISTANCE_ACCEPTABLE: 4,
  LIQUIDITY_ROOM_FULL_RATIO: 1,
  LIQUIDITY_ROOM_PARTIAL_RATIO: 0.75,
  LIQUIDITY_ROOM_THIN_RATIO: 0.4
});

export const STRUCTURE_QUALITY_WEIGHTS = Object.freeze({
  levelClarity: 0.4,
  atrDistance: 0.3,
  swingConsistency: 0.3
});

export const QUALITY_STEP_SCORES = Object.freeze({
  perfect: 1,
  acceptable: 0.65,
  weak: 0.25,
  none: 0
});

export const COMPONENT_SCORE_STEPS = Object.freeze({
  trendByMatches: [0, 5, 10, 15],
  volume: {
    strong: 15,
    healthy: 10,
    alive: 5,
    dead: 0
  },
  volatility: {
    normal: 15,
    extreme: 5,
    offCenter: 10
  },
  riskReward: {
    full: 20,
    partial: 10,
    invalid: 0
  },
  indicatorByHits: [0, 3, 6, 10],
  liquidity: {
    full: 5,
    partial: 3,
    thin: 2,
    blocked: 0
  }
});

const BREAKDOWN_LABELS = Object.freeze({
  structure: 'Estrutura',
  trendAlignment: 'Alinhamento multi-timeframe',
  volume: 'Volume',
  volatility: 'Volatilidade',
  riskReward: 'Risco/retorno',
  indicatorAgreement: 'Concordancia de indicadores',
  liquidityRoom: 'Espaco ate liquidez'
});

function clamp(value, min = 0, max = 1) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function asNumber(...values) {
  for (const value of values) {
    if (typeof value !== 'number' && typeof value !== 'string') continue;
    if (typeof value === 'string' && !value.trim()) continue;
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric;
  }
  return null;
}

function normalizeDirection(direction) {
  const text = String(direction || '').toUpperCase();
  if (['LONG', 'BUY', 'BULLISH', 'ALTA', 'UP'].includes(text)) return SCENARIO_DIRECTIONS.LONG;
  if (['SHORT', 'SELL', 'BEARISH', 'BAIXA', 'DOWN'].includes(text)) return SCENARIO_DIRECTIONS.SHORT;
  return null;
}

function trendMatchesDirection(trend, direction) {
  const normalized = normalizeDirection(trend);
  return normalized === direction;
}

function scoreToComponent(quality, weight) {
  return Math.round(clamp(quality) * weight);
}

function buildBreakdown(score, maxScore, reason) {
  return { score, maxScore, reason };
}

function extractZone(input = {}) {
  return input.zone || input.supportZone || input.resistanceZone || input.primaryZone || input.level || null;
}

function getZoneTouches(zone = {}, input = {}) {
  const safeZone = zone || {};
  return asNumber(
    input.touches,
    input.validTouches,
    safeZone.touches,
    safeZone.validTouches,
    safeZone.reactions
  );
}

function calculateTouchClarity(zone = {}, input = {}) {
  const explicit = asNumber(input.levelClarity, input.clarity, zone.clarity, zone.strengthNormalized);
  if (explicit !== null) return clamp(explicit);

  const score = asNumber(zone.score, input.zoneScore);
  if (score !== null) return clamp(score / 100);

  const touches = getZoneTouches(zone, input);
  if (touches === null) return 0;
  return clamp(touches / SCENARIO_SCORE_THRESHOLDS.MIN_ZONE_TOUCHES_FOR_FULL_CLARITY);
}

function calculateAtrDistanceQuality({ zone = {}, structure = {}, scenario = {} }) {
  const explicit = asNumber(structure.atrDistanceQuality, scenario.atrDistanceQuality);
  if (explicit !== null) return clamp(explicit);

  const distanceAtr = asNumber(
    structure.distanceAtr,
    structure.distanceInAtr,
    scenario.distanceAtr,
    zone.distanceAtr,
    zone.distanceInAtr
  );

  if (distanceAtr !== null) {
    const absDistance = Math.abs(distanceAtr);
    if (
      absDistance >= SCENARIO_SCORE_THRESHOLDS.MIN_ATR_DISTANCE_GOOD &&
      absDistance <= SCENARIO_SCORE_THRESHOLDS.MAX_ATR_DISTANCE_GOOD
    ) return QUALITY_STEP_SCORES.perfect;
    if (
      absDistance >= SCENARIO_SCORE_THRESHOLDS.MIN_ATR_DISTANCE_ACCEPTABLE &&
      absDistance <= SCENARIO_SCORE_THRESHOLDS.MAX_ATR_DISTANCE_ACCEPTABLE
    ) return QUALITY_STEP_SCORES.acceptable;
    return QUALITY_STEP_SCORES.weak;
  }

  const currentPrice = asNumber(scenario.currentPrice, structure.currentPrice);
  const atr = asNumber(scenario.atr, structure.atr);
  const levelPrice = asNumber(zone.midpoint, zone.price, zone.level, structure.levelPrice);
  if (currentPrice === null || atr === null || atr <= 0 || levelPrice === null) return 0;

  const inferredDistanceAtr = Math.abs(currentPrice - levelPrice) / atr;
  return calculateAtrDistanceQuality({
    zone: { distanceAtr: inferredDistanceAtr },
    structure,
    scenario
  });
}

function calculateSwingConsistency(structure = {}, direction) {
  const explicit = asNumber(structure.swingConsistency, structure.structureConsistency);
  if (explicit !== null) return clamp(explicit);

  const trend = structure.trend || structure.structureTrend || structure.marketStructure?.trend;
  if (trendMatchesDirection(trend, direction)) return 1;

  if (direction === SCENARIO_DIRECTIONS.LONG) {
    if (structure.hasHHHL || (structure.lastHighType === 'HH' && structure.lastLowType === 'HL')) return 1;
    if (structure.hasHigherHigh || structure.hasHigherLow) return 0.6;
  }

  if (direction === SCENARIO_DIRECTIONS.SHORT) {
    if (structure.hasLHLL || (structure.lastHighType === 'LH' && structure.lastLowType === 'LL')) return 1;
    if (structure.hasLowerHigh || structure.hasLowerLow) return 0.6;
  }

  const swings = structure.swings?.combined || structure.swings || [];
  if (Array.isArray(swings) && swings.length >= 4) {
    const recentHighs = swings.filter((s) => s.type === 'high').slice(-2);
    const recentLows = swings.filter((s) => s.type === 'low').slice(-2);
    if (recentHighs.length >= 2 && recentLows.length >= 2) {
      const highsUp = recentHighs[1].price > recentHighs[0].price;
      const lowsUp = recentLows[1].price > recentLows[0].price;
      const highsDown = recentHighs[1].price < recentHighs[0].price;
      const lowsDown = recentLows[1].price < recentLows[0].price;
      if (direction === SCENARIO_DIRECTIONS.LONG && highsUp && lowsUp) return 1;
      if (direction === SCENARIO_DIRECTIONS.SHORT && highsDown && lowsDown) return 1;
      if ((direction === SCENARIO_DIRECTIONS.LONG && (highsUp || lowsUp)) ||
        (direction === SCENARIO_DIRECTIONS.SHORT && (highsDown || lowsDown))) return 0.6;
    }
  }

  return 0;
}

function calculateStructureComponent(scenario, direction) {
  const structure = scenario.structure || {};
  const explicitQuality = asNumber(scenario.structureQuality, structure.quality, structure.structureQuality);
  const zone = extractZone(structure);

  const structureQuality = explicitQuality !== null
    ? clamp(explicitQuality)
    : (
      calculateTouchClarity(zone, structure) * STRUCTURE_QUALITY_WEIGHTS.levelClarity +
      calculateAtrDistanceQuality({ zone, structure, scenario }) * STRUCTURE_QUALITY_WEIGHTS.atrDistance +
      calculateSwingConsistency(structure, direction) * STRUCTURE_QUALITY_WEIGHTS.swingConsistency
    );

  const score = scoreToComponent(structureQuality, SCENARIO_SCORE_WEIGHTS.structure);
  const touches = getZoneTouches(zone, structure);
  const reason = explicitQuality !== null
    ? `Qualidade estrutural reaproveitada do motor: ${structureQuality.toFixed(2)}.`
    : `Qualidade estrutural ${structureQuality.toFixed(2)} calculada por clareza do nivel (${touches ?? 'sem toques'} toques), distancia em ATR e consistencia de swings.`;

  return {
    score,
    quality: structureQuality,
    breakdown: buildBreakdown(score, SCENARIO_SCORE_WEIGHTS.structure, reason)
  };
}

function calculateTrendAlignmentComponent(scenario, direction) {
  const trends = scenario.trends || scenario.multiTimeframe || {};
  const trend1D = trends['1d'] || trends['1D'] || trends.daily || scenario.trend1D;
  const trend4H = trends['4h'] || trends['4H'] || scenario.trend4H;
  const trend1H = trends['1h'] || trends['1H'] || scenario.trend1H;
  const checked = [trend1D, trend4H, trend1H].filter(Boolean);

  if (checked.length === 0) {
    return {
      score: 0,
      matches: 0,
      breakdown: buildBreakdown(0, SCENARIO_SCORE_WEIGHTS.trendAlignment, 'Sem tendencias 1D/4H/1H para comparar.')
    };
  }

  const matches = [trend1D, trend4H, trend1H].filter((trend) => trendMatchesDirection(trend, direction)).length;
  const score = COMPONENT_SCORE_STEPS.trendByMatches[matches] ?? COMPONENT_SCORE_STEPS.trendByMatches[0];
  return {
    score,
    matches,
    breakdown: buildBreakdown(score, SCENARIO_SCORE_WEIGHTS.trendAlignment, `${matches} de 3 timeframes principais concordam com ${direction}.`)
  };
}

function calculateVolumeComponent(scenario) {
  const volume = scenario.volume || {};
  const ratio = asNumber(
    scenario.volumeRatio,
    volume.ratio,
    volume.volumeRatio,
    volume.current && volume.average ? volume.current / volume.average : null,
    scenario.volumeAtual && scenario.volumeMedio ? scenario.volumeAtual / scenario.volumeMedio : null
  );

  if (ratio === null) {
    return {
      score: 0,
      warning: 'VOLUME_DATA_MISSING',
      breakdown: buildBreakdown(0, SCENARIO_SCORE_WEIGHTS.volume, 'Volume atual/medio ausente; componente penalizado.')
    };
  }

  let score = COMPONENT_SCORE_STEPS.volume.dead;
  if (ratio >= SCENARIO_SCORE_THRESHOLDS.VOLUME_STRONG_RATIO) score = COMPONENT_SCORE_STEPS.volume.strong;
  else if (ratio >= SCENARIO_SCORE_THRESHOLDS.VOLUME_HEALTHY_RATIO) score = COMPONENT_SCORE_STEPS.volume.healthy;
  else if (ratio >= SCENARIO_SCORE_THRESHOLDS.VOLUME_ALIVE_RATIO) score = COMPONENT_SCORE_STEPS.volume.alive;

  const warning = ratio < SCENARIO_SCORE_THRESHOLDS.VOLUME_ALIVE_RATIO ? 'DEAD_VOLUME' : null;
  return {
    score,
    warning,
    breakdown: buildBreakdown(score, SCENARIO_SCORE_WEIGHTS.volume, `Volume ratio ${ratio.toFixed(2)}x contra a media.`)
  };
}

function calculateVolatilityComponent(scenario) {
  const volatility = scenario.volatility || {};
  const currentPrice = asNumber(scenario.currentPrice, volatility.currentPrice);
  const atr = asNumber(scenario.atr, volatility.atr);
  const atrPct = asNumber(scenario.atrPct, volatility.atrPct, currentPrice && atr ? (atr / currentPrice) * 100 : null);
  const p10 = asNumber(volatility.p10, scenario.atrPctP10);
  const p25 = asNumber(volatility.p25, scenario.atrPctP25);
  const p75 = asNumber(volatility.p75, scenario.atrPctP75);
  const p90 = asNumber(volatility.p90, scenario.atrPctP90);

  if ([atrPct, p10, p25, p75, p90].some((value) => value === null)) {
    return {
      score: 0,
      warning: 'VOLATILITY_PERCENTILES_MISSING',
      breakdown: buildBreakdown(0, SCENARIO_SCORE_WEIGHTS.volatility, 'ATR% ou percentis historicos ausentes; nao foi possivel validar faixa normal.')
    };
  }

  let score = COMPONENT_SCORE_STEPS.volatility.offCenter;
  let reason = `ATR% ${atrPct.toFixed(2)} fora da faixa central, mas sem extremo.`;
  if (atrPct >= p25 && atrPct <= p75) {
    score = COMPONENT_SCORE_STEPS.volatility.normal;
    reason = `ATR% ${atrPct.toFixed(2)} dentro da faixa normal p25-p75.`;
  } else if (atrPct >= p90) {
    score = COMPONENT_SCORE_STEPS.volatility.extreme;
    reason = `ATR% ${atrPct.toFixed(2)} acima do p90; volatilidade anormal.`;
  } else if (atrPct <= p10) {
    score = COMPONENT_SCORE_STEPS.volatility.extreme;
    reason = `ATR% ${atrPct.toFixed(2)} abaixo do p10; mercado comprimido/morto.`;
  }

  return {
    score,
    breakdown: buildBreakdown(score, SCENARIO_SCORE_WEIGHTS.volatility, reason)
  };
}

export function calculateRiskRewardRatio({ direction, entry, stop, tp1, riskRewardRatio }) {
  const explicit = asNumber(riskRewardRatio);
  if (explicit !== null) return explicit;

  const normalizedDirection = normalizeDirection(direction);
  const entryPrice = asNumber(entry);
  const stopPrice = asNumber(stop);
  const targetPrice = asNumber(tp1);
  if (!normalizedDirection || entryPrice === null || stopPrice === null || targetPrice === null) return null;

  const risk = normalizedDirection === SCENARIO_DIRECTIONS.LONG
    ? entryPrice - stopPrice
    : stopPrice - entryPrice;
  const reward = normalizedDirection === SCENARIO_DIRECTIONS.LONG
    ? targetPrice - entryPrice
    : entryPrice - targetPrice;

  if (risk <= 0 || reward <= 0) return null;
  return reward / risk;
}

function calculateRiskRewardComponent(scenario, direction) {
  const plan = scenario.plan || scenario.riskPlan || {};
  const rr = calculateRiskRewardRatio({
    direction,
    entry: scenario.entry ?? plan.entry ?? plan.entryPrice ?? plan.plannedEntry,
    stop: scenario.stop ?? scenario.stopLoss ?? plan.stop ?? plan.stopLoss,
    tp1: scenario.tp1 ?? scenario.takeProfit1 ?? plan.tp1 ?? plan.takeProfit1,
    riskRewardRatio: scenario.riskRewardRatio ?? plan.riskRewardRatio ?? plan.rr
  });

  if (rr === null) {
    return {
      score: 0,
      rr: null,
      breakdown: buildBreakdown(0, SCENARIO_SCORE_WEIGHTS.riskReward, 'Plano sem entrada, stop ou TP1 validos para calcular R:R.')
    };
  }

  let score = COMPONENT_SCORE_STEPS.riskReward.invalid;
  if (rr >= SCENARIO_SCORE_THRESHOLDS.MIN_RR_FULL) score = COMPONENT_SCORE_STEPS.riskReward.full;
  else if (rr >= SCENARIO_SCORE_THRESHOLDS.MIN_RR_INVALID) score = COMPONENT_SCORE_STEPS.riskReward.partial;

  return {
    score,
    rr,
    breakdown: buildBreakdown(score, SCENARIO_SCORE_WEIGHTS.riskReward, `R:R TP1 calculado em ${rr.toFixed(2)}R.`)
  };
}

function calculateIndicatorAgreementComponent(scenario, direction) {
  const indicators = scenario.indicators || {};
  const rsi = asNumber(scenario.rsi, indicators.rsi);
  const macdHistogram = asNumber(
    scenario.macdHistogram,
    indicators.macdHistogram,
    indicators.macd?.histogram,
    indicators.macd?.histogramValue
  );
  const macdLine = asNumber(indicators.macdLine, indicators.macd?.macd);
  const macdSignal = asNumber(indicators.macdSignal, indicators.macd?.signal);
  const price = asNumber(scenario.currentPrice, indicators.price, indicators.close);
  const ema50 = asNumber(indicators.ema50, scenario.ema50);
  const ema200 = asNumber(indicators.ema200, scenario.ema200);

  const agreements = [];
  const rsiOk = direction === SCENARIO_DIRECTIONS.LONG
    ? rsi !== null && rsi < SCENARIO_SCORE_THRESHOLDS.RSI_LONG_OVERHEATED
    : rsi !== null && rsi > SCENARIO_SCORE_THRESHOLDS.RSI_SHORT_OVERSOLD;
  agreements.push({ name: 'RSI', ok: rsiOk });

  const macdOk = macdHistogram !== null
    ? (direction === SCENARIO_DIRECTIONS.LONG ? macdHistogram >= 0 : macdHistogram <= 0)
    : (macdLine !== null && macdSignal !== null
      ? (direction === SCENARIO_DIRECTIONS.LONG ? macdLine >= macdSignal : macdLine <= macdSignal)
      : false);
  agreements.push({ name: 'MACD', ok: macdOk });

  const emaOk = direction === SCENARIO_DIRECTIONS.LONG
    ? price !== null && ema50 !== null && ema200 !== null && price >= ema50 && ema50 >= ema200
    : price !== null && ema50 !== null && ema200 !== null && price <= ema50 && ema50 <= ema200;
  agreements.push({ name: 'EMAs', ok: emaOk });

  const hits = agreements.filter((item) => item.ok).length;
  const score = COMPONENT_SCORE_STEPS.indicatorByHits[hits] ?? COMPONENT_SCORE_STEPS.indicatorByHits[0];
  const positives = agreements.filter((item) => item.ok).map((item) => item.name).join(', ') || 'nenhum';

  return {
    score,
    hits,
    breakdown: buildBreakdown(score, SCENARIO_SCORE_WEIGHTS.indicatorAgreement, `${hits} de 3 indicadores concordam com ${direction}: ${positives}.`)
  };
}

function calculateLiquidityRoomComponent(scenario, direction) {
  const liquidity = scenario.liquidity || {};
  const volumeProfile = scenario.volumeProfile || liquidity.volumeProfile || null;
  const explicitRatio = asNumber(scenario.liquidityRoomRatio, liquidity.roomRatio);
  const entry = asNumber(scenario.entry, scenario.plan?.entry, scenario.plan?.entryPrice);
  const tp1 = asNumber(scenario.tp1, scenario.takeProfit1, scenario.plan?.tp1, scenario.plan?.takeProfit1);

  let roomRatio = explicitRatio;
  const usedOptionalIndicators = [];

  if (volumeProfile) {
    usedOptionalIndicators.push('VolumeProfile');
    const targetDistance = entry !== null && tp1 !== null ? Math.abs(tp1 - entry) : null;
    const liquidityLevel = direction === SCENARIO_DIRECTIONS.LONG
      ? asNumber(volumeProfile.valueAreaHigh, volumeProfile.vah, volumeProfile.poc)
      : asNumber(volumeProfile.valueAreaLow, volumeProfile.val, volumeProfile.poc);
    if (roomRatio === null && targetDistance && targetDistance > 0 && liquidityLevel !== null && entry !== null) {
      roomRatio = Math.abs(liquidityLevel - entry) / targetDistance;
    }
  }

  if (roomRatio === null) {
    return {
      score: 0,
      skipped: true,
      usedOptionalIndicators,
      breakdown: buildBreakdown(0, SCENARIO_SCORE_WEIGHTS.liquidityRoom, 'Volume Profile/POC ausente; componente removido da normalizacao.')
    };
  }

  let score = COMPONENT_SCORE_STEPS.liquidity.blocked;
  if (roomRatio >= SCENARIO_SCORE_THRESHOLDS.LIQUIDITY_ROOM_FULL_RATIO) score = COMPONENT_SCORE_STEPS.liquidity.full;
  else if (roomRatio >= SCENARIO_SCORE_THRESHOLDS.LIQUIDITY_ROOM_PARTIAL_RATIO) score = COMPONENT_SCORE_STEPS.liquidity.partial;
  else if (roomRatio >= SCENARIO_SCORE_THRESHOLDS.LIQUIDITY_ROOM_THIN_RATIO) score = COMPONENT_SCORE_STEPS.liquidity.thin;

  return {
    score,
    skipped: false,
    usedOptionalIndicators,
    breakdown: buildBreakdown(score, SCENARIO_SCORE_WEIGHTS.liquidityRoom, `Espaco ate liquidez relevante equivale a ${roomRatio.toFixed(2)} do caminho ate TP1.`)
  };
}

export function normalizeScore(rawComponents, availableWeights) {
  const totalAvailableWeight = availableWeights.reduce((sum, weight) => sum + weight, 0);
  if (totalAvailableWeight <= 0) return 0;
  const rawSum = rawComponents.reduce((sum, component) => sum + (Number(component) || 0), 0);
  return Math.round((rawSum / totalAvailableWeight) * 100);
}

export function classifyScenario(total, riskRewardComponent) {
  if (riskRewardComponent === 0) return SCENARIO_QUALITY.INVALID;
  if (total >= SCENARIO_SCORE_THRESHOLDS.STRONG_TOTAL) return SCENARIO_QUALITY.STRONG;
  if (total >= SCENARIO_SCORE_THRESHOLDS.MEDIUM_TOTAL) return SCENARIO_QUALITY.MEDIUM;
  if (total >= SCENARIO_SCORE_THRESHOLDS.WEAK_TOTAL) return SCENARIO_QUALITY.WEAK;
  return SCENARIO_QUALITY.INVALID;
}

export function calculateScenarioScore(scenario = {}) {
  const direction = normalizeDirection(scenario.direction);
  const skippedComponents = [];
  const usedOptionalIndicators = [];
  const warnings = [];

  if (!direction) {
    const breakdown = Object.fromEntries(Object.entries(SCENARIO_SCORE_WEIGHTS).map(([key, maxScore]) => [
      key,
      buildBreakdown(0, maxScore, 'Direcao ausente ou invalida.')
    ]));
    return {
      structure: 0,
      trendAlignment: 0,
      volume: 0,
      volatility: 0,
      riskReward: 0,
      indicatorAgreement: 0,
      liquidityRoom: 0,
      total: 0,
      quality: SCENARIO_QUALITY.INVALID,
      scenarioQuality: SCENARIO_QUALITY.INVALID,
      breakdown,
      usedOptionalIndicators,
      skippedComponents,
      warnings: ['INVALID_DIRECTION'],
      audit: { calculationNotes: breakdown }
    };
  }

  const structure = calculateStructureComponent(scenario, direction);
  const trendAlignment = calculateTrendAlignmentComponent(scenario, direction);
  const volume = calculateVolumeComponent(scenario);
  const volatility = calculateVolatilityComponent(scenario);
  const riskReward = calculateRiskRewardComponent(scenario, direction);
  const indicatorAgreement = calculateIndicatorAgreementComponent(scenario, direction);
  const liquidityRoom = calculateLiquidityRoomComponent(scenario, direction);

  if (volume.warning) warnings.push(volume.warning);
  if (volatility.warning) warnings.push(volatility.warning);
  if (liquidityRoom.skipped) skippedComponents.push('liquidityRoom');
  usedOptionalIndicators.push(...liquidityRoom.usedOptionalIndicators);

  const components = {
    structure,
    trendAlignment,
    volume,
    volatility,
    riskReward,
    indicatorAgreement,
    liquidityRoom
  };

  const rawScores = [];
  const availableWeights = [];
  Object.entries(components).forEach(([key, component]) => {
    if (component.skipped) return;
    rawScores.push(component.score);
    availableWeights.push(SCENARIO_SCORE_WEIGHTS[key]);
  });

  const total = normalizeScore(rawScores, availableWeights);
  const quality = classifyScenario(total, riskReward.score);
  const breakdown = Object.fromEntries(Object.entries(components).map(([key, component]) => [
    key,
    component.breakdown || buildBreakdown(component.score || 0, SCENARIO_SCORE_WEIGHTS[key], BREAKDOWN_LABELS[key])
  ]));

  return {
    structure: structure.score,
    trendAlignment: trendAlignment.score,
    volume: volume.score,
    volatility: volatility.score,
    riskReward: riskReward.score,
    indicatorAgreement: indicatorAgreement.score,
    liquidityRoom: liquidityRoom.score,
    total,
    quality,
    scenarioQuality: quality,
    structureQuality: structure.quality,
    riskRewardRatio: riskReward.rr,
    breakdown,
    usedOptionalIndicators,
    skippedComponents,
    warnings,
    audit: { calculationNotes: breakdown }
  };
}

export function hasReliableMarketStructure(scenarioScore) {
  const quality = asNumber(scenarioScore?.structureQuality);
  if (quality !== null) return quality >= SCENARIO_SCORE_THRESHOLDS.MIN_STRUCTURE_QUALITY;
  return (Number(scenarioScore?.structure) || 0) >= SCENARIO_SCORE_WEIGHTS.structure * SCENARIO_SCORE_THRESHOLDS.MIN_STRUCTURE_QUALITY;
}

export function hasActionableConditionalScenario(longScenarioScore, shortScenarioScore) {
  return [longScenarioScore, shortScenarioScore].some((score) => (
    score &&
    Number(score.total) >= SCENARIO_SCORE_THRESHOLDS.MIN_ACTIONABLE_TOTAL &&
    Number(score.riskReward) > 0
  ));
}

export function detectScenarioDecisionZone(longScenarioScore, shortScenarioScore) {
  const decisionQualities = new Set([SCENARIO_QUALITY.STRONG, SCENARIO_QUALITY.MEDIUM]);
  const longValid = decisionQualities.has(longScenarioScore?.quality || longScenarioScore?.scenarioQuality);
  const shortValid = decisionQualities.has(shortScenarioScore?.quality || shortScenarioScore?.scenarioQuality);
  return {
    isDecisionZone: Boolean(longValid && shortValid),
    message: longValid && shortValid
      ? 'Ativo em zona de decisao - ambos os cenarios sao tecnicamente possiveis.'
      : null
  };
}

export function calculateScenarioScorePair({ longScenario = null, shortScenario = null } = {}) {
  const long = longScenario ? calculateScenarioScore({ ...longScenario, direction: SCENARIO_DIRECTIONS.LONG }) : null;
  const short = shortScenario ? calculateScenarioScore({ ...shortScenario, direction: SCENARIO_DIRECTIONS.SHORT }) : null;
  return {
    long,
    short,
    hasReliableMarketStructure: hasReliableMarketStructure(long) || hasReliableMarketStructure(short),
    hasActionableConditionalScenario: hasActionableConditionalScenario(long, short),
    decisionZone: detectScenarioDecisionZone(long, short)
  };
}
