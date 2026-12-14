import assert from 'node:assert/strict';
import test from 'node:test';
import { annotateEconomicEvents, buildObservationEventId } from './economicEventDeduplicator.js';

function observation(overrides = {}) {
  return {
    timestampMs: Date.parse('2026-06-01T12:00:00Z'),
    symbol: 'BTC/USDT',
    marketType: 'spot',
    mode: 'conservative',
    decisionTimeframe: '15m',
    analysisTargetTimeframe: '15m',
    setup: 'PULLBACK_LONG',
    side: 'LONG',
    entry: 100,
    stop: 98,
    proofHash: 'proof-a',
    lookaheadPass: true,
    ...overrides
  };
}

test('eventId is deterministic', () => {
  assert.equal(buildObservationEventId(observation()), buildObservationEventId(observation()));
});

test('groups 15m and 1h observations of the same economic movement without deleting either', () => {
  const rows = annotateEconomicEvents([
    observation(),
    observation({
      timestampMs: Date.parse('2026-06-01T12:30:00Z'),
      decisionTimeframe: '1h',
      analysisTargetTimeframe: '1h',
      entry: 100.2,
      stop: 98.1,
      proofHash: 'proof-b'
    })
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].economicEventId, rows[1].economicEventId);
  assert.equal(rows.filter(row => row.isPrimaryObservation).length, 1);
  assert.equal(rows.find(row => !row.isPrimaryObservation).duplicateOf, rows.find(row => row.isPrimaryObservation).eventId);
});

test('does not group different directions or materially different structures', () => {
  const rows = annotateEconomicEvents([
    observation(),
    observation({ side: 'SHORT', proofHash: 'proof-b' }),
    observation({ entry: 108, stop: 104, proofHash: 'proof-c' })
  ]);
  assert.equal(new Set(rows.map(row => row.economicEventId)).size, 3);
});

test('never groups neutral or unknown observations into an economic trade event', () => {
  const rows = annotateEconomicEvents([
    observation({ side: 'NO_TRADE', setup: 'UNKNOWN', proofHash: 'neutral-a' }),
    observation({ side: 'NO_TRADE', setup: 'UNKNOWN', proofHash: 'neutral-b', timestampMs: Date.parse('2026-06-01T12:15:00Z') })
  ]);
  assert.equal(new Set(rows.map(row => row.economicEventId)).size, 2);
  assert.ok(rows.every(row => row.isPrimaryObservation));
});
