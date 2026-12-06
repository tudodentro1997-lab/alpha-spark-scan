import test from 'node:test';
import assert from 'node:assert/strict';
import { measurementRuntime } from './helpers/measurementRuntime.js';
import { calcClosedMetrics } from '../services/outcomeMetrics.js';

const measured = (id, pnl, overrides = {}) => ({
  id, outcome: 'TP', pnl, pnlUnit: 'USDT', pnlBasis: 'NET', pnlReliable: true,
  pnlSource: 'OFFLINE_FIXTURE_COSTS', measurementKind: 'SIMULATED_EXECUTION', ...overrides
});

test('legacy R, money and target labels cannot contaminate verified net outcomes', () => {
  const stats = calcClosedMetrics([
    { id: 'legacyR', outcome: 'WIN_TP1', pnl: 3 },
    { id: 'legacyMoney', outcome: 'SL', pnl: -20 },
    measured('gross', 10, { pnlBasis: 'UNVERIFIED_COSTS' }),
    measured('netLossDespiteTP', -2), measured('netWin', 1), measured('flat', 0)
  ]);
  assert.equal(stats.closedSignals, 3);
  assert.equal(stats.unverifiedClosedSignals, 3);
  assert.equal(stats.wins, 1);
  assert.equal(stats.losses, 1);
  assert.equal(stats.breakevens, 1);
  assert.equal(stats.totalPnl, -1);
  assert.equal(stats.profitFactor, 0.5);
});

test('currencies, R and simulated versus reported executions stay in separate cohorts', () => {
  const stats = calcClosedMetrics([
    measured('a', 100), measured('b', 1, { pnlUnit: 'R' }),
    measured('c', -2, { measurementKind: 'EXECUTION_REPORTED' }),
    measured('d', 1, { pnlUnit: 'BRL' })
  ]);
  assert.equal(stats.mixedMeasurements, true);
  assert.equal(stats.totalPnl, null);
  assert.equal(stats.winRate, null);
  assert.equal(Object.keys(stats.byMeasurement).length, 4);
});

test('duplicate snapshots of the same filled order do not add financial samples', () => {
  const stats = calcClosedMetrics([measured('a', 1, { orderId: 'one' }), measured('b', 1, { orderId: 'one' })]);
  assert.equal(stats.closedSignals, 1);
  assert.equal(stats.duplicateMeasurements, 1);
});

test('null, NaN, infinity and booleans never become a measured zero-profit trade', () => {
  for (const pnl of [null, undefined, '', NaN, Infinity, true]) {
    assert.equal(calcClosedMetrics([measured('a', pnl)]).closedSignals, 0);
  }
});

test('conflicting snapshots for one order are quarantined rather than choosing the first PnL', () => {
  const stats = calcClosedMetrics([measured('a', 1, { orderId: 'one' }), measured('b', -2, { orderId: 'one' })]);
  assert.equal(stats.closedSignals, 0);
  assert.equal(stats.conflictingMeasurements, 1);
  assert.equal(stats.totalPnl, null);
});

test('periodic observation preserves pending execution outcome and never writes R into money', async () => {
  const T = 900000;
  const candles = [
    { openTime: T, open: 101, high: 103, low: 99, close: 102 },
    { openTime: T + 900000, open: 102, high: 131, low: 101, close: 130 }
  ];
  const runtime = measurementRuntime([], candles, T + 1800000);
  const { evaluateSignal } = await runtime.import('backend/src/services/periodicEvaluator.js');
  const record = { id: 'signal', symbol: 'BTC/USDT', timestamp: T, direction: 'LONG', entry: 100, stopLoss: 90,
    takeProfit1: 110, takeProfit2: 120, takeProfit3: 130, decisionStatus: 'EXECUTABLE', outcome: 'PENDING', pnl: null };
  const result = await evaluateSignal(record);
  assert.equal(result.observationOutcome, 'WIN_TP3');
  assert.equal(result.outcome, 'PENDING');
  assert.equal(result.pnl, null);
  assert.equal(result.opportunityAudit.realizedPnlR, null);
  assert.equal(result.windowEvaluations['72h'].mature, false);
  assert.equal(runtime.io.fetches, 1);
});

test('execution result still attaches after the observational audit has finished', async () => {
  const record = { id: 'one', signalId: 'signal', symbol: 'BTC/USDT', direction: 'LONG', marketType: 'spot',
    outcome: 'PENDING', observationOutcome: 'WIN_TP3', observationResolvedAt: 10 };
  const runtime = measurementRuntime([record]);
  const { recordTradeOutcome, getSignalMetrics } = await runtime.import('backend/src/services/signalJournal.js');
  const result = recordTradeOutcome({ signalId: 'signal', symbol: 'BTC/USDT', direction: 'LONG', marketType: 'spot',
    pnl: -2, outcome: 'SL', pnlUnit: 'USDT', pnlBasis: 'NET', pnlSource: 'TEST_FIXTURE', pnlReliable: true,
    measurementKind: 'SIMULATED_EXECUTION' });
  assert.ok(result);
  assert.equal(result.pnl, -2);
  assert.equal(result.observationOutcome, 'WIN_TP3');
  assert.equal(getSignalMetrics().summary.losses, 1);
  assert.equal(recordTradeOutcome({ signalId: 'signal', pnl: 1 }), null);
});

test('report refuses legacy profitability and never validates 300 outcomes without holdout', async () => {
  const runtime = measurementRuntime();
  const { analyzeGroups, buildMarkdownReportText } = await runtime.import('backend/src/services/periodicEvaluator.js');
  const report = analyzeGroups(Array.from({ length: 300 }, (_, index) => ({
    id: String(index), symbol: 'BTC/USDT', outcome: 'WIN_TP1', pnl: 10, mfe: 4
  })));
  assert.equal(report.overall.totalPnLR, null);
  assert.equal(report.overall.resolved, 0);
  assert.equal(report.overall.legacyOrUnverifiedResolved, 300);
  assert.equal(report.overall.verdict, 'INDETERMINADO');
  assert.equal(report.overall.validationStatus, 'INSUFFICIENT_SAMPLE');
  assert.doesNotMatch(buildMarkdownReportText('test', report), /nullR|undefinedR/);
});

test('a stale evaluation batch cannot replace a newer closed execution with PENDING', async () => {
  const runtime = measurementRuntime();
  const { mergeJournalRecordSnapshots } = await runtime.import('backend/src/services/signalJournal.js');
  const current = { id: 'one', outcome: 'SL', pnl: -2, resolvedAt: 20, pnlUnit: 'USDT',
    opportunityAudit: { convertedToExecution: true } };
  const stale = { id: 'one', outcome: 'PENDING', pnl: null, observationOutcome: 'WIN_TP1',
    observationResolvedAt: 10, opportunityAudit: { realizedPnlR: null } };
  const [merged] = mergeJournalRecordSnapshots([current], [stale], ['one']);
  assert.equal(merged.outcome, 'SL');
  assert.equal(merged.pnl, -2);
  assert.equal(merged.observationOutcome, 'WIN_TP1');
  assert.equal(merged.opportunityAudit.convertedToExecution, true);
});

test('completed observations survive journal rotation without changing execution status', async () => {
  const record = { id: 'one', symbol: 'BTC/USDT', direction: 'LONG', outcome: 'PENDING' };
  const runtime = measurementRuntime([record]);
  const { mergeJournalRecords, getSignalMetrics } = await runtime.import('backend/src/services/signalJournal.js');
  mergeJournalRecords([{ ...record, observationOutcome: 'WIN_TP1', observationResolvedAt: 10 }], { baseRecordIds: ['one'] });
  assert.equal(getSignalMetrics().history.archivedUniqueRecords, 1);
  assert.equal(getSignalMetrics().recent[0].outcome, 'PENDING');
  assert.equal(getSignalMetrics().recent[0].observationOutcome, 'WIN_TP1');
});

test('a truncated or gapped periodic candle response cannot finalize the observation', async () => {
  const T = 900000;
  const runtime = measurementRuntime([], [
    { openTime: T + 900000, open: 100, high: 200, low: 80, close: 100 }
  ], T + 73 * 3600000);
  const { evaluateSignal } = await runtime.import('backend/src/services/periodicEvaluator.js');
  const result = await evaluateSignal({ symbol: 'BTC/USDT', timestamp: T, direction: 'LONG', entry: 100,
    stopLoss: 90, takeProfit1: 110, outcome: 'PENDING' });
  assert.equal(result.observationResolvedAt, undefined);
  assert.equal(result.outcome, 'PENDING');
  assert.equal(result.opportunityAudit.dataQuality, 'INCOMPLETE_OR_UNORDERED_CANDLES');
});
