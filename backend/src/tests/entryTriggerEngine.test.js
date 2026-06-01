import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateEntryTrigger } from '../services/scanner/entryTriggerEngine.js';

test('entry trigger allows trend continuation scout from context without trusting noisy 1m alone', () => {
  const decision = evaluateEntryTrigger({
    phase: 'trigger',
    signal: 'LONG',
    regime: 'TREND',
    microTrigger: { available: true, confirmed: false, score: 28 },
    routeChecks: {
      scoutContext: true,
      trendStructure: true,
      trendFlowOrStructure: true
    },
    timingScore: 54,
    flowScore: 52,
    alignedFastTf: true,
    score: 68
  });

  assert.equal(decision.scout.allowed, true);
  assert.equal(decision.full.allowed, false);
  assert.equal(decision.noisyMicro, false);
  assert.ok(decision.reasons.includes('entry_trigger_context_confirmed'));
});

test('entry trigger blocks reversal execution without sweep/reclaim micro confirmation', () => {
  const decision = evaluateEntryTrigger({
    phase: 'trigger',
    signal: 'LONG',
    regime: 'REVERSAL',
    microTrigger: { available: true, confirmed: false, score: 42 },
    routeChecks: {
      reversalFastConfirmation: false,
      scoutContext: false
    },
    timingScore: 64,
    flowScore: 62,
    alignedFastTf: true,
    score: 82
  });

  assert.equal(decision.full.allowed, false);
  assert.equal(decision.full.blocker, 'REVERSAL_SWEEP_RECLAIM_REQUIRED');
  assert.equal(decision.scout.allowed, false);
});

test('entry trigger keeps squeeze in watch until expansion starts', () => {
  const compression = evaluateEntryTrigger({
    phase: 'trigger',
    signal: 'LONG',
    regime: 'SQUEEZE',
    microTrigger: { available: true, confirmed: false, score: 35 },
    routeChecks: { breakoutStructure: false, breakoutMomentum: false, scoutContext: false },
    timingScore: 48,
    flowScore: 40,
    movementLifecycle: {
      direction: 'LONG',
      shouldWatch: true,
      allowsScout: false,
      phase: 'COMPRESSION'
    },
    score: 62
  });

  assert.equal(compression.full.allowed, false);
  assert.equal(compression.scout.allowed, false);
  assert.equal(compression.scout.blocker, 'SQUEEZE_WAIT_EXPANSION');

  const expansion = evaluateEntryTrigger({
    phase: 'trigger',
    signal: 'LONG',
    regime: 'SQUEEZE',
    microTrigger: { available: true, confirmed: false, score: 48 },
    routeChecks: { breakoutStructure: false, breakoutMomentum: false, scoutContext: true },
    timingScore: 50,
    flowScore: 47,
    movementLifecycle: {
      direction: 'LONG',
      shouldWatch: true,
      allowsScout: true,
      blocksChase: false,
      phase: 'EARLY_EXPANSION'
    },
    score: 66
  });

  assert.equal(expansion.full.allowed, false);
  assert.equal(expansion.scout.allowed, true);
  assert.ok(expansion.reasons.includes('entry_trigger_lifecycle_expansion'));
});

test('entry trigger blocks pure noisy 1m when no higher context exists', () => {
  const decision = evaluateEntryTrigger({
    phase: 'trigger',
    signal: 'SHORT',
    regime: 'UNKNOWN',
    microTrigger: { available: true, confirmed: false, score: 20 },
    routeChecks: { scoutContext: false },
    timingScore: 30,
    flowScore: 25,
    alignedFastTf: true,
    score: 70
  });

  assert.equal(decision.noisyMicro, true);
  assert.equal(decision.full.blocker, 'MICRO_TRIGGER_NOISY_WAIT_5M_CLOSE');
  assert.equal(decision.scout.blocker, 'MICRO_TRIGGER_NOISY_WAIT_5M_CLOSE');
});

