import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SCORE_CALIBRATION_WEIGHTS,
  calibrateFinalScore,
  validateWeightSum
} from '../services/analysis/scoreCalibration.js';

function input() {
  return {
    baseScore: 88,
    technicalConfluence: 84,
    directionalEdge: 82,
    signal: 'LONG',
    stages: { marketRegime: { scoreVector: { continuationLongScore: 8 } } },
    executionQuality: { timingScore: 80, riskRewardScore: 78, label: 'good' },
    antiRepaintLedger: { warnings: [], verdict: { lookaheadProtected: true } },
    aiResult: { tradeQuality: { riskPlanQuality: { score: 76 } }, targetZones: [] },
    executionBlockers: [],
    hardBlockers: [],
    hasStructuralTarget: true
  };
}

test('V1 score weights sum exactly one', () => {
  assert.equal(validateWeightSum(SCORE_CALIBRATION_WEIGHTS), 1);
});

test('invalid score weights fail loudly', () => {
  assert.throws(() => validateWeightSum({ a: 0.6, b: 0.5 }), /INVALID_SCORE_WEIGHT_SUM/);
});

test('V2 environment flag never promotes shadow candidate', () => {
  const previous = process.env.SCORE_CALIBRATION_V2_ENABLED;
  delete process.env.SCORE_CALIBRATION_V2_ENABLED;
  const baseline = calibrateFinalScore(input());
  process.env.SCORE_CALIBRATION_V2_ENABLED = 'true';
  try {
    const result = calibrateFinalScore(input());
    assert.equal(result.operationalVersion, 'v1');
    assert.equal(result.finalConfidence, baseline.finalConfidence);
    assert.deepEqual(result.caps, baseline.caps);
    assert.equal(result.shadowComparison.v2RequestedByEnvironment, true);
    assert.equal(result.shadowComparison.v2PromotionAllowed, false);
  } finally {
    if (previous == null) delete process.env.SCORE_CALIBRATION_V2_ENABLED;
    else process.env.SCORE_CALIBRATION_V2_ENABLED = previous;
  }
});

test('pre-cap score remains bounded before caps', () => {
  const result = calibrateFinalScore(input());
  assert.ok(result.preCapScore >= 0 && result.preCapScore <= 100);
  assert.ok(result.finalConfidence >= 0 && result.finalConfidence <= 100);
});
