import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useTradingChart } from './useTradingChart';

vi.mock('@/lib/exchange-hub-api', () => ({ getApiBaseUrl: () => '/fixture-api' }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

class FixtureWebSocket {
  static instances: FixtureWebSocket[] = [];
  constructor() { FixtureWebSocket.instances.push(this); }
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  close() {}
}
const history = { data: [{ openTime: 1700000000000, open: 100, high: 102, low: 98, close: 101, volume: 20 }] };
const historicalLiquidation = { symbol: 'BTCUSDT', side: 'SELL', price: '100', origQty: '2', time: 1700000000000 };

describe('chart history state contract', () => {
  it('retains the liquidation array when the history finishes loading', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ data: [{ openTime: 1700000000000, open: 100, high: 102, low: 98, close: 101, volume: 20 }] }) })));
    const { result, rerender } = renderHook(({ symbol }) => useTradingChart(symbol, '1h', 'stock'), { initialProps: { symbol: 'FIXTURE_A' } });
    expect(result.current.liquidations).toEqual([]);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.liquidations).toEqual([]);
    expect(result.current.candles).toHaveLength(1);
    act(() => rerender({ symbol: 'FIXTURE_B' }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.liquidations).toEqual([]);
  });
  it('retains a valid state after a failed history request', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('fixture offline'); }));
    const { result } = renderHook(() => useTradingChart('FIXTURE', '1h', 'forex'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.liquidations).toEqual([]);
    expect(result.current.candles).toEqual([]);
    expect(result.current.isConnected).toBe(false);
  });
  it('clears liquidation events when switching from futures to another asset and market', async () => {
    vi.stubGlobal('WebSocket', FixtureWebSocket);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, json: async () => url.includes('allForceOrders') ? [historicalLiquidation] : history })));
    const { result, rerender } = renderHook(({ symbol, market }) => useTradingChart(symbol, '1h', market), {
      initialProps: { symbol: 'BTCUSDT', market: 'futures' as 'futures' | 'stock' },
    });
    await waitFor(() => expect(result.current.liquidations).toHaveLength(1));
    rerender({ symbol: 'FIXTURE_STOCK', market: 'stock' });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.liquidations).toEqual([]);
  });
  it('ignores a late liquidation response belonging to the previous asset', async () => {
    vi.stubGlobal('WebSocket', FixtureWebSocket);
    let resolveOld: (response: { ok: boolean; json: () => Promise<typeof historicalLiquidation[]> }) => void;
    const oldRequest = new Promise<{ ok: boolean; json: () => Promise<typeof historicalLiquidation[]> }>(resolve => { resolveOld = resolve; });
    const fetchMock = vi.fn((url: string) => url.includes('allForceOrders') ? oldRequest : Promise.resolve({ ok: true, json: async () => history }));
    vi.stubGlobal('fetch', fetchMock);
    const { result, rerender } = renderHook(({ symbol, market }) => useTradingChart(symbol, '1h', market), {
      initialProps: { symbol: 'BTCUSDT', market: 'futures' as 'futures' | 'stock' },
    });
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.includes('allForceOrders'))).toBe(true));
    rerender({ symbol: 'FIXTURE_STOCK', market: 'stock' });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => resolveOld({ ok: true, json: async () => [historicalLiquidation] }));
    expect(result.current.liquidations).toEqual([]);
  });
  it('ignores a late candle event from the previous asset connection', async () => {
    FixtureWebSocket.instances = [];
    vi.stubGlobal('WebSocket', FixtureWebSocket);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => history })));
    const { result, rerender } = renderHook(({ symbol, market }) => useTradingChart(symbol, '1h', market), {
      initialProps: { symbol: 'BTCUSDT', market: 'spot' as 'spot' | 'stock' },
    });
    await waitFor(() => expect(FixtureWebSocket.instances).toHaveLength(1));
    const oldSocket = FixtureWebSocket.instances[0];
    rerender({ symbol: 'FIXTURE_STOCK', market: 'stock' });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => oldSocket.onmessage?.(new MessageEvent('message', { data: JSON.stringify({
      k: { t: 1700003600000, o: '999', h: '1000', l: '998', c: '999', v: '10' },
    }) })));
    expect(result.current.candles).toHaveLength(1);
    expect(result.current.lastPrice).toBe(101);
  });
  it('does not present the old asset history when the new asset request fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('FIXTURE_B')) throw new Error('fixture offline');
      return { json: async () => history };
    }));
    const { result, rerender } = renderHook(({ symbol }) => useTradingChart(symbol, '1h', 'stock'), { initialProps: { symbol: 'FIXTURE_A' } });
    await waitFor(() => expect(result.current.lastPrice).toBe(101));
    rerender({ symbol: 'FIXTURE_B' });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.candles).toEqual([]);
    expect(result.current.volume).toEqual([]);
    expect(result.current.lastPrice).toBeNull();
    expect(result.current.vwap).toEqual([]);
    expect(result.current.isConnected).toBe(false);
  });
  it('does not reconnect a disposed asset socket after a delayed close event', async () => {
    FixtureWebSocket.instances = [];
    vi.stubGlobal('WebSocket', FixtureWebSocket);
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => history })));
    const { unmount } = renderHook(() => useTradingChart('BTCUSDT', '1h', 'spot'));
    await waitFor(() => expect(FixtureWebSocket.instances).toHaveLength(1));
    const oldSocket = FixtureWebSocket.instances[0];
    vi.useFakeTimers();
    try {
      unmount();
      act(() => oldSocket.onclose?.(new CloseEvent('close', { code: 1006 })));
      act(() => vi.advanceTimersByTime(3001));
      expect(FixtureWebSocket.instances).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });
});
