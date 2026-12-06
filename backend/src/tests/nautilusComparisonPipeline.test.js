import test from 'node:test';
import assert from 'node:assert/strict';
import { runNautilusComparison } from '../services/nautilus/nautilusComparisonPipeline.js';

const result = {
  resultVersion: 'andros-nautilus-result-v1', signalId: 'sig-1', runId: 'run-1', mode: 'BACKTEST', status: 'COMPLETED',
  submittedAt: '2026-09-03T12:00:00.000Z', filledAt: '2026-09-03T12:00:00.000Z', closedAt: '2026-09-03T12:05:00.000Z',
  requestedEntry: 100, averageFillPrice: 100.1, filledQuantity: 1, fees: 0.2, slippage: 0.1, exitPrice: 105,
  exitReason: 'TP1', grossPnl: 4.9, netPnl: 4.7, pnlPct: 4.695, pnlR: 0.47, mfe: 5, mae: -1,
  ambiguousIntrabar: false, events: [], dataHash: 'a'.repeat(64), engineVersion: 'nautilus-trader-1.230.0-andros-block2'
};

test('pipeline adapta, compara e notifica somente resultado real validado', async () => {
  let notified = false;
  const response = await runNautilusComparison({
    contract: {}, candles: [], signal: { symbol: 'BTC/USDT' }, androsResult: { averageFillPrice: 100, fees: 0.1, slippage: 0 }
  }, {
    runBacktest: async () => ({ ok: true, data: { result, executionModel: 'REALISTIC', latencyMs: 12 } }),
    notifyResult: async (_signal, normalized, comparison) => {
      notified = normalized.runId === 'run-1' && comparison.reasonCodes.includes('ENTRY_FILL_MISMATCH');
    }
  });
  assert.equal(response.ok, true);
  assert.equal(notified, true);
  assert.ok(response.comparison.reasonCodes.includes('FEE_MISMATCH'));
});

test('pipeline offline retorna fallback sem inventar comparação', async () => {
  const response = await runNautilusComparison({ contract: {}, candles: [] }, {
    runBacktest: async () => ({ ok: false, reason: 'NAUTILUS_UNAVAILABLE' })
  });
  assert.deepEqual(response, { ok: false, reason: 'NAUTILUS_UNAVAILABLE' });
});
