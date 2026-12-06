import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { buildInputDataQuality } from '../services/analysis/marketDataContract.js';
import { registerCollectorCandles, verifiedCollectorProvenance, createCandleEnvelope, readCandleEnvelope } from '../services/analysis/candleProvenance.js';
import { selectClosedCandles } from '../services/analysis/candleIntegrity.js';
import { clearScannerDeepDataCache, collectCryptoDeepData } from '../services/scanner/scannerDeepDataCollector.js';

const at = Date.UTC(2026, 9, 15, 18);
const identity = { exchange: 'binance', marketType: 'futures', symbol: 'BTC/USDT', timeframe: '5m', source: 'controlled_fixture', requestedAt: at - 1, receivedAt: at };
const bars = () => Array.from({ length: 30 }, (_, i) => ({ openTime: at - (30 - i) * 300000,
  closeTime: at - (29 - i) * 300000, open: 100, high: 102, low: 99, close: 101, volume: 5, isClosed: true }));
const quality = (raw, extra = {}) => buildInputDataQuality({ closedByTimeframe: { '5m': raw }, rawByTimeframe: { '5m': raw },
  requiredTimeframes: ['5m'], decisionTime: at, exchange: 'binance', marketType: 'futures', symbol: 'BTC/USDT', ...extra });

test('complete labels without collector evidence are DECLARED and cannot authorize execution', () => {
  const data = bars(); Object.defineProperty(data, 'collection', { value: identity });
  const result = quality(data);
  assert.equal(result.timeframes['5m'].identityStatus, 'DECLARED');
  assert.equal(result.executionAllowed, false);
});

test('a serialized candle envelope preserves identity without elevating its authority', async () => {
  const data = registerCollectorCandles(bars(), identity);
  assert.equal(quality(data).timeframes['5m'].identityStatus, 'VERIFIED');
  const envelope = JSON.parse(JSON.stringify(createCandleEnvelope(data)));
  assert.equal(envelope.provenance.timeframe, '5m');
  const restored = readCandleEnvelope(envelope);
  const result = quality(restored);
  assert.equal(result.timeframes['5m'].identityStatus, 'DECLARED');
  assert.equal(result.executionAllowed, false);
});

test('collector evidence is linked to the unmodified array and closed selection', () => {
  const data = registerCollectorCandles(bars(), identity);
  assert.equal(quality(data).timeframes['5m'].identityStatus, 'VERIFIED');
  assert.equal(quality(data).executionAllowed, true);
  const wrong = bars(); wrong[0].close = 100;
  assert.equal(quality(data, { closedByTimeframe: { '5m': wrong } }).executionAllowed, false);
  data[0].close = 100;
  assert.equal(quality(data).timeframes['5m'].identityStatus, 'DECLARED');
});

test('array copies lose evidence and cannot inherit an unrelated attestation', () => {
  const data = registerCollectorCandles(bars(), identity);
  for (const copied of [[...data], data.slice(), data.map(c => ({ ...c })), structuredClone(data), JSON.parse(JSON.stringify(data))]) {
    assert.equal(verifiedCollectorProvenance(copied), null);
    assert.equal(quality(copied).executionAllowed, false);
  }
});

test('mismatched exchange, market, symbol or timeframe overrides collector evidence', () => {
  for (const other of [{ exchange: 'bybit' }, { marketType: 'spot' }, { symbol: 'ETH/USDT' }, { timeframe: '15m' }]) {
    const data = registerCollectorCandles(bars(), { ...identity, ...other });
    const result = quality(data);
    assert.equal(result.timeframes['5m'].identityStatus, 'MISMATCH');
    assert.equal(result.executionAllowed, false);
  }
});

test('open candle is excluded; future closed candle and stale response cannot authorize', () => {
  const raw = bars(); raw.push({ ...raw.at(-1), openTime: at, closeTime: at + 300000, isClosed: false });
  registerCollectorCandles(raw, identity);
  assert.equal(quality(raw, { closedByTimeframe: { '5m': selectClosedCandles(raw) } }).executionAllowed, true);
  const future = bars(); future.push({ ...future.at(-1), openTime: at, closeTime: at + 300000 });
  registerCollectorCandles(future, identity);
  assert.equal(quality(future).executionAllowed, false);
  const late = registerCollectorCandles(bars(), { ...identity, receivedAt: at + 1 });
  assert.ok(quality(late).hardBlockers.includes('DATA_RECEIVED_AFTER_DECISION_5m'));
  assert.equal(quality(late).timeframes['5m'].indicators.rsi14.operationallyUsable, false);
  assert.ok(quality(registerCollectorCandles(bars(), identity), { decisionTime: at + 400000 }).hardBlockers.includes('DATA_STALE_5m'));
});

test('missing optional context is not marked verified or required', () => {
  const data = registerCollectorCandles(bars(), identity);
  const result = quality(data, { closedByTimeframe: { '5m': data, '1w': [] } });
  assert.equal(result.executionAllowed, true);
  assert.equal(result.timeframes['1w'].identityStatus, 'UNKNOWN');
});

test('scanner in-memory cache keeps collector evidence without a second request', async () => {
  clearScannerDeepDataCache();
  const originalNow = Date.now; Date.now = () => at;
  let calls4h = 0;
  try {
    const provider = {
      fetchTicker: async () => ({ last: 101 }),
      fetchOHLCV: async (symbol, timeframe) => {
        if (timeframe === '4h') calls4h++;
        return registerCollectorCandles(bars(), { ...identity, symbol, timeframe });
      },
      fetchDerivatives: async () => ({}), fetchAggressorFlow: async () => ({}),
      getClient: () => ({ fetchOrderBook: async () => ({ bids: [[99, 1]], asks: [[101, 1]] }) })
    };
    const args = { exchangeService: provider, symbol: identity.symbol, source: 'binance', marketType: 'futures' };
    const first = await collectCryptoDeepData(args), second = await collectCryptoDeepData(args);
    assert.equal(first.k4h, second.k4h);
    assert.equal(calls4h, 1);
    assert.equal(verifiedCollectorProvenance(second.k4h).timeframe, '4h');
    assert.equal(second.scannerDataQuality.optionalCache['4h'].fromCache, true);
  } finally { Date.now = originalNow; clearScannerDeepDataCache(); }
});

test('malformed serialized envelope is rejected', () => {
  for (const value of [null, {}, { version: 'candle-envelope-v1', candles: {} }]) assert.throws(() => readCandleEnvelope(value));
});

test('a partial collector record cannot borrow verification from a complete declaration', () => {
  const data = registerCollectorCandles(bars(), { exchange: 'binance', marketType: 'futures' });
  const result = quality(data, { collection: { '5m': identity } });
  assert.equal(result.timeframes['5m'].identityStatus, 'DECLARED');
  assert.equal(result.executionAllowed, false);
});

test('different explicit settlement currencies are not treated as the same symbol', () => {
  const data = registerCollectorCandles(bars(), { ...identity, symbol: 'BTC/USDT:BTC' });
  const result = quality(data, { symbol: 'BTC/USDT:USDT' });
  assert.equal(result.timeframes['5m'].identityStatus, 'MISMATCH');
});

test('exchange collector attests its real adapter call but not an unknown fallback name', async () => {
  const { exchange } = await import('../services/exchange.js');
  const getClient = exchange.getClient, execute = exchange.limiter.execute;
  exchange.getClient = () => ({ fetchOHLCV: async () => [[at - 300000, 100, 102, 99, 101, 5]] });
  exchange.limiter.execute = async (_exchange, _market, fn) => fn();
  try {
    const actual = await exchange.fetchOHLCV('BTC/USDT', '5m', 1, 'binance', 'futures');
    const fallback = await exchange.fetchOHLCV('BTC/USDT', '5m', 1, 'unknown', 'futures');
    assert.equal(verifiedCollectorProvenance(actual)?.exchange, 'binance');
    assert.equal(verifiedCollectorProvenance(fallback), null);
    assert.equal(fallback.collection.exchange, 'unknown');
  } finally { exchange.getClient = getClient; exchange.limiter.execute = execute; }
});

test('persisted identity is revalidated only against identical newly collected candles', async () => {
  const { revalidateCandleEnvelope } = await import('../services/analysis/candleProvenance.js');
  const original = registerCollectorCandles(bars(), identity);
  const stored = JSON.parse(JSON.stringify(createCandleEnvelope(original)));
  const fresh = registerCollectorCandles(bars(), { ...identity, requestedAt: at, receivedAt: at + 1000 });
  const result = revalidateCandleEnvelope(stored, fresh);
  assert.equal(result.status, 'REVALIDATED');
  assert.equal(result.candles, fresh);
  assert.equal(quality(result.candles).executionAllowed, false, 'a later collection cannot authorize the earlier decision');
  assert.equal(quality(result.candles, { decisionTime: at + 1000 }).timeframes['5m'].identityStatus, 'VERIFIED');
});

test('persisted data cannot be revalidated by a declaration, altered candles, or different market', async () => {
  const { revalidateCandleEnvelope } = await import('../services/analysis/candleProvenance.js');
  const stored = JSON.parse(JSON.stringify(createCandleEnvelope(registerCollectorCandles(bars(), identity))));
  assert.equal(revalidateCandleEnvelope(stored, readCandleEnvelope(stored)).status, 'UNVERIFIED');
  const changed = bars(); changed[0].close = 100;
  assert.equal(revalidateCandleEnvelope(stored, registerCollectorCandles(changed, identity)).status, 'UNVERIFIED');
  assert.equal(revalidateCandleEnvelope(stored, registerCollectorCandles(bars(), { ...identity, marketType: 'spot' })).status, 'UNVERIFIED');
  assert.equal(revalidateCandleEnvelope(stored, registerCollectorCandles(bars(), { ...identity, source: 'different_source' })).status, 'UNVERIFIED');
  assert.equal(revalidateCandleEnvelope({ ...stored, provenance: null }, registerCollectorCandles(bars(), identity)).status, 'UNVERIFIED');
});

test('a new process retains the declaration but requires a new collection for authority', () => {
  const stored = JSON.stringify(createCandleEnvelope(registerCollectorCandles(bars(), identity)));
  const moduleUrl = new URL('../services/analysis/candleProvenance.js', import.meta.url).href;
  const program = `import { readFileSync } from 'node:fs';
    import { readCandleEnvelope, registerCollectorCandles, verifiedCollectorProvenance, revalidateCandleEnvelope } from ${JSON.stringify(moduleUrl)};
    const envelope = JSON.parse(readFileSync(0, 'utf8'));
    const restored = readCandleEnvelope(envelope);
    const before = verifiedCollectorProvenance(restored) === null;
    const fresh = registerCollectorCandles(structuredClone(envelope.candles), envelope.provenance);
    const result = revalidateCandleEnvelope(envelope, fresh);
    process.stdout.write(JSON.stringify({ before, status: result.status, sameFresh: result.candles === fresh }));`;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', program], { input: stored, encoding: 'utf8', timeout: 10000 });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), { before: true, status: 'REVALIDATED', sameFresh: true });
});

test('live quality proof is bound to unmodified collector inputs and cannot be serialized', async () => {
  const { hasLiveInputProvenance } = await import('../services/analysis/marketDataContract.js');
  const data = registerCollectorCandles(bars(), identity);
  const result = quality(data);
  assert.equal(hasLiveInputProvenance(result, at), true);
  assert.equal(hasLiveInputProvenance(structuredClone(result), at), false);
  assert.equal(hasLiveInputProvenance(result, at + 400000), false);
  result.timeframes['5m'].lastClosedAt -= 300000;
  assert.equal(hasLiveInputProvenance(result, at), false);
});

test('live quality proof is revoked if a collector array changes after evaluation', async () => {
  const { hasLiveInputProvenance } = await import('../services/analysis/marketDataContract.js');
  const data = registerCollectorCandles(bars(), identity);
  const result = quality(data);
  assert.equal(hasLiveInputProvenance(result, at), true);
  data[0].close = 100;
  assert.equal(hasLiveInputProvenance(result, at), false);
});
