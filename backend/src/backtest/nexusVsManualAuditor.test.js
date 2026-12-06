import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateComparisons } from './nexusVsManualAuditor.js';

function comparison({ nexusSide, nexusCorrect, manualSide, manualCorrect }) {
  return {
    outcome: 'EVALUATED',
    agree: nexusSide === manualSide,
    hasCriticalDivergence: false,
    divergences: [],
    nexus: { side: nexusSide, score: 70, setup: nexusSide === 'NO_TRADE' ? 'NO_TRADE' : 'PULLBACK_LONG' },
    manual: { side: manualSide, score: 70, setup: manualSide === 'NO_TRADE' ? 'NO_TRADE' : 'PULLBACK_LONG' },
    nexusCorrect,
    manualCorrect
  };
}

test('separa acerto direcional de classificacao NO_TRADE', () => {
  const summary = aggregateComparisons([
    comparison({ nexusSide: 'LONG', nexusCorrect: true, manualSide: 'LONG', manualCorrect: true }),
    comparison({ nexusSide: 'NO_TRADE', nexusCorrect: false, manualSide: 'LONG', manualCorrect: true })
  ]);

  assert.equal(summary.nexusDirectionalCount, 1);
  assert.equal(summary.nexusDirectionalCorrectCount, 1);
  assert.equal(summary.nexusDirectionalAccuracy, '100.0');
  assert.equal(summary.nexusNoTradeCount, 1);
  assert.equal(summary.nexusNoTradeQuietRate, '0.0');
  assert.equal(summary.winner, 'NAO_COMPARAVEL');
  assert.ok(summary.setupAccuracy.every(item => item.setup !== 'NO_TRADE'));
  assert.equal(summary.setupAccuracy.reduce((total, item) => total + item.total, 0), 3);
});
