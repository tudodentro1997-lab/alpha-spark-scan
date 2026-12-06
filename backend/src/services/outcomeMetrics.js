const finite = value => value !== null && value !== undefined && value !== '' &&
  typeof value !== 'boolean' && Number.isFinite(Number(value));

export function getFinancialOutcome(record = {}) {
  if (!['EXECUTION_REPORTED', 'SIMULATED_EXECUTION'].includes(record.measurementKind)) return null;
  if (record.pnlReliable !== true || record.pnlBasis !== 'NET' || !record.pnlSource) return null;
  if (!finite(record.pnl) || !/^[A-Z][A-Z0-9]{0,11}$/.test(record.pnlUnit || '')) return null;
  if (!record.outcome || record.outcome === 'PENDING') return null;
  return { value: Number(record.pnl), unit: record.pnlUnit, kind: record.measurementKind };
}

function summarize(values) {
  const wins = values.filter(value => value > 0);
  const losses = values.filter(value => value < 0);
  const grossProfit = wins.reduce((sum, value) => sum + value, 0);
  const grossLoss = -losses.reduce((sum, value) => sum + value, 0);
  const totalPnl = values.reduce((sum, value) => sum + value, 0);
  return {
    closedSignals: values.length, wins: wins.length, losses: losses.length,
    breakevens: values.length - wins.length - losses.length,
    winRate: values.length ? wins.length / values.length * 100 : null,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : null,
    profitFactorStatus: grossLoss > 0 ? 'AVAILABLE' : 'NO_LOSSES',
    totalPnl: values.length ? totalPnl : null,
    expectancy: values.length ? totalPnl / values.length : null,
    avgWin: wins.length ? grossProfit / wins.length : null,
    avgLoss: losses.length ? grossLoss / losses.length : null
  };
}

// Legacy, gross/unknown-cost and price-path outcomes never become account net PnL.
export function calcClosedMetrics(records = []) {
  const cohorts = {};
  const seen = new Map();
  const conflicts = new Set();
  let duplicateMeasurements = 0;
  for (const record of records) {
    const measured = getFinancialOutcome(record);
    if (!measured) continue;
    const identity = record.orderId || record.outcomeIdentity?.orderId || record.signalId || record.id;
    if (!identity) continue;
    const key = JSON.stringify([measured.kind, record.marketType, record.exchangeSource, record.executionScope,
      record.userId || record.exchangeAccountId, identity]);
    if (seen.has(key)) {
      duplicateMeasurements++;
      const previous = seen.get(key);
      if (previous.value !== measured.value || previous.unit !== measured.unit) conflicts.add(key);
      continue;
    }
    seen.set(key, measured);
  }
  for (const [key, measured] of seen) {
    if (conflicts.has(key)) continue;
    const cohortKey = `${measured.kind}:${measured.unit}`;
    (cohorts[cohortKey] ??= []).push(measured.value);
  }
  const byMeasurement = Object.fromEntries(Object.entries(cohorts).map(([key, values]) => [key, summarize(values)]));
  const groups = Object.keys(byMeasurement);
  const single = groups.length === 1 ? byMeasurement[groups[0]] : null;
  const closedSignals = Object.values(byMeasurement).reduce((sum, group) => sum + group.closedSignals, 0);
  return {
    ...summarize([]), ...single,
    totalSignals: records.length,
    pendingSignals: records.filter(record => !record.outcome || record.outcome === 'PENDING').length,
    closedSignals,
    unverifiedClosedSignals: records.filter(record => record.outcome && record.outcome !== 'PENDING' && !getFinancialOutcome(record)).length,
    duplicateMeasurements,
    conflictingMeasurements: conflicts.size,
    measurementCohort: groups.length === 1 ? groups[0] : null,
    mixedMeasurements: groups.length > 1,
    byMeasurement
  };
}
