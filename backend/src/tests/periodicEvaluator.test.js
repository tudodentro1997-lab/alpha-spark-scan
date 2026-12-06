import test from 'node:test';
import assert from 'node:assert';
import {
  filterClosedFutureCandles,
  getCandlesClosedInsideWindow,
  getCandleCloseTime,
  isOperationalSignalOutcomeEligible,
  getDirectionEvaluation,
  evaluateSignal,
  analyzeGroups,
  buildMarkdownReportText,
  resolveValidationStatus
} from '../services/periodicEvaluator.js';
import { exchange } from '../services/exchange.js';
import { classifyFrozenPlanResult, classifyTradeType, evaluateFrozenPlan, mapRouteToGroup } from '../services/sharedEvaluator.js';

test('direction conflicts fail closed without fetching candles or rewriting historical outcomes', async () => {
  const fetch = exchange.fetchOHLCV;
  let calls = 0;
  exchange.fetchOHLCV = async () => { calls++; return []; };
  try {
    const original = { symbol: 'BTC/USDT', timestamp: 1, direction: 'SHORT', outcome: 'WIN_TP1',
      directionEvidence: { consistency: 'CONFLICT', analytical: 'SHORT', operationalPlan: 'LONG' },
      frozenPlan: { direction: 'LONG' }, windowEvaluations: { old: { result: 'WIN_TP1' } } };
    const result = await evaluateSignal(original);
    assert.strictEqual(calls, 0);
    assert.strictEqual(result.outcome, 'WIN_TP1');
    assert.deepStrictEqual(result.windowEvaluations, original.windowEvaluations);
    assert.strictEqual(result.directionEvaluation.status, 'INDETERMINATE');
    assert.strictEqual(result.directionEvaluation.reason, 'DIRECTION_CONFLICT');
  } finally { exchange.fetchOHLCV = fetch; }
});

test('report excludes conflicting direction evidence without erasing historical records', () => {
  const record = { symbol: 'BTCUSDT', marketType: 'spot', outcome: 'WIN_TP1', mfe: 5,
    observationOutcome: 'WIN_TP1', observationResolvedAt: 10,
    directionEvidence: { consistency: 'CONFLICT', analytical: 'SHORT', operationalPlan: 'LONG' } };
  const report = analyzeGroups([record]);
  assert.strictEqual(report.overall.total, 1);
  assert.strictEqual(report.overall.directionIndeterminate, 1);
  assert.strictEqual(report.overall.observedResolved, 0);
  assert.strictEqual(report.overall.tp1Hits, 0);
  assert.strictEqual(report.overall.totalPotentialR, 0);
  assert.match(buildMarkdownReportText('teste', report), /Direcao indeterminada/);
  assert.strictEqual(record.outcome, 'WIN_TP1');
});

test('direction integrity checks contradictory and incomplete evidence without inventing legacy proof', () => {
  const consistent = { consistency: 'CONSISTENT', analytical: 'LONG', operationalPlan: 'LONG' };
  const cases = [
    [{ direction: 'LONG', frozenPlan: { direction: 'LONG' }, directionEvidence: consistent }, 'CONSISTENT', null],
    [{ direction: 'SHORT', frozenPlan: { direction: 'SHORT' }, directionEvidence: { consistency: 'CONSISTENT', analytical: 'SHORT', operationalPlan: 'SHORT' } }, 'CONSISTENT', null],
    [{ directionEvidence: { ...consistent, consistency: 'CONFLICT' } }, 'INDETERMINATE', 'DIRECTION_CONFLICT'],
    [{ direction: 'SHORT', directionEvidence: consistent }, 'INDETERMINATE', 'DIRECTION_CONFLICT'],
    [{ frozenPlan: { direction: 'SHORT' }, directionEvidence: consistent }, 'INDETERMINATE', 'DIRECTION_CONFLICT'],
    [{ directionEvidence: { ...consistent, operationalPlan: null } }, 'INDETERMINATE', 'DIRECTION_NOT_VERIFIED'],
    [{ directionEvidence: { ...consistent, analytical: null } }, 'INDETERMINATE', 'DIRECTION_NOT_VERIFIED'],
    [{ directionEvidence: { ...consistent, consistency: 'INDETERMINATE' } }, 'INDETERMINATE', 'DIRECTION_NOT_VERIFIED'],
    [{ direction: 'LONG', frozenPlan: { direction: 'SHORT' } }, 'INDETERMINATE', 'DIRECTION_CONFLICT'],
    [{ direction: 'LONG' }, 'LEGACY_UNVERIFIED', null],
    [{ directionEvidence: {} }, 'INDETERMINATE', 'DIRECTION_NOT_VERIFIED']
  ];
  for (const [signal, status, reason] of cases) {
    assert.deepStrictEqual(getDirectionEvaluation(signal), { status, reason });
    if (status === 'INDETERMINATE') assert.strictEqual(isOperationalSignalOutcomeEligible({ ...signal, decisionStatus: 'EXECUTABLE' }), false);
  }
});

test('direction exclusions are separate from totals in mixed and per-market reports', () => {
  const safe = { symbol: 'BTCUSDT', marketType: 'spot', outcome: 'PENDING', mfe: 2, direction: 'LONG', frozenPlan: { direction: 'LONG' },
    directionEvidence: { consistency: 'CONSISTENT', analytical: 'LONG', operationalPlan: 'LONG' } };
  const conflict = { ...safe, mfe: 100, directionEvidence: { consistency: 'CONFLICT', analytical: 'LONG', operationalPlan: 'SHORT' } };
  const report = analyzeGroups([safe, conflict]);
  assert.strictEqual(report.overall.total, 2);
  assert.strictEqual(report.overall.eligibleTotal, 1);
  assert.strictEqual(report.overall.directionIndeterminate, 1);
  assert.strictEqual(report.overall.avgMfeR, 2);
  assert.strictEqual(report.byMarketType.spot.directionIndeterminate, 1);
});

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

test('reports mark fewer than 100 closed outcomes as insufficient sample', () => {
  const signals = Array.from({ length: 99 }, (_, index) => ({
    symbol: 'BTC/USDT',
    marketType: 'spot',
    assetClass: 'crypto',
    outcome: index % 2 === 0 ? 'WIN_TP1' : 'LOSS_SL',
    entry: 100,
    stopLoss: 95,
    takeProfit1: 110
  }));
  const report = analyzeGroups(signals);

  assert.strictEqual(resolveValidationStatus({ resolved: 99 }), 'INSUFFICIENT_SAMPLE');
  assert.strictEqual(report.overall.validationStatus, 'INSUFFICIENT_SAMPLE');
  assert.match(buildMarkdownReportText('teste', report), /Nenhuma conclusao de eficacia deve ser feita/);
});

test('reports keep market classes separated and do not expose win rate for zero closed outcomes', () => {
  const report = analyzeGroups([
    { symbol: 'BTCUSDT', marketType: 'spot', outcome: 'PENDING' },
    { symbol: 'NVDA', marketType: 'stock', outcome: 'PENDING' },
    { symbol: 'EURJPY=X', marketType: 'forex', outcome: 'PENDING' }
  ]);
  const markdown = buildMarkdownReportText('teste', report);

  assert.strictEqual(report.byAsset['BTC/USDT'].total, 1);
  assert.strictEqual(report.byAsset.NVDA.total, 1);
  assert.strictEqual(report.byAsset['EURJPY=X'].total, 1);
  assert.strictEqual(report.byAssetClass.crypto.total, 1);
  assert.strictEqual(report.byAssetClass.stock.total, 1);
  assert.strictEqual(report.byAssetClass.forex.total, 1);
  assert.match(markdown, /\| \*\*Win Rate\*\* \| N\/A \|/);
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
  assert.strictEqual(outcome2.pathReturnR, -1);
  assert.strictEqual(outcome2.realizedPnlR, null);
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
    maxCandles: 10,
    entryFillPolicy: 'assume_filled'
  });
  
  assert.strictEqual(outcome.stopHit, true);
  assert.strictEqual(outcome.result, 'LOSS_SL_SAME_CANDLE');
  assert.strictEqual(outcome.pathReturnR, -1);
  assert.strictEqual(outcome.realizedPnlR, null);
});

test('evaluateFrozenPlan does not score an unfilled limit entry as a win', () => {
  const outcome = evaluateFrozenPlan({
    side: 'LONG',
    entry: 100,
    stopLoss: 95,
    takeProfits: [110],
    futureCandles: [
      { openTime: 1000, open: 106, high: 112, low: 104, close: 110 },
      { openTime: 2000, open: 110, high: 114, low: 108, close: 112 }
    ],
    maxCandles: 10,
    entryFillPolicy: 'limit_touch_strict'
  });

  assert.strictEqual(outcome.result, 'INVALIDATED_BEFORE_FILL');
  assert.strictEqual(outcome.entryFilled, false);
  assert.strictEqual(outcome.targetHit, false);
  assert.strictEqual(outcome.stopHit, false);
});

test('evaluateFrozenPlan keeps an entry candle with stop or target ambiguous', () => {
  const outcome = evaluateFrozenPlan({
    side: 'LONG',
    entry: 100,
    stopLoss: 95,
    takeProfits: [110],
    futureCandles: [
      { openTime: 1000, open: 103, high: 111, low: 94, close: 100 }
    ],
    maxCandles: 10,
    entryFillPolicy: 'limit_touch_strict'
  });

  assert.strictEqual(outcome.result, 'ENTRY_AMBIGUOUS_SAME_CANDLE');
  assert.strictEqual(outcome.entryFilled, true);
  assert.strictEqual(outcome.targetHit, false);
  assert.strictEqual(outcome.stopHit, false);
});

test('classifyFrozenPlanResult counts TP1 then SL as partial win', () => {
  const classification = classifyFrozenPlanResult('WIN_TP1_THEN_SL');

  assert.strictEqual(classification.isWin, true);
  assert.strictEqual(classification.isLoss, false);
  assert.strictEqual(classification.partialWin, true);
  assert.strictEqual(classification.tp1ThenSl, true);
  assert.strictEqual(classification.hasTp1, true);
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
