import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAuditMarkdownReport,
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
});
