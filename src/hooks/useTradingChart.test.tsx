import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { OfficialIndicatorSnapshot } from '@/lib/official-indicator-snapshot';
vi.mock('@/lib/exchange-hub-api', () => ({ getApiBaseUrl: () => 'http://fixture/api' }));
import { useTradingChart } from './useTradingChart';

const bars = [{ openTime: 0, open: 100, high: 101, low: 99, close: 100, volume: 1000 }];
const snapshot: OfficialIndicatorSnapshot = { version: 1, snapshotId: 'a'.repeat(64), confirmed: true, symbol: 'BTC/USDT', market: 'spot',
  timeframe: '15m', exchange: 'binance', source: 'synthetic:test', asOf: 900000, lastClosedAt: 900000, provider: 'talib', engineVersion: 'fixture', parameters: { profile: 'andros-classic-v1' },
  candles: [{ time: 0, open: 100, high: 101, low: 99, close: 100, volume: 1000 }], series: { rsi: [54], ema14: [100], macd: [0] } };
class FakeSocket { static instances: FakeSocket[] = []; closed = false; onopen: () => void; onmessage: (event: unknown) => void; onclose: () => void; onerror: () => void;
  constructor() { FakeSocket.instances.push(this); } close() { this.closed = true; } }
afterEach(() => { vi.unstubAllGlobals(); FakeSocket.instances = []; });
it('keeps one stable official view across unrelated rerenders and cleans up socket', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ data: bars }) })));
  vi.stubGlobal('WebSocket', FakeSocket);
  const { result, rerender, unmount } = renderHook(() => useTradingChart('BTC/USDT', '15m', 'spot', snapshot));
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  const before = result.current;
  act(() => { rerender(); });
  expect(result.current).toBe(before);
  expect(result.current.rsiSeries).toEqual([{ time: 0, value: 54 }]);
  expect(FakeSocket.instances.length).toBe(1);
  unmount();
  expect(FakeSocket.instances.every(socket => socket.closed)).toBe(true);
});
it('requests the exact confirmed exchange instead of an implicit fallback', async () => {
  const fetcher = vi.fn(async (_input: RequestInfo | URL) => ({ json: async () => ({ data: bars }) }));
  vi.stubGlobal('fetch', fetcher); vi.stubGlobal('WebSocket', FakeSocket);
  const { result, unmount } = renderHook(() => useTradingChart('BTC/USDT', '15m', 'spot', { ...snapshot, exchange: 'bybit' }));
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(String(fetcher.mock.calls[0]?.[0])).toContain('exchange=bybit');
  expect(FakeSocket.instances.length).toBe(0); unmount();
});
it('does not attach the linear futures websocket to a different settlement', async () => {
  const fetcher = vi.fn(async (_input: RequestInfo | URL) => ({ json: async () => ({ data: bars }) }));
  vi.stubGlobal('fetch', fetcher); vi.stubGlobal('WebSocket', FakeSocket);
  const futures = { ...snapshot, market: 'futures', symbol: 'BTC/USDT:BTC' };
  const { result, unmount } = renderHook(() => useTradingChart('BTC/USDT:BTC', '15m', 'futures', futures));
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(String(fetcher.mock.calls[0]?.[0])).toContain('BTC-USDT%3ABTC');
  expect(FakeSocket.instances.length).toBe(0); unmount();
});
