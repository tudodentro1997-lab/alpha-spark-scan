import assert from 'node:assert/strict';
import test from 'node:test';

import { runCharacterization } from './run_snapshot_characterization.mjs';

const reportPromise = runCharacterization();

test('compara os tres fluxos em vinte cenarios sem fontes futuras ou ao vivo', async () => {
  const report = await reportPromise;

  assert.equal(report.scenarioDefinitions, 21);
  assert.equal(report.observations, 22);
  for (const row of report.results) {
    assert.equal(row.inputIntegrity.allCandlesDeclaredClosed, true);
    assert.equal(row.inputIntegrity.liveNewsUsed, false);
    assert.equal(row.inputIntegrity.liveOrderBookUsed, false);
    assert.equal(row.inputIntegrity.generativeAiUsed, false);
    assert.equal(row.inputIntegrity.derivativesSource, 'DISABLED_FOR_AUDIT');
    assert.ok(row.inputIntegrity.manualAnalyzedUntil <= row.inputIntegrity.lastRaw1hTimestamp);
    if (row.autoscan) assert.ok(row.inputIntegrity.autoscanAnalyzedUntil <= row.inputIntegrity.lastRaw1hTimestamp);
  }
});

test('o mesmo simbolo e observado separadamente em Spot e Futures', async () => {
  const report = await reportPromise;
  const rows = report.results.filter(row => row.scenario === 'same_symbol_spot_futures');

  assert.deepEqual(rows.map(row => row.marketType).sort(), ['futures', 'spot']);
});

test('o hard blocker de alto score nao atravessa o contrato de sinais automaticos', async () => {
  const report = await reportPromise;
  const row = report.results.find(item => item.scenario === 'hard_blocker_high_score');

  assert.equal(row.manual.score, 95);
  assert.equal(row.autoscan?.score, 95);
  assert.equal(row.autoSignal, null);
});

test('o threshold publico de score e caracterizado em 69, 70 e 71', async () => {
  const report = await reportPromise;
  const byId = Object.fromEntries(report.results.map(row => [row.scenario, row]));

  assert.equal(byId.score_below_threshold.autoSignal, null);
  assert.equal(byId.score_at_threshold.autoSignal?.score, 70);
  assert.equal(byId.score_above_threshold.autoSignal?.score, 71);
});
