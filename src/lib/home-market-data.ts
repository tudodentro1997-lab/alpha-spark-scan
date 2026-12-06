import { fetchCandles, fetchPrice, type SupportedMarketType } from './exchange-hub-api';

export interface HomeCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
}

type CacheEntry<T> = { value: T; expiresAt: number };

const candleCache = new Map<string, CacheEntry<HomeCandle[]>>();
const priceCache = new Map<string, CacheEntry<number | null>>();
const candleFlights = new Map<string, Promise<HomeCandle[]>>();
const priceFlights = new Map<string, Promise<number | null>>();

const intervalMs: Record<string, number> = {
  '1m': 60_000,
  '3m': 180_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '4h': 14_400_000,
  '1d': 86_400_000,
};

function normalizeTime(value: unknown): number | null {
  const time = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(time) || time <= 0) return null;
  return time < 1e12 ? time * 1000 : time;
}

function normalizeCandles(raw: unknown, timeframe: string, now = Date.now()): HomeCandle[] {
  const rows = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? ((raw as { candles?: unknown; data?: unknown }).candles ?? (raw as { data?: unknown }).data)
      : null;
  if (!Array.isArray(rows)) return [];

  const duration = intervalMs[timeframe];
  const normalized = rows.flatMap((row): HomeCandle[] => {
    const values: Record<string, unknown> | null = Array.isArray(row)
      ? { time: row[0], open: row[1], high: row[2], low: row[3], close: row[4], volume: row[5] }
      : row && typeof row === 'object'
        ? row as Record<string, unknown>
        : null;
    if (!values) return [];
    const time = normalizeTime(values.time ?? values.timestamp ?? values.openTime ?? values.date);
    const open = Number(values.open);
    const high = Number(values.high);
    const low = Number(values.low);
    const close = Number(values.close);
    const volumeValue = Number(values.volume);
    if (!time || ![open, high, low, close].every(Number.isFinite) || Math.min(open, high, low, close) <= 0) return [];
    if (high < Math.max(open, close) || low > Math.min(open, close) || high < low) return [];
    if (duration && time + duration > now) return [];
    return [{ time, open, high, low, close, volume: Number.isFinite(volumeValue) ? volumeValue : null }];
  });
  return normalized.sort((a, b) => a.time - b.time).filter((candle, index, all) => index === 0 || candle.time !== all[index - 1].time);
}

export async function fetchHomeCandles(
  symbol: string,
  timeframe = '15m',
  limit = 32,
  market: SupportedMarketType = 'spot',
): Promise<HomeCandle[]> {
  const key = `${market}:${symbol.toUpperCase()}:${timeframe}:${limit}`;
  const cached = candleCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const flight = candleFlights.get(key);
  if (flight) return flight;

  const request = (async () => {
    const raw = await fetchCandles(symbol, timeframe, limit, market);
    const candles = normalizeCandles(raw, timeframe);
    candleCache.set(key, { value: candles, expiresAt: Date.now() + 5 * 60_000 });
    return candles;
  })();
  candleFlights.set(key, request);
  try { return await request; }
  finally { if (candleFlights.get(key) === request) candleFlights.delete(key); }
}

export async function fetchHomePrice(symbol: string): Promise<number | null> {
  const key = symbol.toUpperCase();
  const cached = priceCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const flight = priceFlights.get(key);
  if (flight) return flight;

  const request = (async () => {
    const response = await fetchPrice(symbol);
    const candidate = Number(response?.price);
    const price = Number.isFinite(candidate) && candidate > 0 ? candidate : null;
    priceCache.set(key, { value: price, expiresAt: Date.now() + 30_000 });
    return price;
  })();
  priceFlights.set(key, request);
  try { return await request; }
  finally { if (priceFlights.get(key) === request) priceFlights.delete(key); }
}

export function resetHomeMarketDataCacheForTests() {
  candleCache.clear();
  priceCache.clear();
  candleFlights.clear();
  priceFlights.clear();
}
