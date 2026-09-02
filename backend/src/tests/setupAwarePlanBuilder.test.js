import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifySetupPlan,
  refineSetupAwarePlan
} from '../services/analysis/setupAwarePlanBuilder.js';

function candle(index, price, drift = 0.1) {
  const open = price;
  const close = price + drift;
  return {
    time: 1_700_000_000_000 + index * 300_000,
    open,
    high: Math.max(open, close) + 0.35,
    low: Math.min(open, close) - 0.35,
    close,
    volume: 1000 + index * 10
  };
}

function makeTrendCandles(length = 40, start = 94, step = 0.15) {
  return Array.from({ length }, (_, i) => candle(i, start + i * step, 0.08));
}

test('classifySetupPlan separates continuation from reversal', () => {
  assert.equal(classifySetupPlan({
    directionalDecision: { setupType: 'CONTINUATION' },
    stages: { stage1: { bos: true, trend: 'bullish' } }
  }), 'CONTINUATION');

  assert.equal(classifySetupPlan({
    directionalDecision: { setupType: 'REVERSAL' },
    stages: { stage1: { phase: 'reversal_warning', choch: true } }
  }), 'REVERSAL');
});

test('refineSetupAwarePlan rebuilds continuation long plan with local stop and valid targets', () => {
  const klines = makeTrendCandles();
  const entry = 100;
  const result = refineSetupAwarePlan({
    signal: 'LONG',
    currentPrice: entry,
    atr: 1,
    klines,
    stages: { stage1: { trend: 'bullish', bos: true } },
    directionalDecision: { setupType: 'CONTINUATION', signal: 'LONG' },
    entryZone: { bottom: 98, top: 99, midpoint: 98.5 },
    stopZone: null,
    plan: {
      entry,
      stopLoss: null,
      takeProfit1: null,
      takeProfit2: null,
      takeProfit3: null,
      tpSource: null,
      slAnchor: 'protected_structure'
    }
  });

  assert.equal(result.valid, true);
  assert.equal(result.adjusted, true);
  assert.equal(result.setupClass, 'CONTINUATION');
  assert.ok(result.stopLoss < entry);
  assert.ok(Math.abs(entry - result.stopLoss) <= entry * 0.033);
  assert.ok(result.takeProfit1 > entry);
  assert.ok(result.riskRewardRatio >= 0.85);
  assert.equal(result.targetQuality, 'setup_aware');
});

test('refineSetupAwarePlan preserves wide continuation stop instead of cutting normal pullback noise', () => {
  const entry = 100;
  const result = refineSetupAwarePlan({
    signal: 'LONG',
    currentPrice: entry,
    atr: 1,
    klines: makeTrendCandles(),
    stages: { stage1: { trend: 'bullish', bos: true } },
    directionalDecision: { setupType: 'CONTINUATION', signal: 'LONG' },
    entryZone: { bottom: 98.4, top: 99.2, midpoint: 98.8 },
    plan: {
      entry,
      stopLoss: 94.7,
      takeProfit1: 105,
      takeProfit2: 108,
      takeProfit3: 112,
      tpSource: 'Operational Zone',
      slAnchor: 'protected_structure'
    }
  });

  assert.equal(result.valid, true);
  assert.equal(result.stopLoss, 94.7);
  assert.equal(result.adjusted, false);
  assert.equal(result.targetQuality, 'existing');
});

test('refineSetupAwarePlan rejects too-tight continuation stop and rebuilds risk', () => {
  const entry = 100;
  const result = refineSetupAwarePlan({
    signal: 'LONG',
    currentPrice: entry,
    atr: 1,
    klines: makeTrendCandles(),
    stages: { stage1: { trend: 'bullish', bos: true } },
    directionalDecision: { setupType: 'CONTINUATION', signal: 'LONG' },
    entryZone: { bottom: 99.8, top: 100.1, midpoint: 99.95 },
    plan: {
      entry,
      stopLoss: 99.6,
      takeProfit1: 101,
      takeProfit2: 102,
      takeProfit3: 103,
      tpSource: 'Operational Zone',
      slAnchor: 'too_tight_local_stop'
    }
  });

  assert.equal(result.valid, true);
  assert.notEqual(result.stopLoss, 99.6);
  assert.ok(Math.abs(entry - result.stopLoss) >= 0.70 * 0.95);
  assert.equal(result.targetQuality, 'setup_aware');
});

test('refineSetupAwarePlan uses tighter risk profile for reversal short', () => {
  const klines = makeTrendCandles(40, 104, -0.12);
  const entry = 100;
  const result = refineSetupAwarePlan({
    signal: 'SHORT',
    currentPrice: entry,
    atr: 0.8,
    klines,
    stages: { stage1: { trend: 'bearish', phase: 'reversal_warning', choch: true } },
    directionalDecision: { setupType: 'REVERSAL', signal: 'SHORT' },
    entryZone: { bottom: 100.4, top: 101.1, midpoint: 100.8 },
    plan: {
      entry,
      stopLoss: 108,
      takeProfit1: null,
      takeProfit2: null,
      takeProfit3: null,
      tpSource: null,
      slAnchor: 'protected_structure'
    }
  });

  assert.equal(result.valid, true);
  assert.equal(result.setupClass, 'REVERSAL');
  assert.ok(result.stopLoss > entry);
  assert.ok(Math.abs(result.stopLoss - entry) <= entry * 0.019);
  assert.ok(result.takeProfit1 < entry);
  assert.ok(result.riskRewardRatio >= 0.7);
});

test('refineSetupAwarePlan keeps an already valid structural plan untouched', () => {
  const entry = 100;
  const result = refineSetupAwarePlan({
    signal: 'LONG',
    currentPrice: entry,
    atr: 1,
    klines: makeTrendCandles(),
    stages: { stage1: { trend: 'bullish', phase: 'pullback' } },
    directionalDecision: { setupType: 'PULLBACK', signal: 'LONG' },
    plan: {
      entry,
      stopLoss: 98,
      takeProfit1: 104,
      takeProfit2: 106,
      takeProfit3: 108,
      tpSource: 'Operational Zone',
      slAnchor: 'swing_cluster_1h'
    }
  });

  assert.equal(result.valid, true);
  assert.equal(result.adjusted, false);
  assert.equal(result.stopLoss, 98);
  assert.equal(result.takeProfit1, 104);
  assert.equal(result.targetQuality, 'existing');
});

test('refineSetupAwarePlan rejects a setup when every technical stop is too wide', () => {
  const entry = 100;
  const distantCandles = makeTrendCandles(40, 76, 0.05);
  const result = refineSetupAwarePlan({
    signal: 'LONG',
    currentPrice: entry,
    atr: 1,
    klines: distantCandles,
    stages: { stage1: { trend: 'bullish', bos: true, protectedLow: 75 } },
    directionalDecision: { setupType: 'CONTINUATION', signal: 'LONG' },
    plan: {
      entry,
      stopLoss: null,
      takeProfit1: null,
      takeProfit2: null,
      takeProfit3: null,
      tpSource: null,
      slAnchor: 'protected_structure'
    }
  });

  assert.equal(result.valid, false);
  assert.equal(result.executionBlocker, 'STRUCTURAL_STOP_TOO_WIDE');
  assert.equal(result.stopLoss, null);
  assert.ok(result.warnings.includes('STRUCTURAL_STOP_TOO_WIDE'));
});
