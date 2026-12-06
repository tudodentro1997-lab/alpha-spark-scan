import test from 'node:test';
import assert from 'node:assert/strict';

import {
  authorizeTriggeredExecution,
  buildDecisionTrace,
  buildFinalExecutionDecision,
  buildTradePlanContract,
  normalizeExecutionBlockers,
  resolveCanonicalMarketState,
  validateExecutionAuthority
} from '../services/analysis/executionDecision.js';

test('duplicate blockers are deduplicated and severity ordered', () => {
  const blockers = normalizeExecutionBlockers(['PRE_EXPLOSION_WAIT_TRIGGER', 'DATA_QUALITY_BLOCKED', 'PRE_EXPLOSION_WAIT_TRIGGER']);
  assert.equal(blockers.length, 2);
  assert.equal(blockers[0].code, 'DATA_QUALITY_BLOCKED');
  assert.equal(blockers[1].suggestedNextAction.length > 0, true);
});

test('canonical state exposes conflict without recalculating indicators', () => {
  const state = resolveCanonicalMarketState({
    marketRegime: { dominantRegime: 'TREND', direction: 'LONG' },
    movementLifecycle: { phase: 'EXTENDED_MOVE', direction: 'LONG' },
    preMoveIntelligence: { phase: 'REVERSAL_FORMING', directionBias: 'SHORT' }
  });
  assert.equal(state.phase, 'REVERSAL_FORMING');
  assert.deepEqual(state.conflicts, ['EXTENDED', 'REVERSAL_FORMING']);
  assert.equal(state.confidence, 'CONFLICTED');
});

test('mathematical target remains diagnostic and cannot approve plan', () => {
  const plan = buildTradePlanContract({
    signal: 'LONG',
    plan: { entry: 100, stopLoss: 98, takeProfit1: 106, qualifiedMathematicalTP: true, hasStructuralTP: false, qualifiedSetupAwareTP: false, valid: true }
  });
  assert.equal(plan.targets[0].mathematical, true);
  assert.equal(plan.targets[0].diagnosticOnly, true);
  assert.equal(plan.targets[0].executable, false);
  assert.equal(plan.planExecutionApproved, false);
});

test('valid structural plan can be released only by final authority', () => {
  const tradePlan = buildTradePlanContract({ signal: 'LONG', plan: { entry: 100, stopLoss: 98, takeProfit1: 104, hasStructuralTP: true, valid: true } });
  const final = buildFinalExecutionDecision({
    dataQuality: { executionAllowed: true }, canonicalMarketState: { phase: 'CONTINUATION' }, directionalDecision: { signal: 'LONG' },
    entryTiming: { action: 'ENTRY_READY' }, tradePlan, riskGuard: { blocked: false }, executionBlockers: [], score: 88, requiredMinScore: 85
  });
  assert.equal(tradePlan.planExecutionApproved, true);
  assert.equal(final.status, 'ENTRY_RELEASED');
  assert.equal(final.isExecutable, true);
});

test('direction alone never makes an invalid plan executable', () => {
  const final = buildFinalExecutionDecision({
    dataQuality: { executionAllowed: true }, canonicalMarketState: { phase: 'CONTINUATION', directionBias: 'LONG' }, directionalDecision: { signal: 'LONG' },
    entryTiming: { action: 'ENTRY_READY' }, tradePlan: { planExecutionApproved: false, blockers: ['PLAN_EXECUTION_NOT_APPROVED'] }, score: 99, requiredMinScore: 85
  });
  assert.equal(final.isExecutable, false);
  assert.equal(final.status, 'BLOCKED');
});

test('decision trace proves Andros Intelligent was not used', () => {
  const trace = buildDecisionTrace({ auditTrace: true, finalDecision: { status: 'WATCHING', primaryBlocker: null, secondaryBlockers: [] } });
  assert.equal(trace.androsIntelligentUsed, false);
});

for (const [direction, stopLoss, takeProfit1] of [['LONG', 98, 104], ['SHORT', 102, 96]]) {
  const entryTiming = { action: 'WAIT_CONFIRMATION', phase: 'REVERSAL_WAIT_CONFIRMATION', blocked: false };
  const tradePlan = buildTradePlanContract({ signal: direction, plan: { entry: 100, stopLoss, takeProfit1, hasStructuralTP: true } });
  const dataQuality = { executionAllowed: true };
  const decisionInput = { directionalDecision: { signal: direction }, dataQuality, tradePlan, score: 95, requiredMinScore: 85 };
  const previousRelease = buildFinalExecutionDecision({ ...decisionInput, entryTiming: { action: 'ENTRY_READY' } });

  for (const requestedMode of ['FULL', 'SCOUT']) {
    test(`${direction} ${requestedMode} aguarda a confirmacao da reversao mesmo com score alto`, () => {
      const waiting = buildFinalExecutionDecision({ ...decisionInput, entryTiming, requestedMode, scoutConfirmed: true });
      assert.equal(waiting.status, 'WAIT_TRIGGER');
      assert.equal(waiting.isExecutable, false);
      assert.equal(waiting.authorizedMode, null);
      assert.equal(waiting.primaryBlocker.code, 'REVERSAL_FORMING_WAIT_CONFIRMATION');
    });
  }

  test(`${direction} handoff com trigger permitido nao apaga a espera da reversao`, () => {
    const signal = {
      rawSignal: direction, dataQualityGate: dataQuality, entryTiming, entryPrice: 100, stopLoss, takeProfit1,
      tradePlan, confidenceScore: 95, finalExecutionDecision: previousRelease,
      inputDataQuality: { requiredTimeframes: ['5m'], timeframes: { '5m': { lastClosedAt: Date.now() - 60_000 } } }
    };
    assert.deepEqual(validateExecutionAuthority(signal), { allowed: false, reason: 'REVERSAL_FORMING_WAIT_CONFIRMATION' });
    const trigger = { allowed: true, executionMode: 'FULL', alphaEntryScore: 85 };
    assert.equal(authorizeTriggeredExecution(signal, trigger).isExecutable, false);
    const readyTiming = { action: 'ENTRY_READY', phase: 'IDEAL_PULLBACK_ENTRY', blocked: false };
    const fresh = { ...signal, entryTiming: readyTiming };
    assert.equal(authorizeTriggeredExecution(fresh, trigger).isExecutable, true);
    assert.equal(validateExecutionAuthority(fresh).allowed, true);
    assert.equal(validateExecutionAuthority({ ...fresh, inputDataQuality: undefined }).reason, 'DATA_FRESHNESS_UNVERIFIABLE');
  });
}
