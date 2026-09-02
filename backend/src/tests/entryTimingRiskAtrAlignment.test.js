import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyEntryTiming } from '../services/analysis/entryTimingEngine.js';

function classify({ currentPrice, atr }) {
  return classifyEntryTiming({
    signal: 'LONG',
    currentPrice,
    plannedEntry: 100,
    stopLoss: 99,
    atr,
    stages: {
      stage1: { trend: 'bullish', phase: 'impulse', bos: true },
      earlyMove: { direction: 'LONG', score: 64, scoutBias: false, metrics: { extended: false } },
      movementLifecycle: {
        direction: 'LONG',
        phase: 'CONTINUATION_ENTRY',
        shouldWatch: true,
        allowsScout: true,
        blocksChase: false,
        scores: { lateEntryRisk: 35 }
      }
    },
    executionQuality: {
      timingScore: 68,
      warnings: [],
      metrics: { entryZoneDistancePct: 0.004 }
    },
    tradeContext: { tradeType: 'LONG_CONTINUATION' },
    marketRegime: { dominantRegime: 'TREND', modules: { trend: { filters: [] } } }
  });
}

test('0.65R consumido abaixo de 1 ATR reduz tamanho sem bloquear como tarde demais', () => {
  const result = classify({ currentPrice: 100.7, atr: 1 });

  assert.notEqual(result.phase, 'TOO_LATE_WAIT_PULLBACK');
  assert.equal(result.blocked, false);
  assert.equal(result.phase, 'SLIGHTLY_LATE_REDUCED_SIZE');
});

test('movimento acima de 1 ATR e 0.65R continua bloqueando chase', () => {
  const result = classify({ currentPrice: 101.1, atr: 1 });

  assert.equal(result.phase, 'TOO_LATE_WAIT_PULLBACK');
  assert.equal(result.blocked, true);
});
