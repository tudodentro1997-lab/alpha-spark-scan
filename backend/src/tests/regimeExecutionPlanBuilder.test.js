import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRegimeExecutionPlanToSignal,
  buildRegimeExecutionPlan
} from '../services/scanner/regimeExecutionPlanBuilder.js';

function candle(index, price, drift = 0.2) {
  const open = price;
  const close = price + drift;
  return {
    open,
    high: Math.max(open, close) + 0.4,
    low: Math.min(open, close) - 0.4,
    close,
    volume: 1000 + index * 20
  };
}

function trendCandles(length = 30, start = 96, step = 0.12) {
  return Array.from({ length }, (_, index) => candle(index, start + index * step, 0.08));
}

test('buildRegimeExecutionPlan creates a protected trend scout plan when analysis is still NO_TRADE', () => {
  const plan = buildRegimeExecutionPlan({
    analysis: {
      rawSignal: 'NO_TRADE',
      analysisPrice: 100,
      marketRegime: { dominantRegime: 'TREND' },
      earlyMove: { direction: 'LONG', score: 88, shouldWatch: true }
    },
    executionPlan: {
      direction: 'LONG',
      levels: { currentPrice: 100, invalidation: 98.6 },
      route: { key: 'TREND' }
    },
    hybridTrigger: { signal: 'LONG', executionMode: 'SCOUT', checks: { dominantRegime: 'TREND' } },
    klines5m: trendCandles()
  });

  assert.equal(plan.valid, true);
  assert.equal(plan.signal, 'LONG');
  assert.equal(plan.route, 'TREND');
  assert.ok(plan.stopLoss < plan.entry);
  assert.ok(plan.takeProfit1 > plan.entry);
  assert.ok(plan.riskReward >= 0.8);
});

test('applyRegimeExecutionPlanToSignal turns an approved hybrid scout into an executable signal', () => {
  const patched = applyRegimeExecutionPlanToSignal({
    analysis: {
      symbol: 'BTC/USDT',
      signal: 'Aguardar',
      rawSignal: 'NO_TRADE',
      analysisPrice: 100,
      confidenceScore: 54,
      tradeStrategy: { takeProfit: 0, stopLoss: 0 },
      marketRegime: { dominantRegime: 'BREAKOUT' }
    },
    executionPlan: {
      direction: 'SHORT',
      levels: { currentPrice: 100, invalidation: 101.2 },
      scout: { ready: true },
      route: { key: 'BREAKOUT' }
    },
    hybridTrigger: { signal: 'SHORT', executionMode: 'SCOUT', scoutReady: true, checks: { dominantRegime: 'BREAKOUT' } },
    klines5m: trendCandles(30, 102, -0.12)
  });

  assert.equal(patched.applied, true);
  assert.equal(patched.signal.rawSignal, 'SHORT');
  assert.equal(patched.signal.signal, 'SHORT');
  assert.ok(patched.signal.tradeStrategy.stopLoss > patched.signal.entryPrice);
  assert.ok(patched.signal.tradeStrategy.takeProfit < patched.signal.entryPrice);
  assert.equal(patched.signal.tradeStrategy.tpSource, 'Regime Execution Plan');
});

test('applyRegimeExecutionPlanToSignal records an explicit scout target override without hiding the original blocker', () => {
  const patched = applyRegimeExecutionPlanToSignal({
    analysis: {
      symbol: 'BTC/USDT',
      rawSignal: 'LONG',
      analysisPrice: 100,
      reason: 'TP1_MATHEMATICAL_NOT_EXECUTABLE',
      executionBlockers: ['TP1_MATHEMATICAL_NOT_EXECUTABLE'],
      tradeStrategy: { takeProfit: 103, stopLoss: 98, hasStructuralTarget: false },
      marketRegime: { dominantRegime: 'TREND' }
    },
    executionPlan: {
      direction: 'LONG',
      executionMode: 'SCOUT',
      levels: { currentPrice: 100, invalidation: 98.6 },
      scout: { ready: true, allowMathematicalTarget: true },
      route: { key: 'TREND' }
    },
    hybridTrigger: { signal: 'LONG', executionMode: 'SCOUT', scoutReady: true },
    klines5m: trendCandles()
  });

  assert.equal(patched.applied, true);
  assert.equal(patched.signal.reason, 'SCOUT_REGIME_TARGET_PLAN');
  assert.equal(patched.signal.executionOverride.originalReason, 'TP1_MATHEMATICAL_NOT_EXECUTABLE');
  assert.deepEqual(patched.signal.executionOverride.originalExecutionBlockers, ['TP1_MATHEMATICAL_NOT_EXECUTABLE']);
  assert.ok(patched.signal.executionBlockers.includes('TP1_MATHEMATICAL_NOT_EXECUTABLE'));
});

test('buildRegimeExecutionPlan refuses a stop that is too close for trend continuation', () => {
  const plan = buildRegimeExecutionPlan({
    analysis: {
      rawSignal: 'LONG',
      analysisPrice: 100,
      atr: 1,
      marketRegime: { dominantRegime: 'TREND' },
      tradeStrategy: { stopLoss: 99.55, takeProfit: 101 }
    },
    executionPlan: {
      direction: 'LONG',
      levels: { currentPrice: 100, invalidation: 99.55 },
      route: { key: 'TREND' }
    },
    hybridTrigger: { signal: 'LONG', executionMode: 'SCOUT', checks: { dominantRegime: 'TREND' } },
    klines5m: trendCandles()
  });

  assert.equal(plan.valid, true);
  assert.notEqual(plan.stopLoss, 99.55);
  assert.ok(Math.abs(plan.entry - plan.stopLoss) >= 0.75 * 0.95);
});

test('buildRegimeExecutionPlan refuses missing direction', () => {
  const plan = buildRegimeExecutionPlan({
    analysis: { rawSignal: 'NO_TRADE', analysisPrice: 100 },
    executionPlan: { direction: 'NO_TRADE' },
    klines5m: trendCandles()
  });

  assert.equal(plan.valid, false);
  assert.equal(plan.reason, 'NO_EXECUTABLE_DIRECTION_OR_ENTRY');
});
