import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPreIgnitionShadowSnapshot,
  selectPreIgnitionShadowCandidates
} from '../services/scanner/preIgnitionShadow.js';

test('pre-ignition shadow selects liquid quiet assets without requiring 1.2 percent movement', () => {
  const selected = selectPreIgnitionShadowCandidates([
    { base: 'QUIET', volume24h: 2_000_000, change24h: 0.3, spreadPct: 0.1 },
    { base: 'MOVER', volume24h: 2_000_000, change24h: 2.1, spreadPct: 0.1 },
    { base: 'USDC', volume24h: 20_000_000, change24h: 0.01, spreadPct: 0.01 },
    { base: 'DRY', volume24h: 100_000, change24h: 0.2, spreadPct: 0.1 }
  ]);

  assert.deepEqual(selected.map(asset => asset.base), ['QUIET']);
  assert.equal(selected[0].preIgnitionShadowOnly, true);
});

test('pre-ignition snapshot can never publish, enter Radar or execute', () => {
  const snapshot = buildPreIgnitionShadowSnapshot({
    symbol: 'QUIET/USDT',
    marketType: 'futures',
    analysisPrice: 10,
    asset: { base: 'QUIET', change24h: 0.4, volume24h: 1_000_000 },
    nexusAlphaRoute: {
      key: 'PRE_IGNITION',
      state: 'PRE_IGNITION_WATCH',
      direction: 'LONG',
      reason: 'Compressao observada.'
    },
    movementLifecycle: { phase: 'COMPRESSION' }
  }, { observedAt: '2026-08-19T12:00:00.000Z' });

  assert.equal(snapshot.qualified, true);
  assert.equal(snapshot.operational, false);
  assert.equal(snapshot.canPublish, false);
  assert.equal(snapshot.canEnterRadar, false);
  assert.equal(snapshot.canExecute, false);
  assert.equal(Object.hasOwn(snapshot, 'candles'), false);
});
