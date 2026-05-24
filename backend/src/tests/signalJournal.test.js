import test from 'node:test';
import assert from 'node:assert';
import { buildSignalRecord } from '../services/signalJournal.js';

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
