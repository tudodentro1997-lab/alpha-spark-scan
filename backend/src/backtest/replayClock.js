const TIMEFRAME_MS = Object.freeze({
  '1m': 60_000,
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '1h': 60 * 60_000,
  '4h': 4 * 60 * 60_000,
  '1d': 24 * 60 * 60_000,
  '1w': 7 * 24 * 60 * 60_000
});

export function buildReplayClockTimeline({
  startTime,
  endTime,
  decisionTimeframe,
  executionTimeframe = '5m'
} = {}) {
  const start = Number(startTime);
  const end = Number(endTime);
  const decisionStepMs = TIMEFRAME_MS[decisionTimeframe];
  const executionStepMs = TIMEFRAME_MS[executionTimeframe];

  if (![start, end, decisionStepMs, executionStepMs].every(Number.isFinite) || end <= start) {
    throw new Error('Relogio de replay invalido');
  }
  if (decisionStepMs < executionStepMs || decisionStepMs % executionStepMs !== 0) {
    throw new Error('O relogio de decisao precisa ser multiplo do relogio de execucao');
  }

  const timeline = [];
  const firstExecutionTime = Math.floor(start / executionStepMs) * executionStepMs + executionStepMs;
  for (let timestamp = firstExecutionTime; timestamp <= end; timestamp += executionStepMs) {
    timeline.push({ timestamp, isDecisionTick: timestamp % decisionStepMs === 0 });
  }
  return timeline;
}
