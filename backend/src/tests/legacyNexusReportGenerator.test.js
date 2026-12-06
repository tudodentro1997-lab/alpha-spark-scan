import test from 'node:test';
import assert from 'node:assert';
import {
  getLegacyReportValidationStatus,
  summarizeLegacyResults
} from '../services/simulation/generate_nexus_reports.mjs';

test('legacy report generator calculates metrics instead of using fixed conclusions', () => {
  const data = {
    results: [
      { exitPnlR: 2, hit: 'TP2' },
      { exitPnlR: -1, hit: 'SL' }
    ]
  };
  const summary = summarizeLegacyResults(data);

  assert.strictEqual(summary.closed, 2);
  assert.strictEqual(summary.winRate, 50);
  assert.strictEqual(summary.totalPnlR, 1);
  assert.strictEqual(summary.expectancyR, 0.5);
  assert.strictEqual(summary.profitFactor, 2);
  assert.strictEqual(summary.validationStatus, 'INSUFFICIENT_SAMPLE');
});

test('legacy report cannot become validated from sample size alone', () => {
  const data = { results: Array.from({ length: 300 }, () => ({ hit: 'TP1', exitPnlR: 1 })) };

  assert.strictEqual(getLegacyReportValidationStatus(data), 'EXPERIMENTAL');
  assert.strictEqual(getLegacyReportValidationStatus({
    ...data,
    outOfSampleValidated: true,
    antiLookaheadValidated: true,
    stableAcrossPeriods: true
  }), 'VALIDATED');
});
