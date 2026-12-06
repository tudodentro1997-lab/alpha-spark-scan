import test from 'node:test';
import assert from 'node:assert/strict';
import * as cache from '../utils/cache.js';

test('manual cache distinguishes identity and expires on a new 5m candle', () => {
  assert.equal(typeof cache.buildManualAnalysisCacheKey, 'function');
  const spot = cache.buildManualAnalysisCacheKey({ symbol: 'BTC/USDT', market: 'spot', exchange: 'binance', source: 'standard' });
  const futures = cache.buildManualAnalysisCacheKey({ symbol: 'BTC/USDT', market: 'futures', exchange: 'binance', source: 'standard' });
  const bybit = cache.buildManualAnalysisCacheKey({ symbol: 'BTC/USDT', market: 'spot', exchange: 'bybit', source: 'standard' });
  const isolated = cache.buildManualAnalysisCacheKey({ symbol: 'BTC/USDT', market: 'spot', exchange: 'binance', source: 'isolated' });
  assert.equal(new Set([spot, futures, bybit, isolated]).size, 4);
  const now = Date.now;
  try {
    cache.analysisCache.clear();
    Date.now = () => 299999;
    cache.analysisCache.set(spot, { value: 1 });
    Date.now = () => 300000;
    assert.equal(cache.analysisCache.get(spot, { notBefore: 300000 }), null);
    cache.analysisCache.set(spot, { value: 'new' }, { createdAt: 300000 });
    cache.analysisCache.set(spot, { value: 'old' }, { createdAt: 299999 });
    assert.equal(cache.analysisCache.get(spot, { notBefore: 300000 }).value, 'new');
  } finally { Date.now = now; cache.analysisCache.clear(); }
});
