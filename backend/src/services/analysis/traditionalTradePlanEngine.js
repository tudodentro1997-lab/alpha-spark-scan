const MARKET_PROFILES = Object.freeze({
  forex: {
    minStopPct: 0.0025,
    maxStopPct: 0.018,
    minTargetPct: 0.0035,
    maxTargetPct: 0.025,
    estimatedCostPct: 0.00045,
    minNetRR: 1.2,
    targetRs: [1.2, 1.8, 2.5],
    precision: 5
  },
  stock: {
    minStopPct: 0.012,
    maxStopPct: 0.075,
    minTargetPct: 0.018,
    maxTargetPct: 0.12,
    estimatedCostPct: 0.002,
    minNetRR: 1.2,
    targetRs: [1.25, 1.9, 2.8],
    precision: 2
  },
  commodity: {
    minStopPct: 0.010,
    maxStopPct: 0.060,
    minTargetPct: 0.015,
    maxTargetPct: 0.090,
    estimatedCostPct: 0.0025,
    minNetRR: 1.2,
    targetRs: [1.2, 1.8, 2.7],
    precision: 2
  }
});

const num = (value, fallback = null) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const isLong = direction => direction === 'LONG';

function resolveProfile(marketType, symbol = '') {
  const normalized = String(marketType || '').toLowerCase();
  const key = normalized === 'stocks' ? 'stock'
    : normalized === 'commodities' ? 'commodity'
      : normalized;
  const profile = MARKET_PROFILES[key] || MARKET_PROFILES.commodity;
  if (key === 'forex') {
    const clean = String(symbol || '').toUpperCase();
    return {
      ...profile,
      precision: clean.includes('JPY') ? 3 : 5
    };
  }
  return profile;
}

function roundPrice(value, precision) {
  const parsed = num(value);
  if (!Number.isFinite(parsed)) return 0;
  return Number(parsed.toFixed(precision));
}

function normalizeLevels(levels = []) {
  return [...new Set((levels || []).map(level => num(level)).filter(Number.isFinite))]
    .sort((a, b) => a - b);
}

function estimateVolatilityDistance({ price, profile, levels }) {
  const range = levels.length >= 2 ? Math.max(...levels) - Math.min(...levels) : 0;
  const rangeDistance = range > 0 ? range * 0.18 : 0;
  return Math.max(price * profile.minStopPct, rangeDistance, price * profile.estimatedCostPct * 4);
}

function makeTarget(direction, entry, risk, rMultiple) {
  return isLong(direction) ? entry + risk * rMultiple : entry - risk * rMultiple;
}

function validatePlan({ direction, entry, stopLoss, takeProfit1, profile }) {
  const blockers = [];
  const warnings = [];
  if (!['LONG', 'SHORT'].includes(direction)) blockers.push('TRADITIONAL_NO_DIRECTION');
  if (!(entry > 0)) blockers.push('TRADITIONAL_NO_PRICE');
  if (!(stopLoss > 0)) blockers.push('TRADITIONAL_NO_TECHNICAL_STOP');
  if (!(takeProfit1 > 0)) blockers.push('TRADITIONAL_NO_TECHNICAL_TARGET');

  if (direction === 'LONG') {
    if (!(stopLoss < entry)) blockers.push('TRADITIONAL_STOP_INVALID_LONG');
    if (!(takeProfit1 > entry)) blockers.push('TRADITIONAL_TARGET_INVALID_LONG');
  }
  if (direction === 'SHORT') {
    if (!(stopLoss > entry)) blockers.push('TRADITIONAL_STOP_INVALID_SHORT');
    if (!(takeProfit1 < entry)) blockers.push('TRADITIONAL_TARGET_INVALID_SHORT');
  }

  const risk = Math.abs(entry - stopLoss);
  const reward = Math.abs(takeProfit1 - entry);
  const riskPct = entry > 0 ? risk / entry : 0;
  const targetPct = entry > 0 ? reward / entry : 0;
  const grossRR = risk > 0 ? reward / risk : 0;
  const netReward = Math.max(0, reward - entry * profile.estimatedCostPct);
  const netRisk = risk + entry * profile.estimatedCostPct;
  const netRR = netRisk > 0 ? netReward / netRisk : 0;

  if (riskPct < profile.minStopPct * 0.85) blockers.push('TRADITIONAL_STOP_INSIDE_NOISE');
  if (riskPct > profile.maxStopPct) blockers.push('TRADITIONAL_STOP_TOO_WIDE');
  if (targetPct < profile.minTargetPct * 0.85) blockers.push('TRADITIONAL_TARGET_TOO_CLOSE_AFTER_COSTS');
  if (targetPct > profile.maxTargetPct) warnings.push('TRADITIONAL_TARGET_NEEDS_VOLATILITY_CONFIRMATION');
  if (netRR < profile.minNetRR) blockers.push('TRADITIONAL_NET_RR_TOO_LOW');

  return {
    blockers,
    warnings,
    risk,
    reward,
    grossRR,
    netRR,
    riskPct,
    targetPct
  };
}

export function buildTraditionalTradePlan({
  marketType = 'commodity',
  symbol = '',
  direction = 'NEUTRAL',
  price = 0,
  supportResistance = []
} = {}) {
  const profile = resolveProfile(marketType, symbol);
  const entry = num(price, 0);
  const levels = normalizeLevels(supportResistance);
  const directional = String(direction || '').toUpperCase();

  if (!['LONG', 'SHORT'].includes(directional) || !(entry > 0)) {
    return {
      valid: false,
      direction: directional,
      entry: entry || 0,
      stopLoss: 0,
      takeProfit1: 0,
      takeProfit2: 0,
      takeProfit3: 0,
      riskReward: 0,
      netRiskReward: 0,
      blockers: ['TRADITIONAL_PLAN_REQUIRES_DIRECTION_AND_PRICE'],
      warnings: [],
      source: 'traditional_trade_plan_v1'
    };
  }

  const supports = levels.filter(level => level < entry);
  const resistances = levels.filter(level => level > entry);
  const volatilityDistance = estimateVolatilityDistance({ price: entry, profile, levels });
  const structureBuffer = Math.max(volatilityDistance * 0.18, entry * profile.estimatedCostPct * 2);

  let stopSource = 'structure';
  let targetSource = 'structure';
  let stopLoss = 0;
  let takeProfit1 = 0;

  if (isLong(directional)) {
    const support = supports.at(-1);
    stopLoss = Number.isFinite(support) ? support - structureBuffer : entry - volatilityDistance;
    if (!Number.isFinite(support)) stopSource = 'volatility_floor';
    const resistance = resistances[0];
    takeProfit1 = Number.isFinite(resistance) ? resistance : makeTarget(directional, entry, volatilityDistance, profile.targetRs[0]);
    if (!Number.isFinite(resistance)) targetSource = 'volatility_projection';
  } else {
    const resistance = resistances[0];
    stopLoss = Number.isFinite(resistance) ? resistance + structureBuffer : entry + volatilityDistance;
    if (!Number.isFinite(resistance)) stopSource = 'volatility_ceiling';
    const support = supports.at(-1);
    takeProfit1 = Number.isFinite(support) ? support : makeTarget(directional, entry, volatilityDistance, profile.targetRs[0]);
    if (!Number.isFinite(support)) targetSource = 'volatility_projection';
  }

  const preliminaryRisk = Math.abs(entry - stopLoss);
  const minRisk = Math.max(entry * profile.minStopPct, volatilityDistance * 0.70);
  if (preliminaryRisk < minRisk) {
    stopLoss = isLong(directional) ? entry - minRisk : entry + minRisk;
    stopSource = `${stopSource}_expanded_for_noise`;
  }

  const risk = Math.abs(entry - stopLoss);
  const tp2 = makeTarget(directional, entry, risk, profile.targetRs[1]);
  const tp3 = makeTarget(directional, entry, risk, profile.targetRs[2]);

  const rounded = {
    entry: roundPrice(entry, profile.precision),
    stopLoss: roundPrice(stopLoss, profile.precision),
    takeProfit1: roundPrice(takeProfit1, profile.precision),
    takeProfit2: roundPrice(tp2, profile.precision),
    takeProfit3: roundPrice(tp3, profile.precision)
  };

  const validation = validatePlan({
    direction: directional,
    entry: rounded.entry,
    stopLoss: rounded.stopLoss,
    takeProfit1: rounded.takeProfit1,
    profile
  });

  return {
    version: 'traditional-trade-plan-v1',
    valid: validation.blockers.length === 0,
    direction: directional,
    ...rounded,
    riskReward: Number(validation.grossRR.toFixed(2)),
    netRiskReward: Number(validation.netRR.toFixed(2)),
    riskPct: Number((validation.riskPct * 100).toFixed(3)),
    targetPct: Number((validation.targetPct * 100).toFixed(3)),
    estimatedCostPct: Number((profile.estimatedCostPct * 100).toFixed(3)),
    blockers: validation.blockers,
    warnings: validation.warnings,
    source: 'traditional_trade_plan_v1',
    stopSource,
    targetSource,
    marketRules: {
      marketType,
      minNetRR: profile.minNetRR,
      minStopPct: profile.minStopPct,
      maxStopPct: profile.maxStopPct,
      maxTargetPct: profile.maxTargetPct
    }
  };
}
