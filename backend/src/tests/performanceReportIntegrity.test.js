import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAuditMarkdownReport,
  buildMarkdownReport,
  getReplayEvidenceVerdict,
  getValidationStatus
} from '../backtest/performanceReport.js';

function resultWithTrades(trades) {
  return {
    generatedAt: '2026-08-19T12:00:00.000Z',
    window: { startIso: '2026-08-01T00:00:00.000Z', endIso: '2026-08-19T00:00:00.000Z' },
    symbols: [{ symbol: 'BTC/USDT' }],
    modes: [{
      label: 'Nexus',
      summary: {
        trades,
        finalCapital: 100,
        winRate: 50,
        profitFactor: 1.2,
        returnPct: 0,
        maxDrawdownPct: 2
      },
      bySymbol: []
    }]
  };
}

test('audit report marks fewer than 100 closed trades as insufficient without fixed grades', () => {
  const report = buildAuditMarkdownReport(resultWithTrades(12), {
    aggregate: {},
    rejectedStats: { unresolved: 50 },
    slTpStats: {},
    errorClassification: {}
  });

  assert.match(report, /INSUFFICIENT_SAMPLE/);
  assert.match(report, /Não há amostra suficiente/);
  assert.doesNotMatch(report, /NOTA GERAL/);
  assert.doesNotMatch(report, /Detecção de Manipulação.*70\/100/);
  assert.match(report, /NÃO APROVADO PARA OPERAÇÃO REAL/);
});

test('validation status requires both a large sample and out-of-sample validation', () => {
  assert.equal(getValidationStatus(99, true), 'INSUFFICIENT_SAMPLE');
  assert.equal(getValidationStatus(100, false), 'EXPERIMENTAL');
  assert.equal(getValidationStatus(300, false), 'EXPERIMENTAL');
  assert.equal(getValidationStatus(300, true), 'VALIDATED');
  assert.match(getReplayEvidenceVerdict({ trades: 48 }, 'Cacador'), /INSUFFICIENT_SAMPLE: Cacador fechou 48\/100/);
  assert.equal(getReplayEvidenceVerdict({ trades: 100 }, 'Cacador'), null);
});

test('replay report labels short setup samples as insufficient and exposes strict fill outcomes', () => {
  const report = buildMarkdownReport({
    window: { startIso: '2026-08-01T00:00:00.000Z', endIso: '2026-08-31T00:00:00.000Z' },
    lookaheadFailures: 0,
    modes: [{
      label: 'Nexus',
      summary: { initialCapital: 100, finalCapital: 101, netPnl: 1, returnPct: 1, trades: 4, wins: 3, losses: 1, breakEven: 0, winRate: 75, profitFactor: 2, expectancy: 0.25, maxDrawdownPct: 1, avgR: 0.2 },
      costs: { fees: 0.1, slippage: 0.1 },
      orderMetrics: { submitted: 4, filled: 2, fillRatePct: 50, expired: 1, invalidatedBeforeFill: 0, ambiguous: 1 },
      bySymbol: [],
      bySetup: [{ key: 'PULLBACK_LONG', trades: 4, winRate: 75, profitFactor: 2, pnl: 1 }],
      rejected: []
    }]
  });

  assert.match(report, /Amostra insuficiente \(4\/100\)/);
  assert.match(report, /Taxa de preenchimento: 50\.00%/);
  assert.doesNotMatch(report, /Edge promissor/);
});
