import { annotateEconomicEvents } from '../economicEventDeduplicator.js';
import { annotateWalkForward, assertNoBlindTestOptimization } from './walkForward.js';

function num(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function groupBy(rows, keyFn) {
  const groups = new Map();
  for (const row of rows) {
    const key = String(keyFn(row) || 'UNKNOWN');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
}

function performance(rows = []) {
  const values = rows.map(row => num(row.netR ?? row.pnlR ?? row.resultR));
  const wins = values.filter(value => value > 0);
  const losses = values.filter(value => value < 0);
  const profit = wins.reduce((sum, value) => sum + value, 0);
  const loss = Math.abs(losses.reduce((sum, value) => sum + value, 0));
  const total = values.reduce((sum, value) => sum + value, 0);
  return {
    trades: rows.length,
    wins: wins.length,
    losses: losses.length,
    winRate: rows.length ? Number((wins.length / rows.length * 100).toFixed(2)) : 0,
    profitFactor: loss > 0 ? Number((profit / loss).toFixed(4)) : profit > 0 ? null : 0,
    expectancyR: rows.length ? Number((total / rows.length).toFixed(6)) : 0,
    totalR: Number(total.toFixed(6))
  };
}

function annotateEngineEvents(rows, options) {
  const engineGroups = groupBy(rows, row => row.engine);
  return [...engineGroups.entries()].flatMap(([engine, engineRows]) =>
    annotateEconomicEvents(engineRows.map(row => ({
      ...row,
      engine,
      marketType: row.marketType || 'spot',
      analysisTargetTimeframe: row.engineAnalysisTargetTimeframe || row.timeframe || row.decisionTimeframe,
      stop: row.stop ?? row.stopLoss
    })), options)
  );
}

function concentration(primaryRows, dimension) {
  const totalAbs = primaryRows.reduce((sum, row) => sum + Math.abs(num(row.netR ?? row.pnlR ?? row.resultR)), 0);
  if (!(totalAbs > 0)) return [];
  return [...groupBy(primaryRows, row => row[dimension] || 'UNKNOWN').entries()].map(([key, selected]) => ({
    key,
    trades: selected.length,
    pnlR: Number(selected.reduce((sum, row) => sum + num(row.netR ?? row.pnlR ?? row.resultR), 0).toFixed(6)),
    absolutePnlContributionPct: Number((selected.reduce((sum, row) => sum + Math.abs(num(row.netR ?? row.pnlR ?? row.resultR)), 0) / totalAbs * 100).toFixed(2))
  })).sort((a, b) => b.absolutePnlContributionPct - a.absolutePnlContributionPct);
}

export function buildStatisticalClaims(rows = [], {
  startTime = null,
  endTime = null,
  deduplication = {}
} = {}) {
  const executable = rows.filter(row =>
    row.externalExecutable === true &&
    row.invalidReason === '' &&
    Number.isFinite(Number(row.pnlR ?? row.resultR))
  );
  const annotatedEconomic = annotateEngineEvents(executable, deduplication);
  const walkForward = annotateWalkForward(annotatedEconomic, { startTime, endTime });
  const annotated = walkForward.rows;
  const primary = annotated.filter(row => row.isPrimaryObservation === true);
  const optimizationAudit = assertNoBlindTestOptimization(primary);
  const byEngine = [...groupBy(primary, row => row.engine).entries()].map(([engine, selected]) => ({
    engine,
    ...performance(selected),
    observationsBeforeDedup: annotated.filter(row => row.engine === engine).length,
    economicEvents: selected.length,
    duplicatesCollapsed: annotated.filter(row => row.engine === engine && row.isPrimaryObservation !== true).length
  }));
  const byWalkForward = [...groupBy(primary, row => `${row.engine}|${row.walkForwardBlock}`).entries()].map(([key, selected]) => {
    const [engine, block] = key.split('|');
    return { engine, block, ...performance(selected) };
  });
  const byMonth = [...groupBy(primary, row => `${row.engine}|${String(row.timestamp || new Date(row.timestampMs).toISOString()).slice(0, 7)}`).entries()].map(([key, selected]) => {
    const [engine, month] = key.split('|');
    return { engine, month, ...performance(selected) };
  });
  const assetConcentration = [...groupBy(primary, row => row.engine).entries()].flatMap(([engine, selected]) =>
    concentration(selected, 'symbol').map(item => ({ engine, asset: item.key, ...item }))
  );
  const monthConcentration = [...groupBy(primary.map(row => ({ ...row, month: String(row.timestamp || new Date(row.timestampMs).toISOString()).slice(0, 7) })), row => row.engine).entries()].flatMap(([engine, selected]) =>
    concentration(selected, 'month').map(item => ({ engine, month: item.key, ...item }))
  );
  const violations = [];
  for (const item of assetConcentration) {
    if (item.absolutePnlContributionPct > 35) violations.push(`${item.engine}:ASSET_CONCENTRATION>${35}:${item.asset}:${item.absolutePnlContributionPct}`);
  }
  for (const item of monthConcentration) {
    if (item.absolutePnlContributionPct > 40) violations.push(`${item.engine}:MONTH_CONCENTRATION>${40}:${item.month}:${item.absolutePnlContributionPct}`);
  }
  const blindBlocks = byWalkForward.filter(row => row.block === 'BLIND_TEST_20');
  for (const row of blindBlocks) {
    if (row.expectancyR <= 0) violations.push(`${row.engine}:BLIND_EXPECTANCY_NOT_POSITIVE:${row.expectancyR}`);
  }
  if (!optimizationAudit.pass) violations.push(...optimizationAudit.violations.map(value => `BLIND_OPTIMIZATION:${value}`));

  return {
    schema: 'andros-deduplicated-statistical-claims-v1',
    status: optimizationAudit.pass ? 'COMPLETE' : 'FAILED_BLIND_TEST_INTEGRITY',
    boundaries: walkForward.boundaries,
    observations: annotated.length,
    primaryEconomicEvents: primary.length,
    duplicatesCollapsed: annotated.length - primary.length,
    byEngine,
    byWalkForward,
    byMonth,
    assetConcentration,
    monthConcentration,
    promotionGateViolations: violations,
    promotionAllowed: violations.length === 0,
    optimizationAudit,
    rows: annotated
  };
}
