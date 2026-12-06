import { cloneCandleCollection } from '../analysis/candleProvenance.js';

export function createSharedCandleLoader(fetchCandles, { clock = Date.now } = {}) {
  const cache = new Map(), pending = new Map();
  function copy(rows) {
    return cloneCandleCollection(rows);
  }
  return async (...args) => {
    const key = JSON.stringify(args);
    const cached = cache.get(key);
    if (cached && clock() - cached.at < 5000) return copy(cached.rows);
    if (pending.has(key)) return copy(await pending.get(key));
    if (pending.size >= 4) throw new Error('CHART_CANDLES_BUSY');
    const task = (async () => {
      const rows = await fetchCandles(...args);
      if (Array.isArray(rows) && rows.length) { cache.set(key, { at: clock(), rows }); while (cache.size > 32) cache.delete(cache.keys().next().value); }
      return rows || [];
    })();
    pending.set(key, task);
    try { return copy(await task); } finally { pending.delete(key); }
  };
}

// Lazy import avoids exchange initialization in isolated contract tests.
export const sharedChartCandles = createSharedCandleLoader(async (...args) => {
  const { exchange } = await import('../exchange.js');
  await exchange.initExchange();
  const [symbol, , , , market] = args;
  if (['spot', 'futures'].includes(market)) {
    const { kronosPublicHistory, needsKronosPublicHistory } = await import('./kronosPublicHistory.js');
    if (needsKronosPublicHistory(symbol)) return kronosPublicHistory.fetchOHLCV(...args);
  }
  return exchange.fetchOHLCV(...args);
});
