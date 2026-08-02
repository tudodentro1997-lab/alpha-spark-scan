import fs from 'node:fs';
import path from 'node:path';

const input = process.argv[2];
const gapMinutes = Number(process.argv[3] || 60);

if (!input) {
  throw new Error('Usage: node backend/scripts/summarizeOperationalScoutReplay.mjs <replay.json> [gapMinutes]');
}
if (!Number.isFinite(gapMinutes) || gapMinutes <= 0) {
  throw new Error('gapMinutes must be a positive number');
}

function countBy(values = []) {
  return values.reduce((counts, value) => {
    const key = value || 'UNKNOWN';
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, {});
}

function primaryEconomicEvents(events = []) {
  const groups = [];
  const maxGapMs = gapMinutes * 60 * 1000;
  for (const event of [...events].sort((a, b) => a.timestamp - b.timestamp)) {
    const previous = groups[groups.length - 1];
    const sameThesis = previous &&
      previous.side === event.side &&
      previous.setup === event.setup &&
      event.timestamp - previous.lastTimestamp <= maxGapMs;
    if (!sameThesis) {
      groups.push({
        side: event.side,
        setup: event.setup,
        lastTimestamp: event.timestamp,
        primary: event
      });
      continue;
    }
    previous.lastTimestamp = event.timestamp;
  }
  return groups.map(group => group.primary);
}

function summarizeEvents(events = []) {
  const primary = primaryEconomicEvents(events);
  return {
    observations: events.length,
    economicEvents: primary.length,
    outcomes: countBy(primary.map(event => event.outcome24h?.result)),
    blockers: countBy(primary.map(event => event.scoutBlockReason)),
    setups: countBy(primary.map(event => event.setup))
  };
}

const replayPath = path.resolve(process.cwd(), input);
const replay = JSON.parse(fs.readFileSync(replayPath, 'utf8'));
const modes = Object.values(replay.modes || {}).map(mode => {
  const clock = mode.replayClock || {};
  const scoutEvents = clock.intermediateScoutEvents || [];
  return {
    key: mode.key,
    label: mode.label,
    decisions: mode.decisionsCount,
    executionTicks: clock.executionTicks,
    watcherEvaluations: clock.watcherEvaluations,
    microTriggerEvaluations: clock.microTriggerEvaluations,
    microConfirmed: clock.intermediateMicroConfirmed,
    scoutReady: clock.intermediateScoutReady,
    triggersAllowed: clock.intermediateTriggersAllowed,
    tradesOpened: clock.intermediateTradesOpened,
    analysisErrors: clock.operationalTriggerAnalysisErrors,
    allScouts: summarizeEvents(scoutEvents),
    confirmedMicroScouts: summarizeEvents(scoutEvents.filter(event => event.microConfirmed === true)),
    topFullBlockers: (clock.intermediateFullBlockReasons || []).slice(0, 10),
    topScoutBlockers: (clock.intermediateScoutBlockReasons || []).slice(0, 10)
  };
});

console.log(JSON.stringify({
  source: replayPath,
  gapMinutes,
  window: replay.window,
  timeframes: replay.timeframes,
  lookaheadFailures: replay.lookaheadFailures,
  derivativesMode: replay.derivativesMode,
  modes
}, null, 2));
