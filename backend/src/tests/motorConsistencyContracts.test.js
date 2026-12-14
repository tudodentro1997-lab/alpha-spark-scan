import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMarketIdentityKey, buildSignalCooldownKey } from '../services/marketIdentity.js';
import { canAccessMarket, MARKET_FEATURES } from '../services/marketAccessPolicy.js';
import { normalizeDerivativesContract } from '../services/analysis/derivativesContract.js';
import { normalizeTechnicalDirection } from '../services/analysis/signalDirection.js';
import { CvdStreamService, cvdStreamService } from '../services/cvdStreamService.js';
import { Radar } from '../models/Radar.js';
import { resolveRadarOperationalDecision } from '../services/scanner/radarDecisionContract.js';
import { calibrateFinalScore } from '../services/analysis/scoreCalibration.js';
import { buildManualAnalysisCacheKey } from '../services/manualAnalysisCacheIdentity.js';

test('Spot, Futures and exchanges have independent identities', () => {
  const spot = buildMarketIdentityKey({ exchange: 'binance', marketType: 'spot', symbol: 'BTCUSDT' });
  const futures = buildMarketIdentityKey({ exchange: 'binance', marketType: 'futures', symbol: 'BTC/USDT' });
  const bybit = buildMarketIdentityKey({ exchange: 'bybit', marketType: 'spot', symbol: 'BTC/USDT' });
  assert.notEqual(spot, futures);
  assert.notEqual(spot, bybit);
  assert.notEqual(
    buildSignalCooldownKey({ exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', direction: 'LONG' }),
    buildSignalCooldownKey({ exchange: 'binance', marketType: 'futures', symbol: 'BTC/USDT', direction: 'LONG' }),
  );
});

test('Radar schema uses compound market identity instead of symbol unique', () => {
  assert.equal(Radar.schema.path('symbol').options.unique, undefined);
  const indexes = Radar.schema.indexes().map(([keys, options]) => ({ keys, options }));
  assert.ok(indexes.some(index => index.options.unique === true && index.keys.exchange === 1 && index.keys.marketType === 1 && index.keys.symbol === 1));
});

test('Radar derives canonical identity for legacy-shaped documents', async () => {
  const document = new Radar({ symbol: 'BTCUSDT', base: 'BTC', marketType: 'spot', reason: 'test', expiresAt: new Date(Date.now() + 60_000) });
  await document.validate();
  assert.equal(document.symbol, 'BTC/USDT');
  assert.equal(document.marketIdentityKey, 'binance:spot:BTC/USDT');
});

test('public Futures is analysis-only while admin retains operational access', () => {
  assert.equal(canAccessMarket({ marketType: 'futures', feature: MARKET_FEATURES.MANUAL_ANALYSIS }).allowed, true);
  assert.equal(canAccessMarket({ marketType: 'futures', feature: MARKET_FEATURES.AUTO_SIGNALS }).allowed, false);
  assert.equal(canAccessMarket({ isAdmin: true, marketType: 'futures', feature: MARKET_FEATURES.REAL_EXECUTION }).allowed, true);
});

test('missing derivatives remains different from a real zero', () => {
  const missing = normalizeDerivativesContract(null, { marketType: 'futures' });
  const zero = normalizeDerivativesContract({ available: true, fundingRate: 0, openInterest: 0 }, { marketType: 'futures', source: 'binance' });
  assert.equal(missing.available, false);
  assert.equal(missing.fundingRate, null);
  assert.equal(zero.available, true);
  assert.equal(zero.fundingRate, 0);
});

test('technical direction never depends on localized display labels', () => {
  assert.equal(normalizeTechnicalDirection('LONG'), 'LONG');
  assert.equal(normalizeTechnicalDirection('SHORT'), 'SHORT');
  assert.equal(normalizeTechnicalDirection('Long'), 'LONG');
  assert.equal(normalizeTechnicalDirection('Aguardar'), 'NO_TRADE');
});

test('legacy score weights are documented as ordinal and sum to 1.10', () => {
  const result = calibrateFinalScore({ baseScore: 60, signal: 'LONG' });
  const weightSum = Object.values(result.weights).reduce((sum, value) => sum + value, 0);
  assert.equal(Number(weightSum.toFixed(2)), 1.10);
  assert.equal(result.operationalVersion, 'v1');
});

test('manual cache changes with exchange, version and closed candle', () => {
  const base = { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', engineVersion: 'v1', scoreVersion: 's1', configHash: 'c1', maxCandleCloseTime: 100 };
  const key = buildManualAnalysisCacheKey(base);
  assert.notEqual(key, buildManualAnalysisCacheKey({ ...base, exchange: 'bybit' }));
  assert.notEqual(key, buildManualAnalysisCacheKey({ ...base, engineVersion: 'v2' }));
  assert.notEqual(key, buildManualAnalysisCacheKey({ ...base, maxCandleCloseTime: 200 }));
});

test('imported CVD singleton is inert and explicit start is idempotent', () => {
  assert.equal(cvdStreamService.started, false);
  let connections = 0;
  class FakeSocket {
    static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
    constructor() { connections += 1; this.readyState = 0; }
    on() {}
    close() {}
  }
  const service = new CvdStreamService({ WebSocketClient: FakeSocket, autoConnect: false, startTimers: false });
  assert.equal(service.start(), true);
  assert.equal(service.start(), false);
  assert.equal(connections, 1);
  service.shutdown();
});

test('NO_TRADE plus shadow LONG remains ineligible for directional Radar', () => {
  const decision = resolveRadarOperationalDecision({
    rawSignal: 'NO_TRADE',
    signal: 'Aguardar',
    confidenceScore: 20,
    nexusAgentsShadow: { final: { sendToRadar: true, finalDirection: 'LONG', finalConfidence: 90 } },
  });
  assert.equal(decision.direction, 'NO_TRADE');
  assert.equal(decision.eligibleForDirectionalRadar, false);
  assert.equal(decision.technicalScore, 20);
});
