import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { once } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSnapshot, decodeSnapshot, validateNativeResult, ChartSettings } from '../services/quant/snapshot.js';
import { createChartSnapshotService } from '../services/quant/chartSnapshotService.js';
import { createQuantClient } from '../services/quant/client.js';
import { prepareAnalysisIndicators, localSeries, compareSeries } from '../services/quant/analysisIntegration.js';
import * as indicators from '../services/analysis/indicators.js';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const token = 'isolated-fixture-token-not-a-secret-123456';
const duration = 900000, start = Date.UTC(2026, 0, 1);
export function candles(length = 260) {
  return Array.from({ length }, (_, i) => { const close = 100 + i * .09 + Math.sin(i * .33) * 2;
    return { time: start + i * duration, open: close - .08, high: close + .6, low: close - .7, close, volume: 1000 + i % 17 * 20 }; });
}
const rows = candles();
const input = { source: 'fixture:synthetic', exchange: 'fixture', market: 'spot', symbol: 'BTC/USDT', timeframe: '15m',
  asOf: start + rows.length * duration, candles: rows };

test('snapshot rejects invalid, duplicate, gapped, future, stale, and missing data', () => {
  assert.equal(compareSeries({ k: [null, 1, 2] }, { k: [null, null, 2] })[0].status, 'REVIEW_ALIGNMENT');
  assert.equal(decodeSnapshot(buildSnapshot(input)).candles.length, 260);
  const noVolume = localSeries(rows.map(c => ({ ...c, volume: null })));
  for (const key of ['obv', 'volumeSma20', 'vwap']) assert.ok(noVolume[key].every(v => v === null), key);
  assert.ok(Number.isFinite(noVolume.rsi.at(-1)), 'missing volume does not invalidate price-only RSI');
  for (const mutate of [
    a => a[2].close = null, a => a[2].volume = -1, a => a[2].high = 1,
    a => a[2].time = a[1].time, a => a.splice(3, 1), a => a[2].open = NaN,
  ]) { const copy = structuredClone(rows); mutate(copy); assert.throws(() => buildSnapshot({ ...input, candles: copy })); }
  assert.throws(() => buildSnapshot({ ...input, asOf: input.asOf - 1 }));
  assert.throws(() => buildSnapshot({ ...input, asOf: input.asOf + duration * 2 }));
  assert.throws(() => decodeSnapshot({ ...buildSnapshot(input), payload: '{}' }));
});

test('native HTTP integration, numerical reference, causality and provider isolation', { timeout: 90000 }, async t => {
  const socket = net.createServer().listen(0, '127.0.0.1'); await once(socket, 'listening');
  const port = socket.address().port; await new Promise(resolve => socket.close(resolve));
  const python = process.env.QUANT_TEST_PYTHON || path.join(root, '.venv-quant/Scripts/python.exe');
  const child = spawn(python, ['server.py'], { cwd: path.join(root, 'services/quant-runtime'),
    env: { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, QUANT_PORT: String(port), QUANT_INTERNAL_TOKEN: token }, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let startupError = '';
  child.stderr.on('data', data => { startupError = (startupError + data).slice(-4000); });
  let stopped = false;
  t.after(async () => { if (stopped || child.exitCode !== null || child.signalCode !== null) return; const exit = once(child, 'exit'); child.kill(); await exit; stopped = true; });
  const config = { provider: 'talib', url: `http://127.0.0.1:${port}`, token, timeoutMs: 5000 };
  let healthy = false;
  const startupDeadline = Date.now() + 30000;
  while (Date.now() < startupDeadline && child.exitCode === null && child.signalCode === null) {
    try { healthy = (await fetch(`${config.url}/health`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(500) })).ok; if (healthy) break; } catch { /* bounded cold native import */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(healthy, true, `real Python native service must start: ${startupError.replaceAll(token, '[REDACTED]')}`);
  assert.equal((await fetch(`${config.url}/health`)).status, 401);
  assert.equal((await fetch(`${config.url}/v1/indicators/batch`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ snapshots: [] }) })).status, 422);
  const client = createQuantClient();
  const envelope = buildSnapshot(input);
  const [result, concurrent] = await Promise.all([client.calculate(envelope, config), client.calculate(envelope, config)]);
  assert.deepEqual(concurrent, result);
  assert.equal(result.provider, 'talib'); assert.match(result.engineVersion, /talib-python-0.6.8/);
  assert.equal(client.status().cached, 1);
  const reference = localSeries(rows);
  for (const key of ['ema9', 'ema200', 'rsi', 'atr', 'adx', 'bbMiddle']) {
    assert.ok(Math.abs(result.series[key].at(-1) - reference[key].at(-1)) < 1e-8, key);
  }
  assert.equal(result.firstValid.adx, 27); assert.equal(result.firstValid.ema200, 199);
  assert.equal(result.series.rsi[0], null);
  const settings = ChartSettings.parse({ ema9: { period: 13 }, rsi: { period: 7 }, macd: { fast: 8, slow: 21, signal: 5 }, bb: { period: 12, multiplier: 3 } });
  const customLoader = createChartSnapshotService({ clock: () => input.asOf, normalizeSymbol: s => s, fetchCandles: async () => rows,
    client, getConfig: () => config });
  const custom = await customLoader({ symbol: 'BTC/USDT', market: 'spot', timeframe: '15m', settings });
  assert.equal(custom.visualOnly, true); assert.equal(custom.provider, 'talib-custom');
  assert.equal(custom.parameters.settings.ema9.period, 13);
  assert.ok(Math.abs(custom.series.ema9.at(-1) - indicators.calcEMA(rows.map(c => c.close), 13).at(-1)) < 1e-8);
  assert.ok(Math.abs(custom.series.rsi.at(-1) - indicators.calcRSI(rows.map(c => c.close), 7)) < 1e-8);
  assert.ok(Math.abs(custom.series.rsi.at(-1) - result.series.rsi.at(-1)) > .01);
  assert.notEqual(custom.snapshotId, result.snapshotId);
  assert.throws(() => ChartSettings.parse({ rsi: { period: 0 } }));
  assert.throws(() => ChartSettings.parse({ macd: { fast: 26, slow: 12, signal: 9 } }));
  const sessionRows = rows.map((c, i) => ({ ...c, time: start + i * 2 * duration, closeTime: start + (i * 2 + 1) * duration, volume: null }));
  const forex = createChartSnapshotService({ clock: () => start + rows.length * 2 * duration, normalizeSymbol: () => 'EURUSD=X', fetchCandles: async () => sessionRows,
    client, getConfig: () => config });
  const forexChart = await forex({ symbol: 'EURUSD', market: 'forex', timeframe: '15m', settings });
  assert.equal(forexChart.candles.length, rows.length); assert.ok(forexChart.series.rsi.at(-1) != null);
  assert.ok(forexChart.series.volumeSma20.every(v => v === null));
  const batchResponse = await fetch(`${config.url}/v1/indicators/batch`, { method: 'POST', headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ snapshots: [envelope, buildSnapshot({ ...input, symbol: 'ETH/USDT' })] }) });
  const batchBody = await batchResponse.json(); assert.equal(batchBody.results.length, 2);
  assert.throws(() => validateNativeResult({ ...result, snapshotId: '0'.repeat(64) }, envelope));
  const before = await client.calculate(buildSnapshot({ ...input, candles: rows.slice(0, 240), asOf: start + 240 * duration }), config);
  for (const key of Object.keys(before.series)) assert.deepEqual(result.series[key].slice(0, 240), before.series[key], key);
  const prepared = await prepareAnalysisIndicators({ symbol: input.symbol, exchange: input.exchange, market: input.market,
    closedByTimeframe: { '15m': rows }, asOf: input.asOf, client, config });
  assert.equal(await prepared.run(() => indicators.calcRSI(rows.map(c => c.close))), result.series.rsi.at(-1));
  const optional = await prepareAnalysisIndicators({ symbol: input.symbol, exchange: input.exchange, market: input.market,
    closedByTimeframe: { '15m': rows, '1w': rows }, requiredTimeframes: ['15m'], asOf: input.asOf, client, config });
  assert.equal(optional.entries.length, 1); assert.equal(optional.errors[0].timeframe, '1w');
  await prepared.run(async () => {
    assert.deepEqual(indicators.calcEMA(rows.map(c => c.close), 21), result.series.ema21);
    assert.deepEqual(indicators.calcMACD(rows.map(c => c.close).slice(0, -1)), { macd: result.series.macd.at(-2), signal: result.series.macdSignal.at(-2), histogram: result.series.macdHistogram.at(-2) });
    assert.throws(() => indicators.calcRSI(rows.map(c => c.close), 7), /PARAMETERS_NOT_PREPARED/);
    assert.throws(() => indicators.calcATR(rows.slice(-50)), /SNAPSHOT_NOT_PREPARED/);
  });
  assert.equal(indicators.calcOBV(rows).values[0], 0, 'native context must not leak to other requests');
  assert.equal(result.series.obv[0], rows[0].volume, 'native convention is not artificially adjusted');
  assert.ok(compareSeries(reference, result.series).some(r => r.indicator === 'obv' && r.status === 'REVIEW_CONVENTION'));
  const wrong = buildSnapshot({ ...input, symbol: 'ETH/USDT' }); assert.notEqual(wrong.snapshotId, envelope.snapshotId);
  const exited = once(child, 'exit'); child.kill(); await exited; stopped = true;
  const offline = createQuantClient();
  await assert.rejects(offline.calculate(envelope, config));
  await assert.rejects(prepareAnalysisIndicators({ symbol: input.symbol, exchange: input.exchange, market: input.market,
    closedByTimeframe: { '15m': rows }, asOf: input.asOf, client: offline, config }), /REQUIRED_SNAPSHOT_UNAVAILABLE/);
});

test('client rejects wrong snapshot, limits concurrency and aborts timeouts', async () => {
  const envelope = buildSnapshot(input), config = { url: 'http://127.0.0.1:8092', token, timeoutMs: 15 };
  const timeout = createQuantClient({ fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('ABORTED')))) });
  await assert.rejects(timeout.calculate(envelope, config), /ABORTED/);
  assert.equal(timeout.status().active, 0);
  const invalid = createQuantClient({ fetchImpl: async () => new Response(JSON.stringify({ version: 1, results: [] })) });
  await assert.rejects(invalid.calculate(envelope, config), /INVALID_BATCH_RESPONSE/);
  const unauthorized = createQuantClient({ fetchImpl: async () => new Response('{}', { status: 401 }) });
  await assert.rejects(unauthorized.calculate(envelope, config), /HTTP_401/);
  await assert.rejects(unauthorized.calculate(envelope, { ...config, token: '' }), /TOKEN_REQUIRED/);
});
