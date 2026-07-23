import { AUDIT_COST_SCENARIOS, classifyPatternEvidence } from './auditTaxonomy.js';

const COST_BPS = Object.freeze({
  LOW: { feeOneWay: 4, slippageOneWay: 2, spread: 1 },
  REALISTIC: { feeOneWay: 10, slippageOneWay: 5, spread: 3 },
  AGGRESSIVE: { feeOneWay: 15, slippageOneWay: 12, spread: 8 }
});

function num(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function dayKey(timestampMs) {
  return new Date(Number(timestampMs)).toISOString().slice(0, 10);
}

export function calculateRoundTripCostR(row = {}, scenario = 'REALISTIC') {
  const config = COST_BPS[scenario] || COST_BPS.REALISTIC;
  const entry = num(row.entry);
  const stop = num(row.stopLoss ?? row.stop);
  if (!(entry > 0 && stop > 0)) return null;
  const riskPct = Math.abs(entry - stop) / entry;
  if (!(riskPct > 0)) return null;
  const totalBps = config.feeOneWay * 2 + config.slippageOneWay * 2 + config.spread;
  return Number(((totalBps / 10000) / riskPct).toFixed(6));
}

export function applyCostScenario(row = {}, scenario = 'REALISTIC') {
  const grossR = num(row.pnlR ?? row.resultR);
  const costR = calculateRoundTripCostR(row, scenario);
  return {
    ...row,
    costScenario: scenario,
    grossR,
    estimatedCostR: costR,
    netR: costR == null ? null : Number((grossR - costR).toFixed(6)),
    costAssumptions: COST_BPS[scenario] || COST_BPS.REALISTIC,
    multipliers: AUDIT_COST_SCENARIOS[scenario] || AUDIT_COST_SCENARIOS.REALISTIC
  };
}

export function classifyAuditError(row = {}) {
  const resultR = num(row.netR ?? row.pnlR ?? row.resultR);
  if (resultR >= 0) return null;
  const timing = String(row.timing || '').toUpperCase();
  const regime = String(row.regime || row.marketContext || '').toUpperCase();
  const blockers = (row.blockers || []).map(value => String(value).toUpperCase());
  const patterns = row.patterns || [];
  const hasVisualOnly = patterns.some(pattern => classifyPatternEvidence(pattern).visualOnly);
  if (timing === 'LATE') return 'LATE_ENTRY';
  if (timing === 'EARLY') return 'EARLY_ENTRY';
  if (/RANGE|CHOP|LATERAL/.test(regime)) return 'CONTEXT_ERROR';
  if (hasVisualOnly) return 'VISUAL_PATTERN_WITHOUT_EDGE';
  if (blockers.some(value => /FAKEOUT|TRAP|MANIPULATION/.test(value))) return 'FAKE_BREAKOUT_NOT_DETECTED';
  if (blockers.some(value => /VOLUME|FLOW/.test(value))) return 'VOLUME_ERROR';
  if (blockers.some(value => /MTF|TIMEFRAME/.test(value))) return 'MULTI_TIMEFRAME_ERROR';
  if (blockers.some(value => /RETEST/.test(value))) return 'RETEST_ERROR';
  return 'AVOIDABLE_TRADE';
}

export function classifyMissedOpportunity(row = {}, minimumPotentialR = 0.5) {
  const executable = row.externalExecutable === true;
  const potentialR = num(row.pnlR ?? row.resultR);
  if (executable) return null;
  if (potentialR >= minimumPotentialR) {
    const blockers = (row.blockers || []).map(String).join(' ').toUpperCase();
    let reason = 'EXCESSIVE_CONFIRMATION';
    if (/MTF|TIMEFRAME/.test(blockers)) reason = 'EXCESSIVE_MTF_CONFLICT';
    else if (/VOLUME|FLOW/.test(blockers)) reason = 'VOLUME_REJECTED';
    else if (/RETEST/.test(blockers)) reason = 'RETEST_NOT_DETECTED';
    else if (/PATTERN/.test(blockers)) reason = 'PATTERN_NOT_RECOGNIZED';
    else if (/LATE|DELAY/.test(blockers)) reason = 'ENTRY_DELAY';
    else if (/RANGE|CHOP/.test(blockers)) reason = 'EXCESSIVE_RANGE_FEAR';
    else if (num(row.score) < 50) reason = 'SCORE_TOO_LOW';
    return { missed: true, reason, potentialR };
  }
  return { missed: false, reason: 'IGNORED_CORRECTLY', potentialR };
}

export function simulatePortfolio(rows = [], {
  costScenario = 'REALISTIC',
  maxSimultaneous = 3,
  maxPerSymbol = 1,
  maxTradesPerDay = 5,
  maxSameDirection = 2,
  riskPerTradePct = 1
} = {}) {
  const candidates = rows
    .filter(row => row.externalExecutable === true && row.invalidReason === '')
    .map(row => applyCostScenario(row, costScenario))
    .filter(row => row.netR != null)
    .sort((a, b) => num(a.timestampMs) - num(b.timestampMs));
  const open = [];
  const dailyCounts = new Map();
  const accepted = [];
  const rejected = [];
  let equityR = 0;
  let peakR = 0;
  let maxDrawdownR = 0;

  for (const row of candidates) {
    const timestamp = num(row.timestampMs);
    for (let index = open.length - 1; index >= 0; index -= 1) {
      if (open[index].closeTimestamp <= timestamp) open.splice(index, 1);
    }
    const key = dayKey(timestamp);
    const dayCount = dailyCounts.get(key) || 0;
    const sameSymbol = open.filter(item => item.symbol === row.symbol).length;
    const sameDirection = open.filter(item => item.side === row.side).length;
    let blockReason = null;
    if (open.length >= maxSimultaneous) blockReason = 'MAX_SIMULTANEOUS';
    else if (sameSymbol >= maxPerSymbol) blockReason = 'ONE_POSITION_PER_SYMBOL';
    else if (dayCount >= maxTradesPerDay) blockReason = 'MAX_TRADES_PER_DAY';
    else if (sameDirection >= maxSameDirection) blockReason = 'CORRELATED_DIRECTION_CAP';
    if (blockReason) {
      rejected.push({ ...row, portfolioBlockReason: blockReason });
      continue;
    }
    const durationCandles = Math.max(1, num(row.candlesToResult, 1));
    const closeTimestamp = timestamp + durationCandles * 5 * 60 * 1000;
    open.push({ symbol: row.symbol, side: row.side, closeTimestamp });
    dailyCounts.set(key, dayCount + 1);
    equityR += row.netR;
    peakR = Math.max(peakR, equityR);
    maxDrawdownR = Math.max(maxDrawdownR, peakR - equityR);
    accepted.push({
      ...row,
      riskPerTradePct,
      equityR: Number(equityR.toFixed(6)),
      drawdownR: Number((peakR - equityR).toFixed(6)),
      closeTimestamp
    });
  }

  return {
    costScenario,
    assumptions: COST_BPS[costScenario] || COST_BPS.REALISTIC,
    accepted,
    rejected,
    summary: summarizePerformance(accepted, { maxDrawdownR, riskPerTradePct })
  };
}

export function summarizePerformance(rows = [], extra = {}) {
  const results = rows.map(row => num(row.netR ?? row.pnlR ?? row.resultR));
  const wins = results.filter(value => value > 0);
  const losses = results.filter(value => value < 0);
  const grossProfit = wins.reduce((sum, value) => sum + value, 0);
  const grossLoss = Math.abs(losses.reduce((sum, value) => sum + value, 0));
  const totalR = results.reduce((sum, value) => sum + value, 0);
  return {
    trades: rows.length,
    wins: wins.length,
    losses: losses.length,
    breakEven: results.filter(value => value === 0).length,
    winRate: rows.length ? Number((wins.length / rows.length * 100).toFixed(2)) : 0,
    profitFactor: grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(4)) : grossProfit > 0 ? null : 0,
    expectancyR: rows.length ? Number((totalR / rows.length).toFixed(6)) : 0,
    totalR: Number(totalR.toFixed(6)),
    averageWinR: wins.length ? Number((grossProfit / wins.length).toFixed(6)) : 0,
    averageLossR: losses.length ? Number((-grossLoss / losses.length).toFixed(6)) : 0,
    maxDrawdownR: Number(num(extra.maxDrawdownR).toFixed(6)),
    riskPerTradePct: num(extra.riskPerTradePct, 1)
  };
}

export function groupPerformance(rows = [], keyFn) {
  const groups = new Map();
  for (const row of rows) {
    const key = String(keyFn(row) || 'UNKNOWN');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.entries()].map(([key, groupRows]) => ({ key, ...summarizePerformance(groupRows) }));
}
