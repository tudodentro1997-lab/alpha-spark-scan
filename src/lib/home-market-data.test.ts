import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ fetchCandles: vi.fn(), fetchPrice: vi.fn() }));
vi.mock('./exchange-hub-api', () => ({ fetchCandles: api.fetchCandles, fetchPrice: api.fetchPrice }));

import { fetchHomeCandles, fetchHomePrice, resetHomeMarketDataCacheForTests } from './home-market-data';

describe('home market data cache and normalization', () => {
  beforeEach(() => {
    resetHomeMarketDataCacheForTests();
    vi.clearAllMocks();
  });

  it('keeps only valid, unique, closed candles in chronological order', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-30T12:31:00.000Z'));
    api.fetchCandles.mockResolvedValue([
      [Date.parse('2026-10-30T12:00:00.000Z'), 100, 106, 98, 104, 25],
      [Date.parse('2026-10-30T12:00:00.000Z'), 100, 106, 98, 104, 25],
      [Date.parse('2026-10-30T12:15:00.000Z'), 104, 109, 102, 108, 31],
      [Date.parse('2026-10-30T12:30:00.000Z'), 108, 110, 107, 109, 10],
      [Date.parse('2026-10-30T12:00:00.000Z'), 100, 97, 98, 104, 25],
    ]);
    const candles = await fetchHomeCandles('BTC/USDT', '15m', 32, 'spot');
    expect(candles.map(candle => candle.close)).toEqual([104, 108]);
    expect(candles[0].time).toBeLessThan(candles[1].time);
    expect(api.fetchCandles).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('deduplicates concurrent requests and caches prices without inventing a fallback', async () => {
    api.fetchPrice.mockResolvedValue({ price: 0 });
    const [a, b] = await Promise.all([fetchHomePrice('BTC/USDT'), fetchHomePrice('BTC/USDT')]);
    expect(a).toBeNull();
    expect(b).toBeNull();
    expect(api.fetchPrice).toHaveBeenCalledTimes(1);
  });
});
