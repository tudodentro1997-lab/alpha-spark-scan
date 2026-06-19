import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import {
  beginManualAnalysis,
  endManualAnalysis,
  isManualAnalysisActive,
  waitForManualAnalysisIdle,
} from '../services/analysisWorkloadCoordinator.js';

afterEach(() => {
  while (isManualAnalysisActive()) endManualAnalysis();
});

test('background work waits until manual analysis finishes', async () => {
  beginManualAnalysis();
  setTimeout(() => endManualAnalysis(), 25);

  const idle = await waitForManualAnalysisIdle({ maxWaitMs: 250, pollMs: 5 });

  assert.equal(idle, true);
  assert.equal(isManualAnalysisActive(), false);
});

test('manual analysis counter supports concurrent requests', () => {
  beginManualAnalysis();
  beginManualAnalysis();
  endManualAnalysis();

  assert.equal(isManualAnalysisActive(), true);
  endManualAnalysis();
  assert.equal(isManualAnalysisActive(), false);
});
