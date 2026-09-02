import test from 'node:test';
import assert from 'node:assert';
import {
  buildSignalRecord,
  buildJournalOpportunityId,
  mergeJournalRecordSnapshots,
  normalizeJournalAssetClass,
  normalizeJournalSymbol
} from '../services/signalJournal.js';

test('signal journal keeps one opportunity id across snapshots of the same detection window', () => {
  const base = {
    symbol: 'BTC/USDT',
    marketType: 'futures',
    rawSignal: 'LONG',
    executionTF: '15m',
    setupType: 'PULLBACK_LONG',
    entryPrice: 100,
    executionPlan: { route: { key: 'TREND' }, levels: { entry: 100 } }
  };

  const first = buildSignalRecord(base, { timestamp: Date.parse('2026-08-19T12:00:00Z'), source: 'radar' });
  const second = buildSignalRecord({ ...base, analysisPrice: 101 }, {
    timestamp: Date.parse('2026-08-19T12:05:00Z'),
    source: 'radar'
  });

  assert.equal(first.opportunityId, second.opportunityId);
  assert.notEqual(first.snapshotId, second.snapshotId);
  assert.equal(first.thesisId, second.thesisId);
});

test('signal journal honors an explicit opportunity id from Radar', () => {
  const opportunityId = buildJournalOpportunityId({
    symbol: 'ETH/USDT',
    marketType: 'spot',
    rawSignal: 'LONG',
    opportunityId: 'radar_opportunity_123'
  });

  assert.equal(opportunityId, 'radar_opportunity_123');
});

test('signal journal tolerates a small key-level drift inside the same opportunity window', () => {
  const common = {
    symbol: 'SOL/USDT',
    marketType: 'futures',
    rawSignal: 'LONG',
    executionTF: '15m',
    setupType: 'PULLBACK_LONG'
  };
  const first = buildJournalOpportunityId({
    ...common,
    executionPlan: { route: { key: 'TREND' }, levels: { entry: 100 } }
  }, { timestamp: Date.parse('2026-08-19T12:00:00Z') });
  const second = buildJournalOpportunityId({
    ...common,
    executionPlan: { route: { key: 'TREND' }, levels: { entry: 100.3 } }
  }, { timestamp: Date.parse('2026-08-19T12:05:00Z') });

  assert.equal(first, second);
});

test('signal journal normalizes crypto without rewriting traditional markets as USDT pairs', () => {
  assert.strictEqual(normalizeJournalSymbol('BTCUSDT', { marketType: 'spot' }), 'BTC/USDT');
  assert.strictEqual(normalizeJournalSymbol('NVDA', { marketType: 'stock' }), 'NVDA');
  assert.strictEqual(normalizeJournalSymbol('EURJPY=X', { marketType: 'forex' }), 'EURJPY=X');
  assert.strictEqual(normalizeJournalSymbol('GC=F', { assetClass: 'commodity' }), 'GC=F');
  assert.strictEqual(normalizeJournalAssetClass({ marketType: 'futures' }), 'crypto');
});

test('signal journal persists the normalized asset class with the original market identity', () => {
  const record = buildSignalRecord({
    symbol: 'BBDC4.SA',
    marketType: 'stock',
    rawSignal: 'LONG',
    analysisPrice: 12.34
  }, { timestamp: 1000, source: 'manual_analysis' });

  assert.strictEqual(record.symbol, 'BBDC4.SA');
  assert.strictEqual(record.marketType, 'stock');
  assert.strictEqual(record.assetClass, 'stock');
});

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
