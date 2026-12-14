import { TF_MS } from './noLookaheadValidator.js';

function assertTimeframe(value, label) {
  if (!TF_MS[value]) throw new Error(`REPLAY_${label}_TIMEFRAME_INVALID:${value}`);
  return value;
}

export function normalizeReplayClocks(options = {}) {
  const executionTimeframe = assertTimeframe(options.executionTimeframe || '5m', 'EXECUTION');
  const decisionTimeframe = assertTimeframe(options.decisionTimeframe || '15m', 'DECISION');
  const analysisTargetTimeframe = assertTimeframe(
    options.analysisTargetTimeframe || decisionTimeframe,
    'ANALYSIS_TARGET'
  );
  const decisionSampleStep = Math.max(1, Math.round(Number(options.decisionSampleStep) || 1));

  if (executionTimeframe !== '5m') {
    throw new Error(`REPLAY_EXECUTION_CLOCK_MUST_BE_5M:${executionTimeframe}`);
  }
  if (analysisTargetTimeframe !== decisionTimeframe) {
    throw new Error(
      `REPLAY_DECLARED_TIMEFRAME_MISMATCH:${decisionTimeframe}/${analysisTargetTimeframe}`
    );
  }

  return {
    executionTimeframe,
    executionStepMs: TF_MS[executionTimeframe],
    decisionTimeframe,
    decisionStepMs: TF_MS[decisionTimeframe],
    analysisTargetTimeframe,
    decisionSampleStep
  };
}

export function buildReplayClockTimeline({ startTime, endTime, ...options } = {}) {
  const clocks = normalizeReplayClocks(options);
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime) {
    throw new Error('REPLAY_CLOCK_WINDOW_INVALID');
  }

  const firstExecutionTime = Math.floor(startTime / clocks.executionStepMs) * clocks.executionStepMs
    + clocks.executionStepMs;
  const timeline = [];
  let decisionOrdinal = 0;

  for (let timestamp = firstExecutionTime; timestamp <= endTime; timestamp += clocks.executionStepMs) {
    const decisionBoundary = timestamp % clocks.decisionStepMs === 0;
    const shouldAnalyze = decisionBoundary && decisionOrdinal % clocks.decisionSampleStep === 0;
    timeline.push({ timestamp, shouldAnalyze, decisionBoundary, decisionOrdinal: decisionBoundary ? decisionOrdinal : null });
    if (decisionBoundary) decisionOrdinal += 1;
  }

  return { ...clocks, timeline, decisionCount: decisionOrdinal };
}

export async function driveReplayClock({
  startTime,
  endTime,
  onExecution,
  onDecision,
  ...options
} = {}) {
  const clock = buildReplayClockTimeline({ startTime, endTime, ...options });
  const seenExecutionTimes = new Set();
  let analysesRun = 0;

  for (const tick of clock.timeline) {
    if (seenExecutionTimes.has(tick.timestamp)) {
      throw new Error(`REPLAY_EXECUTION_CANDLE_DUPLICATED:${tick.timestamp}`);
    }
    seenExecutionTimes.add(tick.timestamp);
    if (onExecution) await onExecution(tick.timestamp, tick);
    if (tick.shouldAnalyze && onDecision) {
      await onDecision(tick.timestamp, tick);
      analysesRun += 1;
    }
  }

  return {
    ...clock,
    executionTicks: seenExecutionTimes.size,
    analysesRun
  };
}

export async function invokeReplayAnalysis({
  analyzeFn,
  symbol,
  input,
  marketType,
  analysisTargetTimeframe,
  analysisOptions = {}
} = {}) {
  if (typeof analyzeFn !== 'function') throw new Error('REPLAY_ANALYZE_FUNCTION_REQUIRED');
  assertTimeframe(analysisTargetTimeframe, 'ANALYSIS_TARGET');
  return analyzeFn(symbol, input, 'binance', marketType, analysisTargetTimeframe, analysisOptions);
}
