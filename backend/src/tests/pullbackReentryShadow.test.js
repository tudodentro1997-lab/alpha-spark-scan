import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPullbackReentryShadowSnapshot } from '../services/scanner/pullbackReentryShadow.js';

test('pullback shadow records return to value without authorizing execution', () => {
  const snapshot = buildPullbackReentryShadowSnapshot({
    opportunityId: 'opp-1',
    symbol: 'BTC/USDT',
    marketType: 'futures',
    observedAt: '2026-08-19T12:30:00.000Z',
    analysis: { analysisPrice: 100.4 },
    previousPlan: {
      state: 'WAIT_PULLBACK',
      direction: 'LONG',
      pullbackWatch: {
        requestedAt: '2026-08-19T12:00:00.000Z',
        targetPrice: 100,
        invalidation: 95,
        expiresAt: '2026-08-19T16:00:00.000Z'
      }
    },
    currentPlan: { state: 'SCOUT_READY', direction: 'LONG' }
  });

  assert.equal(snapshot.returnedToTarget, true);
  assert.equal(snapshot.wouldReenter, true);
  assert.equal(snapshot.operational, false);
  assert.equal(snapshot.canExecute, false);
});

test('pullback shadow ignores plans that were never waiting for a pullback', () => {
  assert.equal(buildPullbackReentryShadowSnapshot({
    previousPlan: { state: 'WATCHING' },
    currentPlan: { state: 'SCOUT_READY' }
  }), null);
});

test('pullback shadow marks invalidation before any hypothetical reentry', () => {
  const snapshot = buildPullbackReentryShadowSnapshot({
    observedAt: '2026-08-19T12:30:00.000Z',
    analysis: { analysisPrice: 94 },
    previousPlan: {
      state: 'WAIT_PULLBACK',
      direction: 'LONG',
      pullbackWatch: { requestedAt: '2026-08-19T12:00:00.000Z', targetPrice: 100, invalidation: 95 }
    },
    currentPlan: { state: 'SCOUT_READY', direction: 'LONG' }
  });

  assert.equal(snapshot.invalidated, true);
  assert.equal(snapshot.wouldReenter, false);
});
