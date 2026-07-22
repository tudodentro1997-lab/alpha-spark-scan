import fs from 'node:fs';
import path from 'node:path';
import { annotateEconomicEvents, ECONOMIC_EVENT_DEDUPLICATION_POLICY } from '../src/backtest/economicEventDeduplicator.js';

const inputs = [];
let output = null;
for (const arg of process.argv.slice(2)) {
  if (arg.startsWith('--input=')) inputs.push(path.resolve(arg.slice('--input='.length)));
  else if (arg.startsWith('--output=')) output = path.resolve(arg.slice('--output='.length));
}
if (!inputs.length || !output) throw new Error('ECONOMIC_EVENT_INDEX_ARGUMENTS_REQUIRED');

const observations = inputs.flatMap(file => fs.readFileSync(file, 'utf8')
  .split(/\r?\n/)
  .filter(Boolean)
  .map(line => JSON.parse(line)));
const annotated = annotateEconomicEvents(observations);
const groups = new Map();
for (const row of annotated) {
  if (!groups.has(row.economicEventId)) groups.set(row.economicEventId, []);
  groups.get(row.economicEventId).push(row);
}
const summary = {
  schema: 'gate-zero-economic-event-index-v1',
  policy: ECONOMIC_EVENT_DEDUPLICATION_POLICY,
  sourceFiles: inputs.map(file => path.basename(file)).sort(),
  observations: annotated.length,
  uniqueObservationIds: new Set(annotated.map(row => row.eventId)).size,
  economicEvents: groups.size,
  duplicateObservations: annotated.filter(row => !row.isPrimaryObservation).length,
  crossTimeframeEvents: [...groups.values()].filter(rows => new Set(rows.map(row => row.analysisTargetTimeframe)).size > 1).length,
  crossModeEvents: [...groups.values()].filter(rows => new Set(rows.map(row => row.mode)).size > 1).length,
  lookaheadFailures: annotated.filter(row => row.lookaheadPass === false).length
};
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
console.log(JSON.stringify(summary, null, 2));

