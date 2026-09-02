import test from 'node:test';
import assert from 'node:assert/strict';
import { getEliteSignals, rankAssets } from '../services/scanner/ranking.js';

function signal(overrides = {}) {
  return {
    symbol: 'TEST/USDT:USDT',
    rawSignal: 'LONG',
    confidenceScore: 88,
    score100: 88,
    volume24h: 5_000_000,
    isExecutable: true,
    signalStage: 'EXECUTABLE',
    tradeStrategy: { hasStructuralTarget: true },
    executionBlockers: [],
    ...overrides
  };
}

test('rankAssets prioritizes pullback-ready timing over stretched continuation with higher raw score', () => {
  const stretched = signal({
    symbol: 'CHASE/USDT:USDT',
    confidenceScore: 94,
    executionPlan: {
      entryTiming: {
        phase: 'EARLY_CONTINUATION_WAIT_PULLBACK',
        action: 'WAIT_PULLBACK',
        presentation: { tag: 'WAIT_PULLBACK' }
      }
    }
  });
  const pullbackReady = signal({
    symbol: 'PULLBACK/USDT:USDT',
    confidenceScore: 82,
    executionPlan: {
      entryTiming: {
        phase: 'IDEAL_PULLBACK_ENTRY',
        action: 'FULL_ALLOWED',
        presentation: { tag: 'PULLBACK_READY' }
      }
    }
  });

  const ranked = rankAssets([stretched, pullbackReady]);

  assert.equal(ranked[0].symbol, 'PULLBACK/USDT:USDT');
});

test('getEliteSignals blocks executable continuation when timing says wait pullback', () => {
  const elite = getEliteSignals([
    signal({
      executionPlan: {
        entryTiming: {
          phase: 'TOO_LATE_WAIT_PULLBACK',
          action: 'WAIT_PULLBACK',
          presentation: { tag: 'CONTINUATION_EXTENDED' }
        }
      }
    })
  ], 85);

  assert.equal(elite.length, 0);
});
