import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFrozen15mThesis,
  applyFrozen15mThesisToAnalysis,
  applyFrozen15mThesisToExecutionPlan,
  buildFrozen15mExecutionSignal,
  getFrozen15mThesis,
  isFrozen15mThesisInvalidated
} from './frozen15mThesis.js';

test('getFrozen15mThesis tolera ausencia de registro no Radar', () => {
  assert.equal(getFrozen15mThesis(null), null);
  assert.equal(getFrozen15mThesis(undefined), null);
});

const analysis15m = {
  rawSignal: 'LONG',
  score100: 78,
  setupType: 'PULLBACK_LONG',
  signalStage: 'EXECUTABLE',
  isExecutable: true,
  entryPrice: 100,
  tradeStrategy: { stopLoss: 95, takeProfit: 110, takeProfit2: 115, takeProfit3: 120, riskReward: '2.00' }
};

test('congela direcao e geometria da tese 15m', () => {
  const thesis = buildFrozen15mThesis({
    analysis: analysis15m,
    executionPlan: { direction: 'LONG', state: 'READY_TO_EXECUTE', levels: { invalidation: 94.5 } },
    detectedAt: '2026-08-04T12:00:00.000Z'
  });
  assert.equal(thesis.analysisTimeframe, '15m');
  assert.equal(thesis.direction, 'LONG');
  assert.equal(thesis.entry, 100);
  assert.equal(thesis.stopLoss, 95);
  assert.equal(thesis.takeProfit1, 110);
  assert.equal(thesis.validPlan, true);
});

test('reanalise 5m nao altera direcao, entrada, stop ou alvo da tese 15m', () => {
  const thesis = buildFrozen15mThesis({ analysis: analysis15m, executionPlan: { direction: 'LONG', levels: { invalidation: 95 } } });
  const microAnalysis = applyFrozen15mThesisToAnalysis({
    rawSignal: 'SHORT',
    score100: 31,
    entryPrice: 102,
    tradeStrategy: { stopLoss: 103, takeProfit: 98 }
  }, thesis);
  assert.equal(microAnalysis.rawSignal, 'LONG');
  assert.equal(microAnalysis.entryPrice, 100);
  assert.equal(microAnalysis.stopLoss, 95);
  assert.equal(microAnalysis.takeProfit, 110);
  assert.equal(microAnalysis.score100, 78);
});

test('somente a invalidacao estrutural 15m encerra a tese', () => {
  const thesis = buildFrozen15mThesis({ analysis: analysis15m, executionPlan: { direction: 'LONG', levels: { invalidation: 95 } } });
  assert.equal(isFrozen15mThesisInvalidated(thesis, 96), false);
  assert.equal(isFrozen15mThesisInvalidated(thesis, 95), true);
  const plan = applyFrozen15mThesisToExecutionPlan({ state: 'SCOUT_READY', readyToExecute: true, scoutReady: true }, thesis, 95);
  assert.equal(plan.state, 'INVALIDATED');
  assert.equal(plan.readyToExecute, false);
});

test('sinal encaminhado ao executor preserva plano congelado', () => {
  const thesis = buildFrozen15mThesis({ analysis: analysis15m, executionPlan: { direction: 'LONG', levels: { invalidation: 95 } } });
  const built = buildFrozen15mExecutionSignal({ analysis: { rawSignal: 'SHORT' }, thesis, executionPlan: { state: 'READY_TO_EXECUTE' } });
  assert.equal(built.valid, true);
  assert.equal(built.signal.rawSignal, 'LONG');
  assert.equal(built.signal.tradeStrategy.stopLoss, 95);
  assert.equal(built.signal.tradeStrategy.takeProfit, 110);
});
