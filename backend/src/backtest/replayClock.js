import { buildOperationalReplayTimeline } from './operationalReplayClock.js';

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

export function buildOperationalResearchTimeline({ startTime, endTime, marketType = 'spot' } = {}) {
  const ticks = new Map(buildReplayClockTimeline({ startTime, endTime, decisionTimeframe: '1m', executionTimeframe: '1m' })
    .map(tick => [tick.timestamp, { timestamp: tick.timestamp, isDecisionTick: false, phases: [] }]));
  for (const event of buildOperationalReplayTimeline({ startTime, endTime, marketType })) {
    const phases = event.phases.filter(phase => phase !== 'EXECUTION');
    const tick = ticks.get(event.timestamp) || { timestamp: event.timestamp };
    ticks.set(event.timestamp, { ...tick, phases, isDecisionTick: phases.length > 0 });
  }
  return [...ticks.values()].sort((a, b) => a.timestamp - b.timestamp);
}

export function replayAnalysisEvents(tick, { operationalCadence = false, analysisTargetTimeframe = '15m' } = {}) {
  if (!tick.isDecisionTick) return [];
  if (!operationalCadence) return [{ phase: 'trigger', targetTimeframe: analysisTargetTimeframe }];
  const phases = new Set(tick.phases || []);
  const events = [];
  if (phases.has('AUTOSCAN') || phases.has('WATCHER')) events.push({ phase: 'watcher', targetTimeframe: 'multi' });
  if (phases.has('TRIGGER')) events.push({ phase: 'trigger', targetTimeframe: '5m' });
  return events;
}
