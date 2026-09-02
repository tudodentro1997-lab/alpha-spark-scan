import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildAutoscan5mShadowSnapshot,
  recordAutoscan5mShadowSnapshot,
  summarizeAutoscan5mShadowSnapshots
} from '../services/scanner/autoscan5mShadowRecorder.js';

function analysis(timeframe, overrides = {}) {
  return {
    symbol: 'BTC/USDT',
    executionTF: timeframe,
    rawSignal: 'LONG',
    signalStage: 'ENTRY',
    isExecutable: true,
    confidenceScore: timeframe === '5m' ? 78 : 82,
    entryPrice: 100,
    stopLoss: 98,
    takeProfit1: 104,
    targetPlanType: 'structural',
    tradeStrategy: { hasStructuralTP1: true },
    tradePlan: {
      planExecutionApproved: true,
      entry: { price: 100 },
      stop: { price: 98 },
      targets: [{ price: 104, structural: true }]
    },
    marketSnapshot: { timestamp: timeframe === '5m' ? 1_786_300_000_000 : 1_786_299_100_000, currentPrice: 100 },
    antiRepaintLedger: { verdict: { repaintRisk: false }, warnings: [] },
    ...overrides
  };
}

describe('autoscan5mShadowRecorder', () => {
  it('congela 5m e baseline 15m sem outcome futuro', () => {
    const snapshot = buildAutoscan5mShadowSnapshot({
      candidate5m: analysis('5m'),
      baseline15m: analysis('15m'),
      mode: 'shadow',
      capturedAt: '2026-08-09T12:00:00.000Z'
    });

    assert.equal(snapshot.version, 'autoscan-5m-shadow-v1');
    assert.equal(snapshot.alignment, 'ALIGNED');
    assert.equal(snapshot.candidate5m.timeframe, '5m');
    assert.equal(snapshot.baseline15m.timeframe, '15m');
    assert.equal(snapshot.outcome, null);
    assert.equal(snapshot.evaluation.status, 'PENDING_FUTURE_CANDLES');
  });

  it('registra append-only e deduplica apenas no resumo', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autoscan5m-shadow-'));
    const filePath = path.join(dir, 'snapshots.jsonl');
    const input = {
      candidate5m: analysis('5m'),
      baseline15m: analysis('15m'),
      mode: 'shadow',
      capturedAt: '2026-08-09T12:00:00.000Z'
    };

    try {
      const first = recordAutoscan5mShadowSnapshot(input, { filePath });
      const originalFirstLine = fs.readFileSync(filePath, 'utf8').split(/\r?\n/)[0];
      const second = recordAutoscan5mShadowSnapshot(input, { filePath });
      fs.appendFileSync(filePath, '{linha-incompleta}\n', 'utf8');
      const summary = summarizeAutoscan5mShadowSnapshots({ filePath });

      assert.equal(first.recorded, true);
      assert.equal(second.recorded, true);
      assert.equal(first.snapshotId, second.snapshotId);
      assert.equal(fs.readFileSync(filePath, 'utf8').split(/\r?\n/)[0], originalFirstLine);
      assert.equal(summary.totalRows, 2);
      assert.equal(summary.independentSnapshots, 1);
      assert.equal(summary.pendingOutcomes, 1);
      assert.deepEqual(summary.byMode, { shadow: 1 });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('registra conflito direcional sem transforma-lo em resultado', () => {
    const snapshot = buildAutoscan5mShadowSnapshot({
      candidate5m: analysis('5m', { rawSignal: 'SHORT' }),
      baseline15m: analysis('15m', { rawSignal: 'LONG' })
    });

    assert.equal(snapshot.alignment, 'CONFLICT');
    assert.equal(snapshot.outcome, null);
  });

  it('uses the real anti-repaint ledger lastClosedTime for stable candle identity', () => {
    const first = buildAutoscan5mShadowSnapshot({
      candidate5m: analysis('5m', {
        marketSnapshot: { asOfTime: 1_786_300_000_000, currentPrice: 100 },
        antiRepaintLedger: {
          timeframes: { '5m': { lastClosedTime: 1_786_299_700_000 } },
          verdict: { repaintRisk: 'low' },
          warnings: []
        }
      }),
      baseline15m: analysis('15m'),
      capturedAt: '2026-08-09T12:00:01.000Z'
    });
    const second = buildAutoscan5mShadowSnapshot({
      candidate5m: analysis('5m', {
        marketSnapshot: { asOfTime: 1_786_300_000_000, currentPrice: 100 },
        antiRepaintLedger: {
          timeframes: { '5m': { lastClosedTime: 1_786_299_700_000 } },
          verdict: { repaintRisk: 'low' },
          warnings: []
        }
      }),
      baseline15m: analysis('15m'),
      capturedAt: '2026-08-09T12:04:59.000Z'
    });

    assert.equal(first.candidate5m.antiRepaint.candleTimestamp, 1_786_299_700_000);
    assert.equal(first.snapshotId, second.snapshotId);
  });
});
