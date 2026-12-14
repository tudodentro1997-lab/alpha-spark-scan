import test from 'node:test';
import assert from 'node:assert';
import {
  buildHybridTriggerDecision,
  detectMicroReversalTrigger,
  detectRegimeMicroTrigger
} from '../services/scanner/hybridTrigger.js';

const makeOneMinuteCandles = () => ([
  { open: 100.0, high: 100.2, low: 99.9, close: 100.1, volume: 100 },
  { open: 100.1, high: 100.3, low: 99.95, close: 100.15, volume: 105 },
  { open: 100.15, high: 100.25, low: 99.92, close: 100.05, volume: 98 },
  { open: 100.05, high: 100.2, low: 99.91, close: 100.0, volume: 102 },
  { open: 100.0, high: 100.18, low: 99.93, close: 100.04, volume: 101 },
  { open: 100.04, high: 100.17, low: 99.94, close: 99.98, volume: 99 },
  { open: 99.98, high: 100.1, low: 99.9, close: 100.02, volume: 96 },
  { open: 100.02, high: 100.12, low: 99.88, close: 99.96, volume: 100 },
  { open: 99.96, high: 100.08, low: 99.89, close: 99.94, volume: 97 },
  { open: 99.94, high: 100.05, low: 99.70, close: 99.98, volume: 155 },
  { open: 99.98, high: 100.35, low: 99.96, close: 100.31, volume: 180 },
  { open: 100.31, high: 100.34, low: 100.2, close: 100.25, volume: 120 },
]);

const makeTrendContinuationCandles = () => {
  const candles = [];
  let price = 100;
  for (let i = 0; i < 14; i += 1) {
    const open = price;
    const close = price * 1.0006;
    candles.push({ open, high: close * 1.001, low: open * 0.9995, close, volume: 100 + i });
    price = close;
  }
  candles.push({
    open: price,
    high: price * 1.007,
    low: price * 0.999,
    close: price * 1.006,
    volume: 175
  });
  candles.push({
    open: price * 1.006,
    high: price * 1.007,
    low: price * 1.005,
    close: price * 1.0065,
    volume: 80
  });
  return candles;
};

test('detectMicroReversalTrigger confirms a 1m bullish sweep/reclaim', () => {
  const trigger = detectMicroReversalTrigger(makeOneMinuteCandles(), 'LONG');

  assert.strictEqual(trigger.available, true);
  assert.strictEqual(trigger.confirmed, true);
  assert.ok(trigger.score >= 55);
  assert.match(trigger.reasons.join(','), /reclaim|sweep/);
});

test('detectMicroReversalTrigger rejects a simple reclaim without prior sweep', () => {
  const candles = makeOneMinuteCandles().map(kline => ({ ...kline }));
  candles[9] = { ...candles[9], low: 99.9 };

  const trigger = detectMicroReversalTrigger(candles, 'LONG');

  assert.strictEqual(trigger.available, true);
  assert.strictEqual(trigger.confirmed, false);
});

test('detectRegimeMicroTrigger confirms trend continuation only with closed-candle displacement and value hold', () => {
  const trigger = detectRegimeMicroTrigger(makeTrendContinuationCandles(), 'LONG', {
    result: {
      marketRegime: {
        dominantRegime: 'TREND',
        executionPolicy: { suggestedRouter: 'continuation_trigger' }
      }
    }
  });

  assert.strictEqual(trigger.regime, 'TREND');
  assert.strictEqual(trigger.available, true);
  assert.strictEqual(trigger.confirmed, true);
  assert.match(trigger.reasons.join(','), /micro_continuation_confirmed|vwap_ema_hold|micro_bos/);
});

test('detectRegimeMicroTrigger rejects noisy 1m continuation without displacement or flow', () => {
  const candles = makeTrendContinuationCandles();
  candles[candles.length - 2] = {
    ...candles[candles.length - 2],
    high: candles[candles.length - 3].high * 1.0002,
    close: candles[candles.length - 3].close * 1.0001,
    volume: 90
  };

  const trigger = detectRegimeMicroTrigger(candles, 'LONG', {
    result: {
      marketRegime: {
        dominantRegime: 'TREND',
        executionPolicy: { suggestedRouter: 'continuation_trigger' }
      }
    }
  });

  assert.strictEqual(trigger.regime, 'TREND');
  assert.strictEqual(trigger.available, true);
  assert.strictEqual(trigger.confirmed, false);
});

test('buildHybridTriggerDecision blocks watcher phase from executing', () => {
  const decision = buildHybridTriggerDecision({
    rawSignal: 'LONG',
    isExecutable: true,
    confidenceScore: 90,
    executionQuality: { timingScore: 75 },
    scoreComponents: { flowConfirmation: 70 },
    multiTimeframeComposite: { agreement: 'aligned', opposingPct: 0, timeframes: [] },
    smartMoneyData: { chochDetected: true }
  }, { signal: 'LONG' }, {
    phase: 'watcher',
    alphaEntryScore: 85,
    microTrigger: { available: true, confirmed: true, score: 80, reason: 'micro_ok' }
  });

  assert.strictEqual(decision.allowed, false);
  assert.strictEqual(decision.reason, 'SETUP_WATCHER_ONLY_WAITING_TRIGGER_ENGINE');
});

test('buildHybridTriggerDecision blocks microstructure-only bounce without 1m sweep/reclaim', () => {
  const decision = buildHybridTriggerDecision({
    rawSignal: 'LONG',
    isExecutable: true,
    confidenceScore: 92,
    executionQuality: { timingScore: 76 },
    scoreComponents: { flowConfirmation: 72 },
    executionBlockers: [],
    multiTimeframeComposite: {
      agreement: 'aligned',
      opposingPct: 0,
      timeframes: [
        { timeframe: '5m', direction: 'LONG', structure: { choch: true } },
        { timeframe: '15m', direction: 'LONG', structure: {} }
      ]
    },
    smartMoneyData: { chochDetected: true, bosDetected: true }
  }, { signal: 'LONG' }, {
    phase: 'trigger',
    alphaEntryScore: 85,
    microTrigger: { available: false, confirmed: false, score: 0, reason: 'MICRO_DATA_UNAVAILABLE' }
  });

  assert.strictEqual(decision.allowed, false);
  assert.strictEqual(decision.reason, 'ONE_MINUTE_SWEEP_RECLAIM_REQUIRED');
  assert.strictEqual(decision.checks.microConfirmed, false);
});

test('buildHybridTriggerDecision allows trend continuation without forcing 1m sweep', () => {
  const decision = buildHybridTriggerDecision({
    rawSignal: 'LONG',
    isExecutable: true,
    confidenceScore: 91,
    executionQuality: { timingScore: 72 },
    scoreComponents: { flowConfirmation: 58 },
    executionBlockers: [],
    multiTimeframeComposite: {
      agreement: 'aligned',
      opposingPct: 0,
      timeframes: [
        { timeframe: '5m', direction: 'LONG', structure: { bos: true } },
        { timeframe: '15m', direction: 'LONG', structure: {} }
      ]
    },
    smartMoneyData: { bosDetected: true },
    marketRegime: {
      dominantRegime: 'TREND',
      executionPolicy: { suggestedRouter: 'continuation_trigger' },
      modules: {
        trend: {
          filters: [
            { name: 'healthy_pullback_or_impulse', passed: true },
            { name: 'bos_confirmed', passed: true },
            { name: 'ema_stack', passed: true }
          ]
        }
      }
    }
  }, { signal: 'LONG' }, {
    phase: 'trigger',
    alphaEntryScore: 85,
    microTrigger: { available: false, confirmed: false, score: 0, reason: 'MICRO_DATA_UNAVAILABLE' }
  });

  assert.strictEqual(decision.allowed, true);
  assert.strictEqual(decision.executionMode, 'FULL');
  assert.strictEqual(decision.checks.dominantRegime, 'TREND');
  assert.strictEqual(decision.checks.microConfirmed, false);
});

test('buildHybridTriggerDecision allows SHORT in admin futures flow', () => {
  const decision = buildHybridTriggerDecision({
    rawSignal: 'SHORT',
    marketType: 'futures',
    isExecutable: true,
    confidenceScore: 91,
    executionQuality: { timingScore: 72 },
    scoreComponents: { flowConfirmation: 58 },
    executionBlockers: [],
    multiTimeframeComposite: {
      agreement: 'aligned',
      opposingPct: 0,
      timeframes: [
        { timeframe: '5m', direction: 'SHORT', structure: { bos: true } },
        { timeframe: '15m', direction: 'SHORT', structure: {} }
      ]
    },
    smartMoneyData: { bosDetected: true },
    marketRegime: {
      dominantRegime: 'TREND',
      executionPolicy: { suggestedRouter: 'continuation_trigger' },
      modules: {
        trend: {
          filters: [
            { name: 'healthy_pullback_or_impulse', passed: true },
            { name: 'bos_confirmed', passed: true },
            { name: 'ema_stack', passed: true }
          ]
        }
      }
    }
  }, { signal: 'SHORT', marketType: 'futures' }, {
    phase: 'trigger',
    marketType: 'futures',
    alphaEntryScore: 85,
    microTrigger: { available: false, confirmed: false, score: 0, reason: 'MICRO_DATA_UNAVAILABLE' }
  });

  assert.strictEqual(decision.marketType, 'futures');
  assert.strictEqual(decision.allowed, true);
  assert.strictEqual(decision.executionMode, 'FULL');
  assert.notStrictEqual(decision.reason, 'SPOT_MODE_LONG_ONLY');
});

test('buildHybridTriggerDecision blocks SHORT only in public spot flow', () => {
  const decision = buildHybridTriggerDecision({
    rawSignal: 'SHORT',
    marketType: 'spot',
    isExecutable: true,
    confidenceScore: 91,
    executionQuality: { timingScore: 72 },
    scoreComponents: { flowConfirmation: 58 },
    executionBlockers: [],
    multiTimeframeComposite: {
      agreement: 'aligned',
      opposingPct: 0,
      timeframes: [
        { timeframe: '5m', direction: 'SHORT', structure: { bos: true } },
        { timeframe: '15m', direction: 'SHORT', structure: {} }
      ]
    },
    smartMoneyData: { bosDetected: true },
    marketRegime: {
      dominantRegime: 'TREND',
      executionPolicy: { suggestedRouter: 'continuation_trigger' },
      modules: {
        trend: {
          filters: [
            { name: 'healthy_pullback_or_impulse', passed: true },
            { name: 'bos_confirmed', passed: true },
            { name: 'ema_stack', passed: true }
          ]
        }
      }
    }
  }, { signal: 'SHORT', marketType: 'spot' }, {
    phase: 'trigger',
    marketType: 'spot',
    alphaEntryScore: 85,
    microTrigger: { available: false, confirmed: false, score: 0, reason: 'MICRO_DATA_UNAVAILABLE' }
  });

  assert.strictEqual(decision.marketType, 'spot');
  assert.strictEqual(decision.allowed, false);
  assert.strictEqual(decision.reason, 'SPOT_MODE_LONG_ONLY');
  assert.strictEqual(decision.checks.spotLongOnly, true);
});

test('buildHybridTriggerDecision keeps reversal strict without sweep/reclaim', () => {
  const decision = buildHybridTriggerDecision({
    rawSignal: 'LONG',
    isExecutable: true,
    confidenceScore: 92,
    executionQuality: { timingScore: 76 },
    scoreComponents: { flowConfirmation: 72 },
    executionBlockers: [],
    multiTimeframeComposite: {
      agreement: 'aligned',
      opposingPct: 0,
      timeframes: [
        { timeframe: '5m', direction: 'LONG', structure: { choch: true } },
        { timeframe: '15m', direction: 'LONG', structure: {} }
      ]
    },
    smartMoneyData: { chochDetected: true },
    marketRegime: {
      dominantRegime: 'REVERSAL',
      executionPolicy: { suggestedRouter: 'reversal_sweep_reclaim_trigger' },
      modules: {
        reversal: {
          filters: [
            { name: 'choch', passed: true },
            { name: 'liquidity_sweep', passed: true }
          ]
        }
      }
    }
  }, { signal: 'LONG' }, {
    phase: 'trigger',
    alphaEntryScore: 85,
    microTrigger: { available: false, confirmed: false, score: 0, reason: 'MICRO_DATA_UNAVAILABLE' }
  });

  assert.strictEqual(decision.allowed, false);
  assert.strictEqual(decision.reason, 'REVERSAL_SWEEP_RECLAIM_REQUIRED');
  assert.strictEqual(decision.checks.dominantRegime, 'REVERSAL');
});

test('buildHybridTriggerDecision blocks dirty timing even with micro confirmation', () => {
  const decision = buildHybridTriggerDecision({
    rawSignal: 'LONG',
    isExecutable: true,
    confidenceScore: 90,
    executionQuality: { timingScore: 55 },
    scoreComponents: { flowConfirmation: 70 },
    executionBlockers: [],
    multiTimeframeComposite: {
      agreement: 'aligned',
      opposingPct: 0,
      timeframes: [
        { timeframe: '5m', direction: 'LONG', structure: { choch: true } },
        { timeframe: '15m', direction: 'LONG', structure: {} }
      ]
    },
    smartMoneyData: { chochDetected: true }
  }, { signal: 'LONG' }, {
    phase: 'trigger',
    alphaEntryScore: 85,
    microTrigger: { available: true, confirmed: true, score: 85, reason: 'one_minute_sweep_reclaim_confirmed' }
  });

  assert.strictEqual(decision.allowed, false);
  assert.strictEqual(decision.reason, 'TIMING_NOT_CLEAN_ENOUGH_FOR_REVERSAL');
});

test('buildHybridTriggerDecision allows scout trigger when full execution is not ready', () => {
  const decision = buildHybridTriggerDecision({
    rawSignal: 'LONG',
    isExecutable: false,
    signalStage: 'ENTRY',
    confidenceScore: 68,
    executionQuality: { timingScore: 64 },
    scoreComponents: { flowConfirmation: 56 },
    executionBlockers: [],
    multiTimeframeComposite: {
      agreement: 'aligned',
      opposingPct: 0,
      timeframes: [
        { timeframe: '5m', direction: 'LONG', structure: { choch: true } },
        { timeframe: '15m', direction: 'LONG', structure: {} }
      ]
    },
    smartMoneyData: { chochDetected: true }
  }, { signal: 'LONG' }, {
    phase: 'trigger',
    alphaEntryScore: 85,
    executionPlan: {
      readyToExecute: false,
      scoutReady: true,
      executionMode: 'SCOUT',
      positionSizeMultiplier: 0.3,
      scout: { ready: true, blockers: [] }
    },
    microTrigger: { available: true, confirmed: true, score: 80, reason: 'micro_ok' }
  });

  assert.strictEqual(decision.allowed, true);
  assert.strictEqual(decision.executionMode, 'SCOUT');
  assert.strictEqual(decision.positionSizeMultiplier, 0.3);
  assert.ok(decision.triggerScore >= 55);
});

test('detectRegimeMicroTrigger preserves the latest candle when replay input is already closed', () => {
  const candles = Array.from({ length: 15 }, (_, index) => ({
    open: 100,
    high: index === 14 ? 103 : 101,
    low: 99.5,
    close: index === 14 ? 102.8 : 100.2,
    volume: index === 14 ? 300 : 100
  }));
  const result = detectRegimeMicroTrigger(candles, 'LONG', {
    regime: 'TREND',
    inputContract: 'CLOSED_ONLY'
  });

  assert.strictEqual(result.references.lastClose, 102.8);
});

test('buildHybridTriggerDecision exposes the real scout blocker separately from the full blocker', () => {
  const decision = buildHybridTriggerDecision({
    symbol: 'BTC/USDT',
    rawSignal: 'LONG',
    isExecutable: false,
    confidenceScore: 68,
    executionQuality: { timingScore: 70 },
    scoreComponents: { flowConfirmation: 0 },
    executionBlockers: [],
    multiTimeframeComposite: {
      agreement: 'aligned',
      opposingPct: 0,
      timeframes: [{ timeframe: '15m', direction: 'LONG', structure: {} }]
    },
    marketRegime: { dominantRegime: 'TREND' }
  }, { signal: 'LONG' }, {
    phase: 'trigger',
    executionPlan: {
      readyToExecute: false,
      scoutReady: true,
      executionMode: 'SCOUT',
      scout: { ready: true, blockers: [] }
    },
    microTrigger: { available: true, confirmed: true, score: 80, reason: 'micro_ok' }
  });

  assert.strictEqual(decision.allowed, false);
  assert.strictEqual(decision.fullBlockReason, 'EXECUTION_ENGINE_NOT_READY');
  assert.strictEqual(decision.scoutBlockReason, 'BTC_FLOW_CONFIRMATION_REQUIRED_55');
  assert.strictEqual(decision.reason, 'EXECUTION_ENGINE_NOT_READY');
});

test('buildHybridTriggerDecision allows breakout scout when retest is missing but momentum is strong', () => {
  const decision = buildHybridTriggerDecision({
    rawSignal: 'LONG',
    isExecutable: false,
    signalStage: 'ENTRY',
    confidenceScore: 72,
    executionQuality: { timingScore: 62 },
    scoreComponents: { flowConfirmation: 68 },
    executionBlockers: ['BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED'],
    multiTimeframeComposite: {
      agreement: 'aligned',
      opposingPct: 0,
      timeframes: [
        { timeframe: '5m', direction: 'LONG', structure: { bos: true } },
        { timeframe: '15m', direction: 'LONG', structure: {} }
      ]
    },
    smartMoneyData: { bosDetected: true },
    marketRegime: {
      dominantRegime: 'BREAKOUT',
      executionPolicy: { suggestedRouter: 'breakout_retest_trigger' },
      modules: {
        breakout: {
          filters: [
            { name: 'structure_break', passed: true },
            { name: 'body_acceptance_outside_range', passed: true },
            { name: 'relative_volume', passed: true },
            { name: 'impulsive_candle', passed: true },
            { name: 'retest_confirmed', passed: false }
          ]
        }
      }
    }
  }, { signal: 'LONG' }, {
    phase: 'trigger',
    alphaEntryScore: 85,
    executionPlan: {
      readyToExecute: false,
      scoutReady: true,
      executionMode: 'SCOUT',
      positionSizeMultiplier: 0.3,
      scout: { ready: true, minScore: 65, blockers: [] }
    },
    microTrigger: { available: false, confirmed: false, score: 0, reason: 'MICRO_DATA_UNAVAILABLE' }
  });

  assert.strictEqual(decision.allowed, true);
  assert.strictEqual(decision.executionMode, 'SCOUT');
  assert.strictEqual(decision.checks.dominantRegime, 'BREAKOUT');
  assert.strictEqual(decision.positionSizeMultiplier, 0.3);
});

test('buildHybridTriggerDecision allows micro scout continuation with soft blockers', () => {
  const decision = buildHybridTriggerDecision({
    rawSignal: 'LONG',
    isExecutable: false,
    signalStage: 'GUARD_BLOCKED',
    confidenceScore: 58,
    executionQuality: { timingScore: 58 },
    scoreComponents: { flowConfirmation: 54 },
    executionBlockers: ['TARGET_ZONE_RR_TOO_LOW'],
    multiTimeframeComposite: {
      agreement: 'mixed',
      opposingPct: 30,
      timeframes: [
        { timeframe: '5m', direction: 'LONG', structure: { bos: true } },
        { timeframe: '15m', direction: 'LONG', structure: {} }
      ]
    },
    smartMoneyData: { bosDetected: true },
    marketRegime: {
      dominantRegime: 'TREND',
      executionPolicy: { suggestedRouter: 'continuation_trigger' },
      modules: {
        trend: {
          filters: [
            { name: 'healthy_pullback_or_impulse', passed: true },
            { name: 'bos_confirmed', passed: true },
            { name: 'ema_stack', passed: true }
          ]
        }
      }
    }
  }, { signal: 'LONG' }, {
    phase: 'trigger',
    alphaEntryScore: 85,
    executionPlan: {
      readyToExecute: false,
      scoutReady: true,
      executionMode: 'SCOUT',
      positionSizeMultiplier: 0.15,
      scout: {
        ready: true,
        tier: 'MICRO',
        minScore: 55,
        sizeMultiplier: 0.15,
        allowMathematicalTarget: true,
        blockers: []
      }
    },
    microTrigger: { available: false, confirmed: false, score: 0, reason: 'MICRO_DATA_UNAVAILABLE' }
  });

  assert.strictEqual(decision.allowed, true);
  assert.strictEqual(decision.executionMode, 'SCOUT');
  assert.strictEqual(decision.positionSizeMultiplier, 0.15);
  assert.strictEqual(decision.checks.dominantRegime, 'TREND');
});

test('buildHybridTriggerDecision allows only executable trigger with micro confirmation', () => {
  const decision = buildHybridTriggerDecision({
    rawSignal: 'LONG',
    isExecutable: true,
    confidenceScore: 88,
    executionQuality: { timingScore: 72 },
    scoreComponents: { flowConfirmation: 68 },
    executionBlockers: [],
    multiTimeframeComposite: {
      agreement: 'mixed',
      opposingPct: 20,
      timeframes: [
        { timeframe: '5m', direction: 'LONG', structure: { choch: true } },
        { timeframe: '15m', direction: 'LONG', structure: {} }
      ]
    },
    smartMoneyData: { chochDetected: true }
  }, { signal: 'LONG' }, {
    phase: 'trigger',
    alphaEntryScore: 85,
    microTrigger: { available: true, confirmed: true, score: 80, reason: 'micro_ok' }
  });

  assert.strictEqual(decision.allowed, true);
  assert.ok(decision.triggerScore >= 70);
});
