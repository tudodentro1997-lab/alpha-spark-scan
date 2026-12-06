import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearScannerDeepDataCache,
  collectCryptoDeepData
} from '../services/scanner/scannerDeepDataCollector.js';

const candles = length => Array.from({ length }, (_, index) => ({ close: index + 1 }));

function fakeExchange(overrides = {}) {
  return {
    fetchTicker: async () => ({ last: 100 }),
    fetchOHLCV: async (_symbol, timeframe) => candles(timeframe === '1w' ? 52 : 50),
    fetchDerivatives: async () => ({ available: true, fundingRate: 0.001 }),
    fetchAggressorFlow: async () => ({ available: true, delta: 10 }),
    getClient: () => ({
      fetchOrderBook: async () => ({ bids: [[99, 1]], asks: [[101, 1]] })
    }),
    ...overrides
  };
}

beforeEach(() => clearScannerDeepDataCache());

test('collectCryptoDeepData returns DATA_VALID when required and optional sources succeed', async () => {
  const result = await collectCryptoDeepData({
    exchangeService: fakeExchange(),
    symbol: 'BTC/USDT:USDT',
    source: 'binance',
    marketType: 'futures',
    requiredTimeoutMs: 100,
    optionalTimeoutMs: 100
  });

  assert.equal(result.scannerDataQuality.status, 'DATA_VALID');
  assert.equal(result.k5m.length, 50);
  assert.equal(result.k15m.length, 50);
  assert.equal(result.k1w.length, 52);
  assert.deepEqual(result.orderBookDepth.bids, [[99, 1]]);
});

test('collectCryptoDeepData keeps 5m and 15m when an optional timeframe times out', async () => {
  const exchangeService = fakeExchange({
    fetchOHLCV: async (_symbol, timeframe) => {
      if (timeframe === '1w') return new Promise(() => {});
      return candles(50);
    }
  });
  const result = await collectCryptoDeepData({
    exchangeService,
    symbol: 'ETH/USDT:USDT',
    source: 'binance',
    marketType: 'futures',
    requiredTimeoutMs: 100,
    optionalTimeoutMs: 20
  });

  assert.equal(result.scannerDataQuality.status, 'DATA_DEGRADED');
  assert.deepEqual(result.scannerDataQuality.missingOptional, ['1w']);
  assert.equal(result.k5m.length, 50);
  assert.equal(result.k15m.length, 50);
  assert.deepEqual(result.k1w, []);
});

test('collectCryptoDeepData blocks when required 5m data times out', async () => {
  const exchangeService = fakeExchange({
    fetchOHLCV: async (_symbol, timeframe) => {
      if (timeframe === '5m') return new Promise(() => {});
      return candles(50);
    }
  });

  await assert.rejects(
    collectCryptoDeepData({
      exchangeService,
      symbol: 'SOL/USDT:USDT',
      source: 'binance',
      marketType: 'futures',
      requiredTimeoutMs: 20,
      optionalTimeoutMs: 100
    }),
    error => error?.code === 'SCANNER_REQUIRED_DATA_UNAVAILABLE'
  );
});

test('collectCryptoDeepData blocks when exchange converts required OHLCV failure to an empty array', async () => {
  const exchangeService = fakeExchange({
    fetchOHLCV: async (_symbol, timeframe) => timeframe === '5m' ? [] : candles(50)
  });

  await assert.rejects(
    collectCryptoDeepData({
      exchangeService,
      symbol: 'XRP/USDT:USDT',
      source: 'binance',
      marketType: 'futures',
      requiredTimeoutMs: 100,
      optionalTimeoutMs: 100
    }),
    error => error?.code === 'SCANNER_REQUIRED_DATA_UNAVAILABLE' && error?.requiredSource === '5m'
  );
});

test('collectCryptoDeepData gives required data priority over optional requests', async () => {
  let requiredReleased = false;
  let optionalStartedTooEarly = false;
  const exchangeService = fakeExchange({
    fetchTicker: async () => {
      await new Promise(resolve => setTimeout(resolve, 15));
      requiredReleased = true;
      return { last: 100 };
    },
    fetchOHLCV: async (_symbol, timeframe) => {
      if (['4h', '1d', '1w'].includes(timeframe) && !requiredReleased) {
        optionalStartedTooEarly = true;
      }
      return candles(timeframe === '1w' ? 52 : 50);
    },
    fetchDerivatives: async () => {
      if (!requiredReleased) optionalStartedTooEarly = true;
      return { available: true };
    }
  });

  await collectCryptoDeepData({
    exchangeService,
    symbol: 'BTC/USDT:USDT',
    source: 'binance',
    marketType: 'futures',
    requiredTimeoutMs: 100,
    optionalTimeoutMs: 100
  });

  assert.equal(optionalStartedTooEarly, false);
});

test('collectCryptoDeepData requires and exposes 1h for Radar rechecks', async () => {
  const result = await collectCryptoDeepData({
    exchangeService: fakeExchange(),
    symbol: 'BTC/USDT:USDT',
    source: 'binance',
    marketType: 'futures',
    require1h: true,
    requiredTimeoutMs: 100,
    optionalTimeoutMs: 100
  });

  assert.equal(result.k1h.length, 50);
  assert.ok(result.scannerDataQuality.requiredSources.includes('1h'));
});

test('collectCryptoDeepData caches only optional context and keeps required data fresh', async () => {
  const calls = { ticker: 0, '5m': 0, '15m': 0, '4h': 0, '1d': 0, '1w': 0, derivatives: 0 };
  const exchangeService = fakeExchange({
    fetchTicker: async () => {
      calls.ticker++;
      return { last: 100 };
    },
    fetchOHLCV: async (_symbol, timeframe) => {
      calls[timeframe]++;
      return candles(timeframe === '1w' ? 52 : 50);
    },
    fetchDerivatives: async () => {
      calls.derivatives++;
      return { available: true };
    }
  });
  const input = {
    exchangeService,
    symbol: 'CACHE/USDT:USDT',
    source: 'binance',
    marketType: 'futures',
    requiredTimeoutMs: 100,
    optionalTimeoutMs: 100
  };

  const first = await collectCryptoDeepData(input);
  const second = await collectCryptoDeepData(input);

  assert.equal(calls.ticker, 2);
  assert.equal(calls['5m'], 2);
  assert.equal(calls['15m'], 2);
  assert.equal(calls['4h'], 1);
  assert.equal(calls['1d'], 1);
  assert.equal(calls['1w'], 1);
  assert.equal(calls.derivatives, 1);
  assert.equal(first.scannerDataQuality.optionalCache['4h'].fromCache, false);
  assert.equal(second.scannerDataQuality.optionalCache['4h'].fromCache, true);
});

test('collectCryptoDeepData caches a valid optional response that arrives after caller timeout', async () => {
  let slow4hCalls = 0;
  const exchangeService = fakeExchange({
    fetchOHLCV: async (_symbol, timeframe) => {
      if (timeframe === '4h') {
        slow4hCalls++;
        await new Promise(resolve => setTimeout(resolve, 30));
      }
      return candles(timeframe === '1w' ? 52 : 50);
    }
  });
  const input = {
    exchangeService,
    symbol: 'LATECACHE/USDT:USDT',
    source: 'binance',
    marketType: 'futures',
    requiredTimeoutMs: 100,
    optionalTimeoutMs: 10
  };

  const first = await collectCryptoDeepData(input);
  assert.ok(first.scannerDataQuality.missingOptional.includes('4h'));

  await new Promise(resolve => setTimeout(resolve, 35));
  const second = await collectCryptoDeepData(input);

  assert.equal(slow4hCalls, 1);
  assert.equal(second.scannerDataQuality.optionalCache['4h'].fromCache, true);
  assert.equal(second.k4h.length, 50);
});
