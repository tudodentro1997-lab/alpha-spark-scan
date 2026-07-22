import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildFullDecisionRows, exportFullReplayDataset } from './fullDecisionExporter.js';

function audit(proofHash) {
  return {
    dataUsedUntil: '2026-01-01T00:00:00.000Z',
    proofHash,
    lookaheadPass: true,
    engineHash: 'engine-1',
    configHash: 'config-1',
    indicators: { '15m': { rsi14: 45, adx14: { value: 22 } } },
    analysisSummary: {
      setupType: 'PULLBACK_SHORT',
      entryTimingPhase: 'EARLY_EXPANSION',
      dominantRegime: 'BEARISH'
    }
  };
}

function fixture() {
  return {
    version: 'fixture-v2',
    marketType: 'spot',
    decisionTimeframe: '15m',
    analysisTargetTimeframe: '15m',
    executionTimeframe: '5m',
    indicatorVersions: { adx: 'WILDER_V2' },
    derivativesMode: 'disabled',
    derivativesSource: 'DISABLED_FOR_REPLAY',
    syntheticDerivativesUsed: false,
    lookaheadFailures: 0,
    seed: 0,
    window: { start: 1, end: 3, warmupStart: 0 },
    symbols: [{ symbol: 'ETH/USDT' }, { symbol: 'SOL/USDT' }],
    reproducibility: {
      gitCommit: 'abc', branch: 'research/test', nodeVersion: process.version,
      operatingSystem: 'test', timezone: 'UTC'
    },
    modes: [{
      key: 'conservative',
      label: 'Conservador',
      decisionsCount: 2,
      rejectedSummary: { total: 1 },
      opportunitiesCount: 1,
      decisions: [
        {
          eventId: 'event-1', timestamp: '2026-01-01T00:00:00.000Z', timestampMs: 1000, symbol: 'ETH/USDT',
          decision: 'SHORT', score: 70, setup: 'PULLBACK_SHORT', entry: 100, stopLoss: 102,
          takeProfit1: 96, filtersPassed: ['ADX'], filtersBlocked: [], replayAudit: audit('proof-1')
        },
        {
          eventId: 'event-2', timestamp: '2026-01-01T00:15:00.000Z', timestampMs: 2000, symbol: 'SOL/USDT',
          decision: 'LONG', score: 61, setup: 'PULLBACK_LONG', entry: 50, stopLoss: 49,
          takeProfit1: 52, filtersPassed: [], filtersBlocked: ['LATE'], replayAudit: audit('proof-2')
        }
      ],
      rejected: [{
        timestamp: '2026-01-01T00:15:00.000Z', timestampMs: 2000, symbol: 'SOL/USDT',
        sideCandidate: 'LONG', reasonBlocked: 'LATE_ENTRY', filter: 'TIMING', score: 61, replayAudit: audit('proof-2')
      }],
      opportunityAuditRows: [{
        timestamp: '2026-01-01T00:00:00.000Z', timestampMs: 1000, symbol: 'ETH/USDT', side: 'SHORT',
        entry: 100, wouldBeExecutable: true, result: 'WIN_TP1'
      }],
      trades: [{
        eventId: 'event-1', signalTimestamp: 1000, entryTimestamp: 1100, entry: 100, entryFill: 100.1,
        entryFee: 0.1, fees: 0.2, slippageCost: 0.1, initialRiskUsd: 2, maxFavorableR: 2.2,
        maxAdverseR: 0.3, partials: [{ label: 'TP1', price: 96 }], closeReason: 'TP1',
        exitTimestamp: 3000, exitPrice: 96, grossPnl: 2.4, resultR: 1.1, candlesHeld: 3
      }]
    }]
  };
}

test('builds complete decision rows and preserves every observation', () => {
  const result = fixture();
  const mode = result.modes[0];
  const rows = buildFullDecisionRows({ mode, result, decisions: mode.decisions, rejected: mode.rejected });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].executionTimeframe, '5m');
  assert.equal(rows[0].indicatorVersions.adx, 'WILDER_V2');
  assert.equal(rows[1].rejected, true);
  assert.equal(rows[1].rejectionReason, 'LATE_ENTRY');
  assert.ok(rows.every(row => row.eventId && row.economicEventId));
});

test('exports all six required files with reconciled counts', () => {
  const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'andros-export-'));
  const exported = exportFullReplayDataset({ result: fixture(), outputDir, prefix: 'fixture' });
  assert.equal(exported.manifest.status, 'COMPLETE');
  assert.equal(exported.manifest.completenessPass, true);
  const mode = exported.manifest.modes[0];
  assert.equal(mode.decisionsExported, 2);
  assert.equal(mode.rejectedExported, 1);
  assert.equal(mode.opportunitiesExported, 1);
  assert.equal(mode.fillsExported, 1);
  assert.equal(mode.outcomesExported, 1);
  for (const name of ['decisions', 'opportunities', 'rejected', 'fills', 'outcomes']) {
    assert.ok(fs.existsSync(mode.files[name]));
  }
  assert.ok(fs.existsSync(exported.manifestPath));
});

test('produces deterministic event ids, file hashes and dataset hash', () => {
  const first = exportFullReplayDataset({ result: fixture(), outputDir: fs.mkdtempSync(path.join(os.tmpdir(), 'andros-export-a-')) });
  const second = exportFullReplayDataset({ result: fixture(), outputDir: fs.mkdtempSync(path.join(os.tmpdir(), 'andros-export-b-')) });
  assert.deepEqual(first.manifest.modes[0].hashes, second.manifest.modes[0].hashes);
  assert.equal(first.manifest.deterministicHash, second.manifest.deterministicHash);
});

test('fails with a FAILED manifest when compact replay truncates decisions', () => {
  const result = fixture();
  result.modes[0].decisions = [];
  const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'andros-export-'));
  assert.throws(() => exportFullReplayDataset({ result, outputDir }), error => {
    assert.match(error.message, /DECISIONS_COUNT_MISMATCH/);
    assert.equal(error.manifest.status, 'FAILED');
    assert.ok(fs.existsSync(error.manifestPath));
    return true;
  });
});

test('fails on duplicate event id, reused proof hash and lookahead failure', () => {
  const result = fixture();
  result.modes[0].decisions[1].eventId = 'event-1';
  result.modes[0].decisions[1].replayAudit.proofHash = 'proof-1';
  result.modes[0].decisions[1].replayAudit.lookaheadPass = false;
  assert.throws(
    () => exportFullReplayDataset({ result, outputDir: fs.mkdtempSync(path.join(os.tmpdir(), 'andros-export-')) }),
    /DUPLICATE_EVENT_ID|PROOF_HASH_REUSED|LOOKAHEAD_FAILURE/
  );
});

test('fails when rejected or opportunity exports are truncated', () => {
  const rejected = fixture();
  rejected.modes[0].rejected = [];
  assert.throws(
    () => exportFullReplayDataset({ result: rejected, outputDir: fs.mkdtempSync(path.join(os.tmpdir(), 'andros-export-')) }),
    /REJECTED_COUNT_MISMATCH/
  );

  const opportunities = fixture();
  opportunities.modes[0].opportunityAuditRows = [];
  assert.throws(
    () => exportFullReplayDataset({ result: opportunities, outputDir: fs.mkdtempSync(path.join(os.tmpdir(), 'andros-export-')) }),
    /OPPORTUNITIES_COUNT_MISMATCH/
  );
});

test('fails when fills or outcomes reference an unknown event', () => {
  const result = fixture();
  result.modes[0].trades[0].eventId = 'orphan-event';
  assert.throws(
    () => exportFullReplayDataset({ result, outputDir: fs.mkdtempSync(path.join(os.tmpdir(), 'andros-export-')) }),
    /ORPHAN_EVENT_REFERENCE/
  );
});

test('fails independently on reused proof hashes and lookahead failures', () => {
  const proof = fixture();
  proof.modes[0].decisions[1].replayAudit.proofHash = 'proof-1';
  assert.throws(
    () => exportFullReplayDataset({ result: proof, outputDir: fs.mkdtempSync(path.join(os.tmpdir(), 'andros-export-')) }),
    /PROOF_HASH_REUSED/
  );

  const lookahead = fixture();
  lookahead.modes[0].decisions[1].replayAudit.lookaheadPass = false;
  assert.throws(
    () => exportFullReplayDataset({ result: lookahead, outputDir: fs.mkdtempSync(path.join(os.tmpdir(), 'andros-export-')) }),
    /LOOKAHEAD_FAILURE/
  );
});
