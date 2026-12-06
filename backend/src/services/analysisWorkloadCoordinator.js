import { androsMetrics } from './observability/metrics.js';

let activeManualAnalyses = 0;

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

export function beginManualAnalysis() {
  activeManualAnalyses += 1;
  androsMetrics.setManualActive(activeManualAnalyses);
  return activeManualAnalyses;
}

export function endManualAnalysis() {
  activeManualAnalyses = Math.max(0, activeManualAnalyses - 1);
  androsMetrics.setManualActive(activeManualAnalyses);
  return activeManualAnalyses;
}

export function isManualAnalysisActive() {
  return activeManualAnalyses > 0;
}

export async function waitForManualAnalysisIdle({ maxWaitMs = 120_000, pollMs = 250 } = {}) {
  const startedAt = Date.now();
  while (isManualAnalysisActive() && Date.now() - startedAt < maxWaitMs) {
    await sleep(pollMs);
  }
  return !isManualAnalysisActive();
}
