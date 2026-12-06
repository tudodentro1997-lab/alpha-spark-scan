import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { collectCryptoDeepData, clearScannerDeepDataCache } from '../services/scanner/scannerDeepDataCollector.js';
import { inspectCandleSeries } from '../services/analysis/candleIntegrity.js';
import { registerCollectorCandles } from '../services/analysis/candleProvenance.js';

const at = Date.UTC(2026, 6, 1, 4);
const durations = { '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000, '1w': 604800000 };
const rows = (n = 60, tf = '5m', end = at) => Array.from({ length: n }, (_, i) => ({
  openTime: end - (n - i) * durations[tf], closeTime: end - (n - i - 1) * durations[tf],
  open: 100, high: 102, low: 99, close: 101, volume: 10, isClosed: true
}));
const provider = overrides => ({
  fetchTicker: async () => ({ last: 100, quoteVolume: 10000 }),
  fetchOHLCV: async (_s, tf, limit) => rows(limit, tf),
  fetchDerivatives: async () => ({ fundingRate: 0.001 }),
  fetchAggressorFlow: async () => ({ available: true, delta: 10, volume: 20 }),
  getClient: () => ({ fetchOrderBook: async () => ({ bids: [[99, 1]], asks: [[101, 1]] }) }),
  ...overrides
});
const request = exchangeService => ({ exchangeService, symbol: 'BTC/USDT', source: 'binance', marketType: 'futures',
  require1h: true, requiredTimeoutMs: 1000, optionalTimeoutMs: 1000 });
beforeEach(() => clearScannerDeepDataCache());

test('crypto missing candle cannot be execution-safe', () => {
  const data = rows(); data.splice(20, 1);
  const integrity = inspectCandleSeries(data, '5m', at);
  assert.equal(integrity.executionSafe, false);
  assert.equal(integrity.gapCount, 1);
});

test('missing volume blocks a volume-dependent series', () => {
  const data = rows().map(({ volume: _volume, ...c }) => c);
  assert.equal(inspectCandleSeries(data, '5m', at).executionSafe, false);
});

test('a valid zero volume is different from missing or negative volume', () => {
  assert.equal(inspectCandleSeries(rows().map(c => ({ ...c, volume: 0 })), '5m', at).executionSafe, true);
  assert.equal(inspectCandleSeries(rows().map(c => ({ ...c, volume: -1 })), '5m', at).executionSafe, false);
});

test('unavailable Futures derivatives never become DATA_VALID', async () => {
  const result = await collectCryptoDeepData(request(provider({ fetchDerivatives: async () => ({ available: false }),
    fetchAggressorFlow: async () => ({ available: false }) })));
  assert.equal(result.derivatives.available, false);
  assert.equal(result.scannerDataQuality.status, 'DATA_DEGRADED');
  assert.ok(result.scannerDataQuality.missingOptional.includes('derivatives'));
});

test('collector requests value and slope warm-up without additional requests', async () => {
  const calls = [];
  await collectCryptoDeepData(request(provider({ fetchOHLCV: async (_s, tf, limit) => { calls.push([tf, limit]); return rows(limit, tf); } })));
  assert.equal(calls.length, 6);
  for (const tf of ['5m', '15m']) assert.ok(calls.find(([key]) => key === tf)[1] >= 56);
  for (const tf of ['1h', '4h', '1d']) assert.ok(calls.find(([key]) => key === tf)[1] >= 206);
});

test('cache crossing a close boundary refetches final OHLCV rather than flipping isClosed', async () => {
  const originalNow = Date.now; let now = at - 30000, calls = 0;
  Date.now = () => now;
  try {
    const service = provider({ fetchOHLCV: async (_s, tf, limit) => {
      const data = rows(limit, tf);
      if (tf === '4h') { calls++; data.at(-1).isClosed = now >= at; data.at(-1).close = now < at ? 100 : 101.5; }
      return data;
    } });
    await collectCryptoDeepData(request(service)); now = at + 30000;
    const result = await collectCryptoDeepData(request(service));
    assert.equal(calls, 2);
    assert.equal(result.k4h.at(-1).isClosed, true);
    assert.equal(result.k4h.at(-1).close, 101.5);
  } finally { Date.now = originalNow; }
});

test('quote volume never falls back to unpriced base units; real zero is preserved', async () => {
  const { normalizeTickerVolume } = await import('../services/analysis/marketDataContract.js');
  assert.equal(normalizeTickerVolume({ last: 60000, baseVolume: 100 }, 'BTC/USDT').quoteVolume, null);
  assert.equal(normalizeTickerVolume({ quoteVolume: 0, baseVolume: 100 }, 'BTC/USDT').quoteVolume, 0);
});

test('absolute freshness rejects a self-consistent but old packet', async () => {
  const { buildInputDataQuality } = await import('../services/analysis/marketDataContract.js');
  const result = buildInputDataQuality({ closedByTimeframe: { '5m': rows(60, '5m', at - 3600000) },
    requiredTimeframes: ['5m'], decisionTime: at, exchange: 'binance', symbol: 'BTC/USDT', marketType: 'spot' });
  assert.ok(result.hardBlockers.includes('DATA_STALE_5m'));
});

test('precollected 1h age is measured from receipt without requesting it again', async () => {
  const { buildInputDataQuality } = await import('../services/analysis/marketDataContract.js');
  const raw = rows(206, '1h');
  registerCollectorCandles(raw, { requestedAt: at - 150000, receivedAt: at - 120000,
    exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', timeframe: '1h', source: 'controlled_fixture' });
  const result = buildInputDataQuality({ closedByTimeframe: { '1h': raw }, rawByTimeframe: { '1h': raw }, requiredTimeframes: ['1h'],
    decisionTime: at, exchange: 'binance', symbol: 'BTC/USDT', marketType: 'spot' });
  assert.equal(result.timeframes['1h'].sourceAgeMs, 120000);
  assert.equal(result.executionAllowed, true);
  assert.equal(result.timeframes['1h'].indicators.ema200Slope.available, true);
});

test('bad identity or an absent required timeframe fails closed', async () => {
  const { buildInputDataQuality } = await import('../services/analysis/marketDataContract.js');
  const raw = rows();
  Object.defineProperty(raw, 'collection', { value: { marketType: 'futures', symbol: 'ETH/USDT' } });
  const result = buildInputDataQuality({ closedByTimeframe: { '5m': raw }, requiredTimeframes: ['5m', '1h'],
    decisionTime: at, exchange: 'binance', symbol: 'BTC/USDT', marketType: 'spot' });
  assert.ok(result.hardBlockers.includes('DATA_IDENTITY_5m'));
  assert.ok(result.hardBlockers.includes('DATA_MISSING_1h'));
});

test('optional missing weekly data does not block or become available', async () => {
  const { buildInputDataQuality } = await import('../services/analysis/marketDataContract.js');
  const raw = registerCollectorCandles(rows(), { exchange: 'binance', symbol: 'BTC/USDT', marketType: 'spot', timeframe: '5m', source: 'controlled_fixture', requestedAt: at - 1, receivedAt: at });
  const result = buildInputDataQuality({ closedByTimeframe: { '5m': raw, '1w': [] }, rawByTimeframe: { '5m': raw }, requiredTimeframes: ['5m'],
    decisionTime: at, exchange: 'binance', symbol: 'BTC/USDT', marketType: 'spot',
    collection: { '5m': { exchange: 'binance', symbol: 'BTC/USDT', marketType: 'spot', timeframe: '5m' } } });
  assert.equal(result.executionAllowed, true);
  assert.equal(result.timeframes['1w'].indicators.ema200.available, false);
});

test('price-only calendar series has explicit opt-out, not a crypto global exception', () => {
  const data = rows().map(({ volume: _volume, ...c }) => c); data.splice(20, 1);
  assert.equal(inspectCandleSeries(data, '5m', at).executionSafe, false);
  assert.equal(inspectCandleSeries(data, '5m', at, { requireContinuity: false, requireVolume: false }).executionSafe, true);
});

test('failed HTF refresh cannot relabel or reuse the pre-close partial candle', async () => {
  const originalNow = Date.now; let now = at - 30000, calls = 0;
  Date.now = () => now;
  try {
    const service = provider({ fetchOHLCV: async (_s, tf, limit) => {
      if (tf !== '4h') return rows(limit, tf);
      if (++calls === 2) return [];
      const data = rows(limit, tf); data.at(-1).isClosed = false; return data;
    } });
    await collectCryptoDeepData(request(service)); now = at + 30000;
    const result = await collectCryptoDeepData(request(service));
    assert.equal(result.k4h.length, 0);
    assert.ok(result.scannerDataQuality.missingOptional.includes('4h'));
  } finally { Date.now = originalNow; }
});

test('Spot aggressor flow can be available while funding remains absent', async () => {
  const result = await collectCryptoDeepData({ ...request(provider({ fetchDerivatives: async () => ({ available: false }) })), marketType: 'spot' });
  assert.equal(result.derivatives.orderFlow.available, true);
  assert.equal(result.derivatives.fundingRate, null);
});

test('diagnostics are bounded, rate-limited and exclude private payload fields', async () => {
  const { createInputDiagnosticRecorder } = await import('../services/observability/signalInputDiagnostics.js');
  const recorder = createInputDiagnosticRecorder({ capacity: 3, maxPerMinute: 2 });
  let emitted = 0;
  for (let i = 0; i < 20; i++) recorder.record({ exchange: 'binance', marketType: 'spot', symbol: `A${i}/USDT`,
    apiKey: 'PRIVATE_VALUE', account: { balance: 500 }, raw: { token: 'PRIVATE_VALUE' }, hardBlockers: ['DATA_STALE_5m', 'Authorization: PRIVATE_VALUE'] },
  { observedAt: at, sink: () => { emitted++; } });
  assert.equal(emitted, 2);
  assert.equal(recorder.recent().length, 3);
  assert.equal(JSON.stringify(recorder.recent()).includes('PRIVATE_VALUE'), false);
  assert.equal(JSON.stringify(recorder.recent()).includes('balance'), false);
});

test('legitimate closed 5m/15m after the latest 1h close are not future data at decision', async () => {
  const { researchReplayRuntime } = await import('../../scripts/lib/researchReplayRuntime.mjs');
  const runtime = researchReplayRuntime({ sourceRoot: process.cwd(), safeFs: {}, realm: 'main' });
  try {
    const { buildDataQualityGate } = await runtime.import('backend/src/services/analysis/index.js');
    const decisionTime = at + 1800000;
    const result = buildDataQualityGate({ selectedTimeframe: 'multi', executionTimeframe: '1h', asOfTime: at, decisionTime,
      closed5m: rows(55, '5m', decisionTime), closed15m: rows(55, '15m', decisionTime), closed1h: rows(205, '1h'),
      closed4h: rows(205, '4h'), closed1d: rows(205, '1d', at - 4 * 3600000) });
    assert.equal(result.executionAllowed, true);
    assert.equal(result.timeframes['15m'].integrity.futureClosedCandles, 0);
  } finally { runtime.dispose(); }
});

test('a signal fresh at analysis is stale before late authorization; replay uses explicit event time', async () => {
  const { recheckInputFreshness } = await import('../services/analysis/marketDataContract.js');
  const signal = { inputDataQuality: { decisionAt: at, requiredTimeframes: ['5m'], timeframes: { '5m': { lastClosedAt: at } } } };
  assert.deepEqual(recheckInputFreshness(signal, at), []);
  assert.deepEqual(recheckInputFreshness(signal, at + 361000), ['DATA_STALE_5m']);
});

test('unavailable derivative fields never become a positive OI confirmation or a funding zero', async () => {
  const { detectDerivativesAndVolume } = await import('../services/analysis/smartMoney.js');
  const stage = detectDerivativesAndVolume(rows(), {}, { available: false, oiChangePct: 10, fundingRate: null });
  assert.equal(stage.oiConfirmation, 'NEUTRAL');
  assert.equal(stage.oiChangePct, null);
  assert.equal(stage.fundingRate, null);
  assert.equal(stage.openInterest, null);
});

test('blank, boolean and object volumes do not become zero; explicit zero remains real', async () => {
  const { normalizeTickerVolume } = await import('../services/analysis/marketDataContract.js');
  for (const quoteVolume of [' ', false, {}]) assert.equal(normalizeTickerVolume({ quoteVolume }).quoteVolume, null);
  assert.equal(normalizeTickerVolume({ quoteVolume: 0 }).quoteVolume, 0);
});

test('missing EMA/VWAP distance cannot certify a healthy pullback', async () => {
  const { classifyPullbackOrExhaustion } = await import('../services/analysis/preMoveIntelligenceEngine.js');
  const frame = { available: true, distanceFromEMA21Atr: null, distanceFromVWAPPct: null, volumeRatio: 0.8, rsi: 50,
    macdHistogram: 0.1, obvSlope: 0, read: { upperWickRatio: 0.1, lowerWickRatio: 0.1, bodyRatio: 0.3, direction: 'LONG' } };
  assert.equal(classifyPullbackOrExhaustion({ direction: 'LONG', frame, htfAligned: true }), 'CHOP_NO_EDGE');
});

test('lifecycle preserves an unavailable session VWAP instead of a zero-distance hold', async () => {
  const { analyzeMovementLifecycle } = await import('../services/analysis/movementLifecycleEngine.js');
  const result = analyzeMovementLifecycle({ klines5m: rows(55, '5m', at + 12 * 3600000).map(c => ({ ...c, volume: 0 })), currentPrice: 100 });
  assert.equal(result.diagnostics.frames['5m'].vwapDistancePct, null);
});

test('analysis latency is observed and stale input cannot leave the final analysis executable', async () => {
  const { researchReplayRuntime } = await import('../../scripts/lib/researchReplayRuntime.mjs');
  const runtime = researchReplayRuntime({ sourceRoot: process.cwd(), safeFs: {}, realm: 'main' });
  const originalNow = Date.now; let clock = at;
  runtime.mocks['backend/src/services/cvdStreamService.js'].cvdStreamService.subscribe = () => {};
  runtime.mocks['backend/src/services/cvdStreamService.js'].cvdStreamService.getCvdData = () => null;
  runtime.mocks['backend/src/services/analysis/sessionFilter.js'].sessionFilter.getCurrentSession = () => ({ name: 'TEST', active: true });
  runtime.mocks['backend/src/services/analysis/sessionFilter.js'].sessionFilter.getSessionScoreAdjustment = () => 0;
  runtime.mocks['backend/src/services/analysis/newsGuard.js'].newsGuard.isMarketSafeToTrade = async () => {
    clock = at + 400000; return { safe: true, blocked: false };
  };
  Date.now = () => clock;
  try {
    const { analyzeAsset } = await runtime.import('backend/src/services/analysis/index.js');
    const result = await analyzeAsset('BTC/USDT', { ticker: { lastPrice: 101, quoteVolume: 10000 },
      klines5m: rows(55), klines15m: rows(55, '15m'), klines1h: rows(205, '1h'), klines4h: rows(205, '4h'),
      klines1d: rows(205, '1d'), klines1w: [] }, 'binance', 'spot', '5m',
    { skipAI: true, skipDnaProfile: true, skipAutoLearner: true, btcBias: 'NEUTRAL' });
    assert.equal(result.inputDataQuality.analysisStartedAt, at);
    assert.equal(result.inputDataQuality.decisionAt, at + 400000);
    assert.equal(result.inputDataQuality.timeframes['5m'].absoluteAgeMs, 400000);
    assert.equal(result.inputDataQuality.timeframes['5m'].absoluteFresh, false);
    assert.ok(result.executionBlockers.includes('DATA_STALE_5m'));
    assert.equal(result.dataQualityGate.executionAllowed, false);
    assert.equal(result.finalExecutionDecision.isExecutable, false);
    assert.equal(result.isExecutable, false);
  } finally { Date.now = originalNow; runtime.dispose(); }
});
