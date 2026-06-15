import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOptimizationWindows,
  DecisionAutoLearnerService,
  isAutoLearnerOperationallyAllowed
} from '../services/analysis/decisionAutoLearner.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function journalRecord(timestamp, pnl) {
  return {
    timestamp,
    outcome: pnl > 0 ? 'WIN' : 'LOSS',
    pnl,
    score: 90,
    executionMode: 'FULL',
    features: {
      scoreFamilies: { structure: 10, location: 8, flow: 7, momentum: 6, htf: 5 },
      decision: {}
    }
  };
}

test('auto learner training and validation windows are chronological and non-overlapping', () => {
  const now = Date.UTC(2026, 5, 14);
  const windows = buildOptimizationWindows(now);

  assert.equal(windows.overlapMs, 0);
  assert.equal(windows.training.end, windows.validation.start);
  assert.equal(windows.training.end - windows.training.start, 30 * DAY_MS);
  assert.equal(windows.validation.end - windows.validation.start, 15 * DAY_MS);
});

test('auto learner sandbox evaluates only the explicit holdout window', () => {
  const now = Date.UTC(2026, 5, 14);
  const windows = buildOptimizationWindows(now);
  const service = new DecisionAutoLearnerService();
  const records = [
    journalRecord(windows.training.start + DAY_MS, -5),
    journalRecord(windows.validation.start + DAY_MS, 2),
    journalRecord(windows.validation.start + (2 * DAY_MS), -1)
  ];

  const result = service.runSandboxBacktest({
    familyMultipliers: { structure: 1, location: 1, flow: 1, momentum: 1, htf: 1 },
    familyCaps: {}
  }, records, windows.validation);

  assert.equal(result.totalTrades, 2);
  assert.equal(result.winRate, 50);
  assert.equal(result.profitFactor, 2);
});

test('auto learner disables legacy adaptive weights without chronological validation', () => {
  const service = new DecisionAutoLearnerService();
  const sanitized = service.sanitizeWeights({
    enabled: true,
    familyMultipliers: { structure: 1.1 },
    metrics: { sandboxProfitFactor: 2 }
  });

  assert.equal(sanitized.enabled, false);
});

test('auto learner requires explicit operational opt-in even with chronological validation', () => {
  const service = new DecisionAutoLearnerService();
  const weights = {
    enabled: true,
    metrics: { validationPolicyVersion: 'chronological-holdout-v1' }
  };

  const blocked = service.sanitizeWeights(weights, { operationallyAllowed: false });
  const allowed = service.sanitizeWeights(weights, { operationallyAllowed: true });

  assert.equal(blocked.enabled, false);
  assert.equal(allowed.enabled, true);
  assert.equal(isAutoLearnerOperationallyAllowed({ DECISION_AUTO_LEARNER_ENABLED: 'false' }), false);
  assert.equal(isAutoLearnerOperationallyAllowed({ DECISION_AUTO_LEARNER_ENABLED: 'true' }), true);
});
