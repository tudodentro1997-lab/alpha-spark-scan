import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildReplayParityGate,
  createHistoricalMarketContextProvider
} from '../backtest/historicalMarketContext.js';
import {
  buildUnavailableDerivatives,
  markDerivativesAvailable
} from '../services/scanner/marketDataAvailability.js';

test('missing derivative data remains unavailable while a real zero remains available', () => {
  const missing = markDerivativesAvailable({ fundingRate: null, openInterest: null });
  const realZero = markDerivativesAvailable({ fundingRate: 0, openInterest: null });

  assert.equal(missing.available, false);
  assert.equal(missing.fundingRate, null);
  assert.equal(realZero.available, true);
  assert.equal(realZero.fundingRate, 0);
  assert.equal(buildUnavailableDerivatives().orderFlow.available, false);
});

test('historical context uses only records at or before asOfTime', () => {
  const asOfTime = Date.UTC(2026, 0, 1, 12, 0, 0);
  const provider = createHistoricalMarketContextProvider({
    source: 'fixture',
    funding: [
      { timestamp: asOfTime - 1_000, fundingRate: 0 },
      { timestamp: asOfTime + 1_000, fundingRate: 0.5 }
    ],
    openInterest: [{ timestamp: asOfTime - 2_000, openInterest: 1_000, oiChangePct: 2 }],
    aggressorTrades: [
      { timestamp: asOfTime - 5_000, side: 'buy', amount: 10, price: 100 },
      { timestamp: asOfTime - 2_000, side: 'sell', amount: 4, price: 99 },
      { timestamp: asOfTime + 1, side: 'sell', amount: 100, price: 80 }
    ],
    newsEvents: [{
      eventTime: asOfTime + 5 * 60_000,
      knownAt: asOfTime - 24 * 60 * 60_000,
      title: 'CPI',
      impact: 'High'
    }]
  });

  const snapshot = provider.getSnapshot(asOfTime);
  assert.equal(snapshot.derivatives.fundingRate, 0);
  assert.equal(snapshot.derivatives.openInterest, 1_000);
  assert.equal(snapshot.derivatives.orderFlow.delta, 6);
  assert.equal(snapshot.derivatives.orderFlow.sampleSize, 2);
  assert.equal(snapshot.newsGuardResult.blocked, true);
  assert.equal(snapshot.integrity.lookaheadPass, true);
  assert.ok(snapshot.integrity.maxDataUsedTimestamp <= asOfTime);
});

test('parity gate refuses full-live claim when production stages or historical sources are absent', () => {
  const provider = createHistoricalMarketContextProvider({});
  const snapshot = provider.getSnapshot(Date.UTC(2026, 0, 1));
  const gate = buildReplayParityGate(snapshot, { closedCandles: true });

  assert.equal(gate.status, 'PARTIAL_PARITY');
  assert.equal(gate.canClaimFullLiveParity, false);
  assert.ok(gate.missing.includes('historicalFlow'));
  assert.ok(gate.missing.includes('autoscanPrefilters'));
});
