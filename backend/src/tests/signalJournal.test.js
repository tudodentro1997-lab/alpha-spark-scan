import test from 'node:test';
import assert from 'node:assert';
import { buildSignalRecord, mergeJournalRecordSnapshots } from '../services/signalJournal.js';

test('signal journal records first detected price and route score separately from generic score', () => {
  const record = buildSignalRecord({
    symbol: 'BILL/USDT:USDT',
    rawSignal: 'LONG',
    analysisPrice: 0.082,
    entryPrice: 0.082,
    confidenceScore: 15,
    score100: 64,
    genericScore: 15,
    executionPlan: {
      state: 'SCOUT_CANDIDATE',
      route: { key: 'TREND', label: 'Continuacao de tendencia' },
      routeEvidence: { opportunityScore: 64 }
    },
    marketRegime: { dominantRegime: 'TREND', action: 'LONG_CONTINUATION' },
    tradeStrategy: { stopLoss: 0.079, takeProfit: 0.088 }
  }, { timestamp: 1000, source: 'radar_first_detection' });

  assert.strictEqual(record.score, 64);
  assert.strictEqual(record.genericScore, 15);
  assert.strictEqual(record.routeScore, 64);
  assert.strictEqual(record.routeKey, 'TREND');
  assert.strictEqual(record.opportunityAudit.firstSeenPrice, 0.082);
  assert.strictEqual(record.opportunityAudit.tracked, true);
});

test('signal journal freezes the execution plan and keeps plan direction authoritative', () => {
  const record = buildSignalRecord({
    symbol: 'BTC/USDT',
    marketType: 'futures',
    rawSignal: 'SHORT',
    score100: 81,
    executionTF: '15m',
    executionPlan: {
      createdAt: '2026-06-18T12:00:00.000Z',
      direction: 'LONG',
      route: { key: 'TREND' },
      thesis: { setupType: 'PULLBACK_LONG' },
      levels: { entry: 100, stopLoss: 95, takeProfit1: 110, takeProfit2: 115 }
    },
    tradeStrategy: { stopLoss: 80, takeProfit: 130 }
  }, { timestamp: 1000, source: 'radar_watcher' });

  assert.strictEqual(record.direction, 'LONG');
  assert.strictEqual(record.setupType, 'PULLBACK_LONG');
  assert.strictEqual(record.entry, 100);
  assert.strictEqual(record.stopLoss, 95);
  assert.strictEqual(record.takeProfit1, 110);
  assert.strictEqual(record.frozenPlan.direction, 'LONG');
  assert.ok(record.thesisId.startsWith('thesis_'));
  assert.ok(record.planId.startsWith('plan_'));
  assert.ok(record.signalId.startsWith('signal_'));
});

test('journal merge preserves events appended while the evaluator batch was running', () => {
  const base = [{ id: 'old', outcome: 'PENDING' }];
  const evaluatorSnapshot = [{ id: 'old', outcome: 'LOSS_SL' }];
  const current = [...base, { id: 'new', outcome: 'PENDING' }];

  const merged = mergeJournalRecordSnapshots(current, evaluatorSnapshot, ['old']);

  assert.deepStrictEqual(merged, [
    { id: 'old', outcome: 'LOSS_SL' },
    { id: 'new', outcome: 'PENDING' }
  ]);
});
