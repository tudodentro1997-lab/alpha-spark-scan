import test from 'node:test';
import assert from 'node:assert';
import {
  buildSignalRecord,
  buildJournalOpportunityId,
  findTradeOutcomeRecord,
  mergeJournalMeasurementRecords,
  mergeJournalRecordSnapshots,
  normalizeJournalAssetClass,
  normalizeJournalSymbol
} from '../services/signalJournal.js';

test('trade outcome matching fails closed without a stable identity', () => {
  const records = [{
    signalId: 'signal_a',
    orderId: 'order_a',
    symbol: 'BTC/USDT',
    direction: 'LONG',
    marketType: 'spot',
    exchangeSource: 'binance',
    executionTF: '15m',
    outcome: 'PENDING'
  }];

  const match = findTradeOutcomeRecord(records, {
    symbol: 'BTC/USDT',
    direction: 'LONG',
    marketType: 'spot'
  });

  assert.strictEqual(match.index, -1);
  assert.strictEqual(match.reason, 'OUTCOME_IDENTITY_MISSING');
});

test('trade outcome matching does not cross Spot and Futures', () => {
  const records = [
    {
      signalId: 'signal_spot',
      orderId: 'shared_order',
      symbol: 'BTC/USDT',
      direction: 'LONG',
      marketType: 'spot',
      exchangeSource: 'binance',
      executionTF: '15m',
      outcome: 'PENDING'
    },
    {
      signalId: 'signal_futures',
      orderId: 'shared_order',
      symbol: 'BTC/USDT',
      direction: 'LONG',
      marketType: 'futures',
      exchangeSource: 'binance',
      executionTF: '15m',
      outcome: 'PENDING'
    }
  ];

  const match = findTradeOutcomeRecord(records, {
    orderId: 'shared_order',
    symbol: 'BTC/USDT',
    direction: 'LONG',
    marketType: 'futures',
    exchange: 'binance',
    executionTF: '15m'
  });

  assert.strictEqual(match.index, 1);
  assert.strictEqual(match.candidates, 1);
});

test('trade outcome matching rejects ambiguous stable identities', () => {
  const records = [0, 1].map(() => ({
    orderId: 'duplicate_order',
    symbol: 'ETH/USDT',
    direction: 'SHORT',
    marketType: 'futures',
    exchangeSource: 'binance',
    executionTF: '15m',
    outcome: 'PENDING'
  }));

  const match = findTradeOutcomeRecord(records, {
    orderId: 'duplicate_order',
    symbol: 'ETH/USDT',
    direction: 'SHORT',
    marketType: 'futures',
    exchange: 'binance',
    executionTF: '15m'
  });

  assert.strictEqual(match.index, -1);
  assert.strictEqual(match.reason, 'OUTCOME_IDENTITY_AMBIGUOUS');
  assert.strictEqual(match.candidates, 2);
});

test('measurement history keeps the latest outcome after the live journal rotates', () => {
  const archived = [{
    id: 'signal-1',
    timestamp: 1,
    symbol: 'BTC/USDT',
    direction: 'LONG',
    outcome: 'PENDING'
  }];
  const current = [{
    ...archived[0],
    outcome: 'WIN',
    pnl: 1.2,
    resolvedAt: 2
  }];

  const merged = mergeJournalMeasurementRecords(current, archived);

  assert.equal(merged.length, 1);
  assert.equal(merged[0].outcome, 'WIN');
  assert.equal(merged[0].pnl, 1.2);
});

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

test('signal journal preserves conflicting analytical and frozen plan directions separately', () => {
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

  assert.strictEqual(record.direction, 'SHORT');
  assert.strictEqual(record.directionEvidence.analytical, 'SHORT');
  assert.strictEqual(record.directionEvidence.operationalPlan, 'LONG');
  assert.strictEqual(record.directionEvidence.communicated, null);
  assert.strictEqual(record.directionEvidence.consistency, 'CONFLICT');
  assert.strictEqual(record.setupType, 'PULLBACK_LONG');
  assert.strictEqual(record.entry, 100);
  assert.strictEqual(record.stopLoss, 95);
  assert.strictEqual(record.takeProfit1, 110);
  assert.strictEqual(record.frozenPlan.direction, 'LONG');
  assert.ok(record.thesisId.startsWith('thesis_'));
  assert.ok(record.planId.startsWith('plan_'));
  assert.ok(record.signalId.startsWith('signal_'));
});

test('missing plan direction remains unknown instead of borrowing the analysis direction', () => {
  const record = buildSignalRecord({ symbol: 'BTC/USDT', rawSignal: 'LONG', executionPlan: {} }, { timestamp: 1000 });
  assert.equal(record.directionEvidence.analytical, 'LONG');
  assert.equal(record.directionEvidence.operationalPlan, null);
  assert.equal(record.directionEvidence.consistency, 'INDETERMINATE');
  assert.equal(record.frozenPlan.direction, null);
});

test('direction evidence preserves the actual authority source and never guesses communication', () => {
  const cases = [
    [{ rawSignal: 'LONG', executionPlan: { direction: 'LONG' } }, 'LONG', 'LONG', 'rawSignal', 'CONSISTENT'],
    [{ rawSignal: 'SHORT', executionPlan: { direction: 'SHORT' } }, 'SHORT', 'SHORT', 'rawSignal', 'CONSISTENT'],
    [{ rawSignal: 'LONG', executionPlan: { direction: 'SHORT' } }, 'LONG', 'SHORT', 'rawSignal', 'CONFLICT'],
    [{ rawSignal: 'SHORT', executionPlan: { direction: 'LONG' } }, 'SHORT', 'LONG', 'rawSignal', 'CONFLICT'],
    [{ rawSignal: 'NO_TRADE', executionPlan: { direction: 'LONG' } }, null, 'LONG', 'rawSignal', 'INDETERMINATE'],
    [{ rawSignal: 'LONG', executionPlan: { direction: 'NO_TRADE' } }, 'LONG', null, 'rawSignal', 'INDETERMINATE'],
    [{ signal: 'SHORT' }, 'SHORT', null, 'signal', 'INDETERMINATE'],
    [{ finalExecutionDecision: { direction: 'LONG' }, signal: 'SHORT' }, 'LONG', null, 'finalExecutionDecision.direction', 'INDETERMINATE'],
    [{ executionPlan: { direction: 'SHORT' } }, null, 'SHORT', null, 'INDETERMINATE'],
    [{}, null, null, null, 'INDETERMINATE']
  ];
  for (const [input, analytical, operationalPlan, analyticalSource, consistency] of cases) {
    const record = buildSignalRecord({ symbol: 'BTC/USDT', ...input }, { timestamp: 1000 });
    assert.deepEqual(record.directionEvidence, { version: 'journal-direction-evidence-v1', analytical,
      analyticalSource, operationalPlan, communicated: null, consistency });
    assert.equal(record.frozenPlan.direction, operationalPlan);
    assert.deepEqual(JSON.parse(JSON.stringify(record.directionEvidence)), record.directionEvidence);
  }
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
