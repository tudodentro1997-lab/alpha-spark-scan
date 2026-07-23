import assert from 'node:assert/strict';
import test from 'node:test';
import { buildStatisticalClaims } from './statisticalClaims.js';

function row(overrides = {}) {
  return {
    eventId: overrides.eventId,
    engine: overrides.engine || 'MANUAL',
    mode: overrides.mode || 'conservative',
    symbol: overrides.symbol || 'BTC/USDT',
    side: overrides.side || 'LONG',
    setup: overrides.setup || 'PULLBACK_LONG',
    timestamp: new Date(overrides.timestampMs).toISOString(),
    timestampMs: overrides.timestampMs,
    decisionTimeframe: overrides.decisionTimeframe || '15m',
    engineAnalysisTargetTimeframe: overrides.decisionTimeframe || '15m',
    entry: overrides.entry || 100,
    stopLoss: overrides.stopLoss || 98,
    dataUsedUntil: new Date(overrides.timestampMs).toISOString(),
    lookaheadPass: true,
    externalExecutable: true,
    invalidReason: '',
    pnlR: overrides.pnlR ?? 1,
    ...overrides
  };
}

test('same economic movement is collapsed within one engine', () => {
  const rows = [
    row({ eventId: 'm15', timestampMs: 1000, decisionTimeframe: '15m' }),
    row({ eventId: 'm1h', timestampMs: 2000, decisionTimeframe: '1h', entry: 100.1 })
  ];
  const result = buildStatisticalClaims(rows, { startTime: 0, endTime: 10000 });
  assert.equal(result.observations, 2);
  assert.equal(result.primaryEconomicEvents, 1);
  assert.equal(result.duplicatesCollapsed, 1);
});

test('same movement remains separately comparable between engines', () => {
  const rows = [
    row({ eventId: 'manual', engine: 'MANUAL', timestampMs: 1000 }),
    row({ eventId: 'nexus', engine: 'NEXUS', timestampMs: 1000 })
  ];
  const result = buildStatisticalClaims(rows, { startTime: 0, endTime: 10000 });
  assert.equal(result.primaryEconomicEvents, 2);
  assert.equal(result.byEngine.length, 2);
});

test('blind test and concentration gates prevent automatic promotion', () => {
  const rows = [
    row({ eventId: 'cal', timestampMs: 1000, pnlR: 2 }),
    row({ eventId: 'val', timestampMs: 7000, symbol: 'ETH/USDT', pnlR: 1 }),
    row({ eventId: 'blind', timestampMs: 9000, symbol: 'SOL/USDT', pnlR: -1 })
  ];
  const result = buildStatisticalClaims(rows, { startTime: 0, endTime: 10000 });
  assert.equal(result.promotionAllowed, false);
  assert.ok(result.promotionGateViolations.some(value => value.includes('BLIND_EXPECTANCY_NOT_POSITIVE')));
});
