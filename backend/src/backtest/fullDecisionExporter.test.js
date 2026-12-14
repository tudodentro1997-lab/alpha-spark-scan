import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildFullDecisionRows, exportFullReplayDataset } from './fullDecisionExporter.js';

const audit = {
  dataUsedUntil: '2026-01-01T00:00:00.000Z',
  proofHash: 'abc123',
  lookahead: { inputPass: true, auditPass: true },
  dataIntegrity: { byTimeframe: { '15m': { lastClose: '2026-01-01T00:00:00.000Z' } } },
  indicators: { '15m': { rsi14: 45, adx14: { value: 22 } } },
  analysisSummary: {
    setupType: 'PULLBACK_SHORT',
    entryTimingPhase: 'EARLY_EXPANSION',
    marketContext: 'TREND',
    dominantRegime: 'BEARISH',
    regimeAction: 'VALID'
  }
};

function fixture() {
  return {
    version: 'fixture-v1',
    marketType: 'spot',
    decisionTimeframe: '15m',
    lookaheadFailures: 0,
    window: { startIso: '2026-01-01', endIso: '2026-01-02' },
    modes: [{
      key: 'conservative',
      label: 'Conservador',
      decisionsCount: 2,
      rejectedSummary: { total: 1 },
      decisions: [
        {
          timestamp: '2026-01-01T00:00:00.000Z', timestampMs: 1000, symbol: 'ETH/USDT',
          decision: 'SHORT', score: 70, setup: 'PULLBACK_SHORT', entry: 100, stopLoss: 102,
          takeProfit1: 96, takeProfit2: 94, takeProfit3: 92, filtersPassed: ['ADX'], filtersBlocked: [],
          marketContext: 'TREND', dataUsedUntil: '2026-01-01T00:00:00.000Z', replayAudit: audit
        },
        {
          timestamp: '2026-01-01T00:15:00.000Z', timestampMs: 2000, symbol: 'SOL/USDT',
          decision: 'LONG', score: 61, setup: 'PULLBACK_LONG', entry: 50, stopLoss: 49,
          takeProfit1: 52, filtersPassed: [], filtersBlocked: ['LATE'], marketContext: 'TREND',
          dataUsedUntil: '2026-01-01T00:15:00.000Z', replayAudit: audit
        }
      ],
      rejected: [{
        timestamp: '2026-01-01T00:15:00.000Z', timestampMs: 2000, symbol: 'SOL/USDT',
        sideCandidate: 'LONG', reasonBlocked: 'LATE_ENTRY', filter: 'TIMING', score: 61, replayAudit: audit
      }],
      opportunityAuditRows: [{
        timestamp: '2026-01-01T00:00:00.000Z', timestampMs: 1000, symbol: 'ETH/USDT', side: 'SHORT',
        entry: 100, wouldBeExecutable: true, result: 'WIN_TP1', targetHit: true, targetLevel: 'TP1',
        stopHit: false, pnlR: '2.0', maxFavorableR: '2.5', maxAdverseR: '0.3', candlesToResult: 4,
        invalidReason: ''
      }]
    }]
  };
}

test('builds accepted and rejected rows with required fields', () => {
  const result = fixture();
  const mode = result.modes[0];
  const built = buildFullDecisionRows({
    mode,
    marketType: result.marketType,
    decisionTimeframe: result.decisionTimeframe,
    decisions: mode.decisions,
    rejected: mode.rejected,
    opportunityAuditRows: mode.opportunityAuditRows
  });
  assert.equal(built.rows.length, 2);
  assert.equal(built.rows[0].decision, 'EXECUTABLE');
  assert.equal(built.rows[0].riskReward, 2);
  assert.equal(built.rows[0].outcome.resultR, 2);
  assert.equal(built.rows[1].decision, 'REJECTED');
  assert.equal(built.rows[1].rejectionReason, 'LATE_ENTRY');
  assert.equal(built.rows[1].lookaheadPass, true);
  assert.ok(built.rows[1].indicators['15m']);
});

test('exports jsonl files and manifest with matching counts', () => {
  const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'andros-export-'));
  const exported = exportFullReplayDataset({ result: fixture(), outputDir, prefix: 'fixture' });
  assert.equal(exported.manifest.completenessPass, true);
  assert.equal(exported.manifest.modes[0].decisionsExpected, 2);
  assert.equal(exported.manifest.modes[0].decisionsExported, 2);
  assert.equal(exported.manifest.modes[0].rejectedExpected, 1);
  assert.ok(fs.existsSync(exported.manifestPath));
  assert.equal(fs.readFileSync(exported.manifest.modes[0].files.decisions, 'utf8').trim().split('\n').length, 2);
});

test('fails when compact replay truncated decision rows', () => {
  const result = fixture();
  result.modes[0].decisions = [];
  const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'andros-export-'));
  assert.throws(
    () => exportFullReplayDataset({ result, outputDir }),
    /FULL_EXPORT_DECISIONS_TRUNCATED/
  );
});
