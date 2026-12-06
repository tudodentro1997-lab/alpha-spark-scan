import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createChartSnapshotController, createChartSnapshotService } from '../services/quant/chartSnapshotService.js';
import { buildAdvisoryRequest, createAdvisoryClient, validateAdvisory } from '../services/quant/advisoryClient.js';
import { buildSnapshot } from '../services/quant/snapshot.js';
import { createSharedCandleLoader } from '../services/quant/sharedChartCandles.js';
import { registerCollectorCandles, verifiedCollectorProvenance } from '../services/analysis/candleProvenance.js';

const end = Date.UTC(2026, 9, 26, 12), duration = 900000;
const rows = Array.from({ length: 240 }, (_, i) => ({ time: end - (240 - i) * duration, open: 100, high: 101, low: 99, close: 100 + Math.sin(i) * .1, volume: 1000, isClosed: true }));

test('price and indicator charts share one source call without sharing mutable arrays', async () => {
  let calls = 0, now = end;
  const shared = createSharedCandleLoader(async () => { calls++; const data = structuredClone(rows); Object.defineProperty(data, 'collection', { value: { receivedAt: now } }); return data; }, { clock: () => now });
  const args = ['BTC/USDT', '15m', 500, 'binance', 'spot'];
  const [a, b] = await Promise.all([shared(...args), shared(...args)]);
  assert.equal(calls, 1); assert.notEqual(a, b); assert.equal(a.collection.receivedAt, end);
  a[0].close = 999; assert.notEqual((await shared(...args))[0].close, 999);
  now += 5001; await shared(...args); assert.equal(calls, 2);
});

test('chart data is shared, closed, bounded and carries the actual fallback exchange', async () => {
  const calls = [];
  const service = createChartSnapshotService({ clock: () => end, normalizeSymbol: () => 'BTC/USDT',
    fetchCandles: async (...args) => { calls.push(args); return args[3] === 'binance' ? [] : [...rows, { ...rows.at(-1), time: end, isClosed: false, close: 999 }]; } });
  const input = { symbol: 'BTCUSDT', market: 'spot', timeframe: '15m' };
  const [a, b] = await Promise.all([service(input), service(input)]);
  assert.deepEqual(a, b); assert.equal(calls.length, 2); assert.equal(a.exchange, 'bybit');
  assert.equal(a.confirmed, false, 'a label without collector evidence is not a confirmed source');
  assert.equal(a.candles.length, 240); assert.equal(a.lastClosedAt, end); assert.equal(a.series.rsi.length, 240);
  await service(input); assert.equal(calls.length, 2);
  a.series.rsi[200] = 999; assert.notEqual((await service(input)).series.rsi[200], 999);
  await assert.rejects(service({ ...input, symbol: 'http://localhost:27017' }), /INVALID_CHART_REQUEST/);
  await assert.rejects(service({ ...input, timeframe: 'bad' }), /INVALID_CHART_REQUEST/);
  const identity = { source: 'bybit:ohlcv', exchange: 'bybit', symbol: 'BTC/USDT', market: 'spot', timeframe: '15m', candles: rows };
  assert.equal(buildSnapshot({ ...identity, asOf: end }).snapshotId, buildSnapshot({ ...identity, asOf: end + 5000 }).snapshotId, 'two user request clocks must reuse identical indicator snapshots');
});

test('trusted chart cache copies retain evidence without sharing mutable candles', async () => {
  const metadata = { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', timeframe: '15m',
    source: 'controlled_fixture', requestedAt: end - 1, receivedAt: end };
  const original = registerCollectorCandles(structuredClone(rows), metadata);
  const shared = createSharedCandleLoader(async () => original, { clock: () => end });
  const copy = await shared('BTC/USDT', '15m', 500, 'binance', 'spot');
  assert.notEqual(copy, original);
  assert.equal(verifiedCollectorProvenance(copy)?.timeframe, '15m');
  const service = createChartSnapshotService({ clock: () => end, normalizeSymbol: () => 'BTC/USDT', fetchCandles: shared });
  const chart = await service({ symbol: 'BTCUSDT', market: 'spot', timeframe: '15m' });
  assert.equal(chart.confirmed, true);
  copy[0].close = 999;
  assert.equal(verifiedCollectorProvenance(copy), null);
  assert.notEqual(original[0].close, 999);
});

test('custom crypto charts do not confirm declared or mismatched candles', async () => {
  const metadata = { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', timeframe: '15m',
    source: 'controlled_fixture', requestedAt: end - 1, receivedAt: end };
  for (const mode of ['verified', 'declared', 'wrong_timeframe']) {
    const data = structuredClone(rows);
    const item = { ...metadata, timeframe: mode === 'wrong_timeframe' ? '1h' : '15m' };
    if (mode === 'declared') Object.defineProperty(data, 'collection', { value: item });
    else registerCollectorCandles(data, item);
    const service = createChartSnapshotService({ clock: () => end, normalizeSymbol: () => 'BTC/USDT',
      fetchCandles: async () => data, client: { calculate: async () => ({ lastClosedAt: end, engineVersion: 'fixture', series: {} }) } });
    const chart = await service({ symbol: 'BTCUSDT', market: 'spot', timeframe: '15m', settings: {} });
    assert.equal(chart.confirmed, mode === 'verified', mode);
  }
});

test('chart controller denies unauthenticated users and public futures before fetching', async () => {
  let calls = 0;
  const controller = createChartSnapshotController({ adminCheck: user => user.admin === true, load: async args => { calls++; return args; } });
  const response = () => ({ statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; }, setHeader() {} });
  for (const user of [null, { uid: 'ordinary' }]) {
    const res = response(); await controller({ user, query: { market: 'futures' }, params: { symbol: 'BTCUSDT' } }, res);
    assert.equal(res.statusCode, user ? 403 : 401);
  }
  assert.equal(calls, 0);
  const res = response(); await controller({ user: { uid: 'admin', admin: true }, query: { market: 'futures' }, params: { symbol: 'BTCUSDT' } }, res);
  assert.equal(res.statusCode, 200); assert.equal(calls, 1);
  const source = fs.readFileSync(new URL('../routes/marketRoutes.js', import.meta.url), 'utf8');
  assert.match(source, /chart-indicators\/:symbol', requireAuth, apiLimiter, requireSaasFeature\('nexusAssistido'\)/);
});

test('traditional chart keeps session gaps and excludes open observations without changing crypto provider', async () => {
  const sessionRows = rows.map((row, i) => ({ ...row, time: end - (480 - i * 2) * duration, sessionCloseTime: end - (479 - i * 2) * duration }));
  const service = createChartSnapshotService({ clock: () => end, normalizeSymbol: () => 'EURUSD=X',
    fetchCandles: async (_symbol, _timeframe, _limit, exchange) => { assert.equal(exchange, 'yahoo'); return [...sessionRows, { ...sessionRows.at(-1), time: end, close: 999, isClosed: false }]; } });
  const chart = await service({ symbol: 'EURUSD', market: 'forex', timeframe: '15m' });
  assert.equal(chart.provider, 'andros-traditional'); assert.equal(chart.candles.length, 240);
  assert.equal(chart.requestedSymbol, 'EURUSD'); assert.equal(chart.symbol, 'EURUSD=X');
  assert.ok(chart.candles.every(row => row.close < 200)); assert.ok(chart.series.rsi.at(-1) != null);
});

test('advisory cannot rewrite operational fields or bind to another/expired snapshot', async () => {
  const now = Date.now();
  const chart = { confirmed: true, snapshotId: 'a'.repeat(64), source: 'synthetic:test', provider: 'talib', engineVersion: 'talib-python-0.6.8', symbol: 'BTC/USDT', market: 'spot', exchange: 'binance', timeframe: '15m', asOf: now, candles: rows, series: { rsi: [50] } };
  const analysis = { rawSignal: 'NO_TRADE', score100: 70, executionBlockers: ['NO_TRIGGER'], isExecutable: false };
  const request = buildAdvisoryRequest(analysis, chart), input = JSON.parse(request.payload);
  const valid = { version: 1, status: 'AVAILABLE', operational: false, snapshotId: request.snapshotId, marketSnapshotId: chart.snapshotId,
    asOf: input.asOf, validUntil: input.validUntil, verdict: 'CAUTION', favorable: [], contrary: ['No trigger'], risks: [], contradictions: [], missingData: [], invalidations: [], evidenceRefs: ['technical'],
    framework: 'TradingAgents', model: 'isolated-fixture', durationMs: 1, usage: { calls: 2, tokens: 200, cost: null } };
  assert.equal(validateAdvisory(valid, request, now).operational, false);
  assert.throws(() => validateAdvisory({ ...valid, score100: 99 }, request, now));
  assert.throws(() => validateAdvisory({ ...valid, snapshotId: 'bad' }, request, now));
  assert.throws(() => validateAdvisory(valid, request, now + 180000));
  assert.throws(() => validateAdvisory({ ...valid, evidenceRefs: ['future'] }, request, now));
  const before = structuredClone(analysis);
  let calls = 0;
  const client = createAdvisoryClient({ fetchImpl: async () => { calls++; return new Response(JSON.stringify(valid)); } });
  const env = { TRADINGAGENTS_ENABLED: 'true', TRADINGAGENTS_INTERNAL_TOKEN: 'test-fixture-internal-token-123456789' };
  const [first, second] = await Promise.all([client(analysis, chart, env), client(analysis, chart, env)]);
  assert.equal(calls, 1); assert.deepEqual(first, second); assert.deepEqual(analysis, before);
  assert.equal((await client(analysis, chart, {})).reason, 'DISABLED');
  assert.equal((await client(analysis, { ...chart, asOf: now - 180000 }, env)).status, 'UNAVAILABLE');
});

test('advisory does not send an unconfirmed chart to the auxiliary service', async () => {
  let calls = 0;
  const client = createAdvisoryClient({ fetchImpl: async () => { calls++; return new Response('{}', { status: 500 }); } });
  const chart = { confirmed: false, snapshotId: 'a'.repeat(64), source: 'synthetic:test', provider: 'talib',
    engineVersion: 'fixture', symbol: 'BTC/USDT', market: 'spot', exchange: 'binance', timeframe: '15m',
    asOf: Date.now(), candles: rows, series: { rsi: [50] } };
  const env = { TRADINGAGENTS_ENABLED: 'true', TRADINGAGENTS_INTERNAL_TOKEN: 'test-fixture-internal-token-123456789' };
  const result = await client({ rawSignal: 'NO_TRADE' }, chart, env);
  assert.equal(result.reason, 'UNCONFIRMED_SNAPSHOT');
  assert.equal(calls, 0);
});
