const MINUTE_MS = 60_000;

export const PRODUCTION_REPLAY_CLOCKS = Object.freeze({
  futures: Object.freeze({
    autoscanMs: 15 * MINUTE_MS,
    watcherMs: 3 * MINUTE_MS,
    triggerMs: 5 * MINUTE_MS,
    executionMs: 5 * MINUTE_MS,
    watcherTargetTimeframe: 'multi',
    triggerTargetTimeframe: '5m'
  }),
  spot: Object.freeze({
    autoscanMs: 15 * MINUTE_MS,
    watcherMs: 3.5 * MINUTE_MS,
    triggerMs: 5 * MINUTE_MS,
    executionMs: 5 * MINUTE_MS,
    watcherTargetTimeframe: 'multi',
    triggerTargetTimeframe: '5m'
  })
});

function addEvents(eventMap, startTime, endTime, anchorTime, intervalMs, phase) {
  const firstIndex = Math.max(1, Math.ceil((startTime - anchorTime) / intervalMs));
  for (let index = firstIndex; ; index += 1) {
    const timestamp = anchorTime + index * intervalMs;
    if (timestamp > endTime) break;
    if (timestamp <= startTime) continue;
    if (!eventMap.has(timestamp)) eventMap.set(timestamp, new Set());
    eventMap.get(timestamp).add(phase);
  }
}

export function buildOperationalReplayTimeline({
  startTime,
  endTime,
  marketType = 'futures',
  anchorTime = startTime
} = {}) {
  const start = Number(startTime);
  const end = Number(endTime);
  const anchor = Number(anchorTime);
  if (![start, end, anchor].every(Number.isFinite) || end <= start) {
    throw new Error('Janela do relogio operacional invalida');
  }
  const market = String(marketType).toLowerCase() === 'spot' ? 'spot' : 'futures';
  const clocks = PRODUCTION_REPLAY_CLOCKS[market];
  const events = new Map();
  addEvents(events, start, end, anchor, clocks.autoscanMs, 'AUTOSCAN');
  addEvents(events, start, end, anchor, clocks.watcherMs, 'WATCHER');
  addEvents(events, start, end, anchor, clocks.triggerMs, 'TRIGGER');
  addEvents(events, start, end, anchor, clocks.executionMs, 'EXECUTION');

  return Array.from(events.entries())
    .sort(([a], [b]) => a - b)
    .map(([timestamp, phases]) => ({
      timestamp,
      phases: Array.from(phases).sort(),
      targets: {
        watcher: clocks.watcherTargetTimeframe,
        trigger: clocks.triggerTargetTimeframe
      }
    }));
}

export function describeOperationalReplayClocks(marketType = 'futures') {
  const market = String(marketType).toLowerCase() === 'spot' ? 'spot' : 'futures';
  return { marketType: market, ...PRODUCTION_REPLAY_CLOCKS[market] };
}
