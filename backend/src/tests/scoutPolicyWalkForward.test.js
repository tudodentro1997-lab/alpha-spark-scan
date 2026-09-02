import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRollingWalkForwardFolds,
  evaluateScoutPolicyWalkForward,
  matchesScoutPolicy
} from '../backtest/scoutPolicyWalkForward.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const START = Date.UTC(2026, 0, 1);

function trade(day, overrides = {}) {
  return {
    executionMode: 'SCOUT',
    entryTimestamp: START + day * DAY_MS,
    setup: 'PULLBACK_LONG',
    reason: 'PULLBACK_LONG',
    netPnl: 1,
    resultR: 1,
    ...overrides
  };
}

test('scout policies distinguish structural targets, continuations and pullbacks', () => {
  const noTarget = trade(1, { reason: 'NO_STRUCTURAL_LIQUIDITY_TARGET' });
  const continuation = trade(1, { setup: 'BULLISH_CONTINUATION', reason: 'LONG_CONTINUATION' });
  const pullback = trade(1);
  const late = trade(1, {
    analysisSnapshot: {
      replayAudit: { analysisSummary: { entryTimingPhase: 'SLIGHTLY_LATE_REDUCED_SIZE' } }
    }
  });

  assert.equal(matchesScoutPolicy(noTarget, 'structural_target_only'), false);
  assert.equal(matchesScoutPolicy(continuation, 'no_raw_continuation'), false);
  assert.equal(matchesScoutPolicy(pullback, 'pullback_retest_only'), true);
  assert.equal(matchesScoutPolicy(late, 'no_slightly_late_entry'), false);
  assert.equal(matchesScoutPolicy(pullback, 'no_slightly_late_entry'), true);
  assert.equal(matchesScoutPolicy({ ...pullback, executionMode: 'FULL' }, 'baseline_all_scouts'), false);
});

test('walk-forward creates rolling 30d train and 15d non-overlapping holdouts', () => {
  const folds = buildRollingWalkForwardFolds({
    start: START,
    end: START + 90 * DAY_MS
  }, {
    trainDays: null,
    validationDays: '',
    stepDays: undefined
  });

  assert.equal(folds.length, 4);
  assert.equal(folds[0].trainStart, START);
  assert.equal(folds[0].validationStart, START + 30 * DAY_MS);
  assert.equal(folds[3].validationEnd, START + 90 * DAY_MS);
});

test('walk-forward promotes only stable holdout policy candidates', () => {
  const trades = [];
  for (const day of [31, 34, 46, 49, 61, 64, 76, 79]) {
    trades.push(trade(day));
    trades.push(trade(day, {
      setup: 'BULLISH_CONTINUATION',
      reason: 'LONG_CONTINUATION',
      netPnl: -2,
      resultR: -2
    }));
  }
  const result = evaluateScoutPolicyWalkForward({
    lookaheadFailures: 0,
    decisionSampleStep: 1,
    window: {
      start: START,
      end: START + 90 * DAY_MS,
      startIso: new Date(START).toISOString(),
      endIso: new Date(START + 90 * DAY_MS).toISOString()
    },
    modes: [{ key: 'test', label: 'Teste', trades }]
  }, {
    minValidationTradesPerFold: 2,
    minAggregateValidationTrades: 8,
    minEligibleFolds: 4
  });

  const policies = Object.fromEntries(result.modes[0].policies.map(policy => [policy.key, policy]));
  assert.equal(policies.baseline_all_scouts.assessment.status, 'REPROVADO_NA_TRIAGEM');
  assert.equal(policies.no_raw_continuation.assessment.status, 'PROMISSOR_PARA_REPLAY_COMPLETO');
  assert.equal(policies.pullback_retest_only.assessment.status, 'PROMISSOR_PARA_REPLAY_COMPLETO');
});

test('walk-forward refuses replay with lookahead or coarse sample step', () => {
  const base = {
    window: { start: START, end: START + 90 * DAY_MS },
    modes: []
  };
  assert.throws(
    () => evaluateScoutPolicyWalkForward({ ...base, lookaheadFailures: 1, decisionSampleStep: 1 }),
    /lookaheadFailures/
  );
  assert.throws(
    () => evaluateScoutPolicyWalkForward({ ...base, lookaheadFailures: 0, decisionSampleStep: 3 }),
    /decisionSampleStep/
  );
});
