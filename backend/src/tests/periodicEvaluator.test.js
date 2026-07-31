import test from 'node:test';
import assert from 'node:assert';
import {
  analyzeGroups,
  filterClosedFutureCandles,
  getCandlesClosedInsideWindow,
  getCandleCloseTime,
  isOperationalSignalOutcomeEligible
} from '../services/periodicEvaluator.js';
import { classifyFrozenPlanResult, classifyTradeType, evaluateFrozenPlan, mapRouteToGroup } from '../services/sharedEvaluator.js';

test('periodic evaluator excludes the open 15m candle and derives close time deterministically', () => {
  const timeframeMs = 15 * 60 * 1000;
  const signalTimestamp = timeframeMs;
  const candles = [
    { openTime: signalTimestamp, close: 101 },
    { openTime: signalTimestamp + timeframeMs, close: 102 },
    { openTime: signalTimestamp + (2 * timeframeMs), close: 103 }
  ];

  assert.strictEqual(getCandleCloseTime(candles[0]), signalTimestamp + timeframeMs);
  const closed = filterClosedFutureCandles(candles, {
    signalTimestamp,
    evaluationTimestamp: signalTimestamp + (2 * timeframeMs) + 1
  });

  assert.deepStrictEqual(closed.map(candle => candle.close), [101, 102]);
});

test('periodic evaluator scopes windows by candle close, not candle open', () => {
  const timeframeMs = 15 * 60 * 1000;
  const signalTimestamp = timeframeMs;
  const candles = [
    { openTime: signalTimestamp, close: 101 },
    { openTime: signalTimestamp + timeframeMs, close: 102 },
    { openTime: signalTimestamp + (3 * timeframeMs), close: 104 }
  ];

  const firstHour = getCandlesClosedInsideWindow(candles, {
    signalTimestamp,
    windowMs: 60 * 60 * 1000
  });

  assert.deepStrictEqual(firstHour.map(candle => candle.close), [101, 102, 104]);
});

test('periodic evaluator only resolves operational signals as trade outcomes', () => {
  assert.strictEqual(isOperationalSignalOutcomeEligible({
    decisionStatus: 'PUBLISHED',
    opportunityStage: 'WATCHING',
    signalStage: 'NEUTRAL'
  }), false);

  assert.strictEqual(isOperationalSignalOutcomeEligible({
    decisionStatus: 'EXECUTION_BLOCKED',
    opportunityStage: 'CONTEXT_BLOCKED'
  }), false);

  assert.strictEqual(isOperationalSignalOutcomeEligible({
    decisionStatus: 'EXECUTABLE',
    opportunityStage: 'READY_TO_EXECUTE'
  }), true);

  assert.strictEqual(isOperationalSignalOutcomeEligible({
    decisionStatus: 'PUBLISHED',
    opportunityStage: 'SCOUT_READY'
  }), true);

  assert.strictEqual(isOperationalSignalOutcomeEligible({
    executionOutcome: 'SPOT_READY_NOT_EXECUTED',
    opportunityStage: 'READY_TO_EXECUTE'
  }), true);
});

test('mapRouteToGroup correctly categorizes setups', () => {
  assert.strictEqual(mapRouteToGroup('TREND_CONTINUATION', 'pullback'), 'trend');
  assert.strictEqual(mapRouteToGroup('BREAKOUT_CONFIRMED', 'breakout'), 'breakout');
  assert.strictEqual(mapRouteToGroup('REVERSAL_LONG', 'reversal'), 'reversal');
  assert.strictEqual(mapRouteToGroup('SQUEEZE_ALERT', 'squeeze'), 'squeeze');
  assert.strictEqual(mapRouteToGroup('', ''), 'trend');
});

test('evaluateFrozenPlan handles LONG wins and losses correctly', () => {
  const takeProfits = [110, 120, 130];
  
  // Case 1: LONG Target Hit
  const futureCandles1 = [
    { openTime: 1000, open: 100, high: 105, low: 98, close: 102 },
    { openTime: 2000, open: 102, high: 115, low: 101, close: 112 },
    { openTime: 3000, open: 112, high: 125, low: 110, close: 122 }
  ];
  
  const outcome1 = evaluateFrozenPlan({
    side: 'LONG',
    entry: 100,
    stopLoss: 90,
    takeProfits,
    futureCandles: futureCandles1,
    maxCandles: 10
  });
  
  assert.strictEqual(outcome1.targetHit, true);
  assert.strictEqual(outcome1.stopHit, false);
  assert.strictEqual(outcome1.targetLevel, 'TP2');
  assert.strictEqual(outcome1.result, 'WIN_TP2_EXPIRED');
  assert.strictEqual(outcome1.candlesToResult, 3);
  assert.ok(outcome1.maxFavorableR >= 2.0); // (125-100)/10 = 2.5
  assert.ok(outcome1.maxAdverseR <= 0.2); // (100-98)/10 = 0.2

  // Case 2: LONG Stop Loss Hit
  const futureCandles2 = [
    { openTime: 1000, open: 100, high: 103, low: 95, close: 96 },
    { openTime: 2000, open: 96, high: 97, low: 88, close: 89 }
  ];
  
  const outcome2 = evaluateFrozenPlan({
    side: 'LONG',
    entry: 100,
    stopLoss: 90,
    takeProfits,
    futureCandles: futureCandles2,
    maxCandles: 10
  });
  
  assert.strictEqual(outcome2.targetHit, false);
  assert.strictEqual(outcome2.stopHit, true);
  assert.strictEqual(outcome2.result, 'LOSS_SL');
  assert.strictEqual(outcome2.candlesToResult, 2);
  assert.strictEqual(outcome2.pnlR, -1);
});

test('evaluateFrozenPlan handles same-candle TP/SL as SL (conservative rule)', () => {
  const takeProfits = [110, 120];
  const futureCandles = [
    { openTime: 1000, open: 100, high: 115, low: 85, close: 95 }
  ];
  
  const outcome = evaluateFrozenPlan({
    side: 'LONG',
    entry: 100,
    stopLoss: 90,
    takeProfits,
    futureCandles,
    maxCandles: 10
  });
  
  assert.strictEqual(outcome.stopHit, true);
  assert.strictEqual(outcome.result, 'LOSS_SL_SAME_CANDLE');
  assert.strictEqual(outcome.pnlR, -1);
});

test('classifyFrozenPlanResult separates partial outcome from a full win', () => {
  const classification = classifyFrozenPlanResult('WIN_TP1_THEN_SL');

  assert.strictEqual(classification.isWin, false);
  assert.strictEqual(classification.isLoss, false);
  assert.strictEqual(classification.partialWin, true);
  assert.strictEqual(classification.tp1ThenSl, true);
  assert.strictEqual(classification.hasTp1, true);
});

test('evaluateFrozenPlan does not simulate a trade when the planned entry was never touched', () => {
  const outcome = evaluateFrozenPlan({
    side: 'LONG',
    entry: 100,
    stopLoss: 90,
    takeProfits: [110],
    futureCandles: [
      { openTime: 1000, open: 105, high: 115, low: 104, close: 112 },
      { openTime: 2000, open: 112, high: 120, low: 111, close: 118 }
    ]
  });

  assert.strictEqual(outcome.result, 'NOT_FILLED');
  assert.strictEqual(outcome.filled, false);
  assert.strictEqual(outcome.pnlR, null);
  assert.strictEqual(classifyFrozenPlanResult(outcome.result).notFilled, true);
});

test('evaluateFrozenPlan only measures MFE and MAE after the entry fill', () => {
  const outcome = evaluateFrozenPlan({
    side: 'LONG',
    entry: 100,
    stopLoss: 90,
    takeProfits: [110],
    futureCandles: [
      { openTime: 1000, open: 120, high: 125, low: 115, close: 121 },
      { openTime: 2000, open: 103, high: 104, low: 99, close: 101 },
      { openTime: 3000, open: 101, high: 111, low: 100, close: 109 }
    ]
  });

  assert.strictEqual(outcome.result, 'WIN_TP1');
  assert.strictEqual(outcome.candlesToFill, 2);
  assert.ok(outcome.maxFavorableR <= 1.1);
});

test('evaluateFrozenPlan does not invent partial PnL without explicit allocation weights', () => {
  const candles = [
    { openTime: 1000, open: 100, high: 111, low: 99, close: 109 },
    { openTime: 2000, open: 109, high: 109, low: 89, close: 91 }
  ];
  const withoutPolicy = evaluateFrozenPlan({
    side: 'LONG', entry: 100, stopLoss: 90, takeProfits: [110, 120, 130], futureCandles: candles
  });
  const withPolicy = evaluateFrozenPlan({
    side: 'LONG', entry: 100, stopLoss: 90, takeProfits: [110, 120, 130], futureCandles: candles,
    partialWeights: [0.5, 0.25, 0.25]
  });

  assert.strictEqual(withoutPolicy.result, 'WIN_TP1_THEN_SL');
  assert.strictEqual(withoutPolicy.pnlR, null);
  assert.strictEqual(withoutPolicy.pnlRAvailable, false);
  assert.strictEqual(withPolicy.pnlR, 0);
  assert.strictEqual(withPolicy.pnlRAvailable, true);
});

test('periodic stats do not count an unpriced partial outcome as a full win', () => {
  const stats = analyzeGroups([{
    outcome: 'WIN_TP1_THEN_SL',
    realizedPnlR: null,
    opportunityAudit: {}
  }]);

  assert.strictEqual(stats.overall.wins, 0);
  assert.strictEqual(stats.overall.losses, 0);
  assert.strictEqual(stats.overall.resolved, 0);
  assert.strictEqual(stats.overall.unscoredOutcomes, 1);
  assert.strictEqual(stats.overall.totalPnLR, 0);
});

test('classifyTradeType separates pullback from continuation route', () => {
  assert.strictEqual(classifyTradeType({
    routeKey: 'TREND',
    features: {
      decision: {
        setupType: 'PULLBACK_LONG',
        tradeContext: { tradeType: 'PULLBACK_LONG' }
      }
    }
  }), 'pullback');

  assert.strictEqual(classifyTradeType({
    routeKey: 'TREND',
    features: {
      decision: {
        setupType: 'LONG_CONTINUATION'
      }
    }
  }), 'continuation');
});
