import test from 'node:test';
import assert from 'node:assert';
import { buildRejectedRecord, evaluateRejectedTrades } from '../backtest/rejectedTradesAnalyzer.js';

function candle(openTime, open, high, low, close) {
  return { openTime, open, high, low, close, volume: 1 };
}

test('rejected trades auditor reads replay market candles nested by timeframe', () => {
  const rejected = [{
    timestampMs: 1000,
    symbol: 'BTC/USDT',
    sideCandidate: 'LONG',
    wouldHaveWon: false,
    wouldHaveLost: false,
    wasCorrectBlock: null,
    frozenPlan: { entry: 100, stopLoss: 99, takeProfit: 101 }
  }];
  const markets = {
    'BTC/USDT': {
      byTimeframe: {
        '5m': [
          candle(0, 100, 100.2, 99.8, 100),
          candle(1000, 100, 100.2, 99.8, 100),
          candle(2000, 100, 102, 99.8, 101.5)
        ]
      }
    }
  };

  const result = evaluateRejectedTrades(rejected, markets, { horizonCandles: 2, defaultRiskPct: 0.01 });

  assert.strictEqual(result[0].wouldHaveWon, true);
  assert.strictEqual(result[0].wasCorrectBlock, false);
  assert.strictEqual(result[0].evaluationStatus, 'WIN');
});

test('rejected trades auditor does not invent stop and target for a missing plan', () => {
  const rejected = [{
    timestampMs: 1000,
    symbol: 'BTC/USDT',
    sideCandidate: 'LONG',
    wouldHaveWon: false,
    wouldHaveLost: false,
    wasCorrectBlock: null
  }];

  const [result] = evaluateRejectedTrades(rejected, {});
  assert.strictEqual(result.evaluationStatus, 'NOT_EVALUABLE_MISSING_FROZEN_PLAN');
  assert.strictEqual(result.wasCorrectBlock, null);
  assert.strictEqual(result.wouldHaveWon, false);
  assert.match(result.notes, /nao inventou stop\/TP/);
});

test('rejected trades auditor keeps unresolved plans inconclusive', () => {
  const rejected = [{
    timestampMs: 1000,
    symbol: 'BTC/USDT',
    sideCandidate: 'LONG',
    wouldHaveWon: false,
    wouldHaveLost: false,
    wasCorrectBlock: null,
    frozenPlan: { entry: 100, stopLoss: 99, takeProfit: 101 }
  }];
  const markets = { 'BTC/USDT': { byTimeframe: { '5m': [
    candle(1000, 100, 100.2, 99.8, 100),
    candle(2000, 100, 100.4, 99.7, 100.1)
  ] } } };

  const [result] = evaluateRejectedTrades(rejected, markets, { horizonCandles: 2 });
  assert.strictEqual(result.evaluationStatus, 'INCONCLUSIVE');
  assert.strictEqual(result.wasCorrectBlock, null);
});

test('rejected record freezes watcher levels without inventing a plan', () => {
  const record = buildRejectedRecord({
    timestamp: 1000,
    symbol: 'BTC/USDT',
    analysis: { rawSignal: 'LONG' },
    plan: { levels: { entry: 100, stopLoss: 98, takeProfit1: 104 } }
  });

  assert.deepStrictEqual(record.frozenPlan, { entry: 100, stopLoss: 98, takeProfit: 104 });
});
