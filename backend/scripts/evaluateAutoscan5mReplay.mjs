import fs from 'fs';
import path from 'path';
import {
  evaluateAutoscan5mShadowSnapshot,
  summarizeAutoscan5mOutcomes
} from '../src/services/scanner/autoscan5mShadowEvaluator.js';

function readRecords(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  if (!raw) return [];
  if (raw.startsWith('[')) return JSON.parse(raw);
  return raw.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
}

const snapshotPath = process.argv[2];
const candlesPath = process.argv[3];
const roundTripCostPct = Number(process.argv[4] || 0);

if (!snapshotPath || !candlesPath) {
  process.stderr.write('Uso: node backend/scripts/evaluateAutoscan5mReplay.mjs <snapshots.jsonl> <candles.json> [custo_pct]\n');
  process.exitCode = 1;
} else {
  const snapshots = readRecords(path.resolve(snapshotPath));
  const candlesPayload = JSON.parse(fs.readFileSync(path.resolve(candlesPath), 'utf8'));
  const firstById = new Map();
  for (const snapshot of snapshots) {
    if (!firstById.has(snapshot.snapshotId)) firstById.set(snapshot.snapshotId, snapshot);
  }
  const outcomes = [...firstById.values()].map(snapshot => {
    const candles = Array.isArray(candlesPayload)
      ? candlesPayload
      : candlesPayload[snapshot.symbol] || candlesPayload[String(snapshot.symbol || '').replace('/', '')] || [];
    return evaluateAutoscan5mShadowSnapshot(snapshot, candles, { roundTripCostPct });
  });
  process.stdout.write(`${JSON.stringify({
    source: { snapshotPath: path.resolve(snapshotPath), candlesPath: path.resolve(candlesPath), roundTripCostPct },
    summary: summarizeAutoscan5mOutcomes(outcomes),
    outcomes
  }, null, 2)}\n`);
}
