import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyEntryTiming } from '../services/analysis/entryTimingEngine.js';

function continuationInput(overrides = {}) {
  return {
    signal: 'LONG',
    currentPrice: 100.3,
    plannedEntry: 100,
    stopLoss: 98,
    atr: 1,
    stages: {
      stage1: { trend: 'bullish', bos: true },
      earlyMove: { direction: 'LONG', score: 86, scoutBias: true, shouldWatch: true },
      movementLifecycle: {
        direction: 'LONG',
        shouldWatch: true,
        allowsScout: true,
        blocksChase: false,
        phase: 'EARLY_EXPANSION'
      }
    },
    executionQuality: {
      metrics: {
        entryZoneDistancePct: 0.018
      },
      warnings: []
    },
    tradeContext: { tradeType: 'LONG_CONTINUATION' },
    marketRegime: {
      dominantRegime: 'TREND',
      modules: {
        trend: { filters: [{ name: 'bos_confirmed', passed: true }] }
      }
    },
    directionalDecision: { setupType: 'CONTINUATION', signal: 'LONG' },
    ...overrides
  };
}

test('classifyEntryTiming waits pullback when early continuation is away from the operating zone', () => {
  const timing = classifyEntryTiming(continuationInput());

  assert.equal(timing.phase, 'EARLY_CONTINUATION_WAIT_PULLBACK');
  assert.equal(timing.action, 'WAIT_PULLBACK');
  assert.equal(timing.blocked, true);
  assert.ok(timing.blockers.includes('ENTRY_NEEDS_PULLBACK_OR_VWAP_HOLD'));
  assert.equal(timing.presentation.tag, 'WAIT_PULLBACK');
  assert.equal(timing.presentation.shouldHighlight, false);
});

test('classifyEntryTiming allows early continuation scout after a healthy pullback', () => {
  const timing = classifyEntryTiming(continuationInput({
    stages: {
      stage1: { trend: 'bullish', bos: true, phase: 'pullback' },
      earlyMove: { direction: 'LONG', score: 86, scoutBias: true, shouldWatch: true },
      movementLifecycle: {
        direction: 'LONG',
        shouldWatch: true,
        allowsScout: true,
        blocksChase: false,
        phase: 'EARLY_EXPANSION'
      }
    }
  }));

  assert.equal(timing.phase, 'EARLY_CONTINUATION_SCOUT');
  assert.equal(timing.action, 'SCOUT_ALLOWED');
  assert.equal(timing.blocked, false);
  assert.equal(timing.presentation.tag, 'EARLY_CONTINUATION_SCOUT');
  assert.equal(timing.presentation.shouldHighlight, true);
});
