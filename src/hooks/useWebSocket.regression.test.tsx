import { act, renderHook } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useWebSocket } from './useWebSocket';
import { useMarketRoleEpoch } from './useCryptoMarket';
vi.mock('@/lib/exchange-hub-api', () => ({ getStoredAuthToken: () => window.localStorage.getItem('auth_token') }));
class Socket {
  static OPEN = 1;
  static instances: Socket[] = [];
  readyState = 1;
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (event: { data: string }) => void;
  send = vi.fn();
  close = vi.fn(() => this.onclose?.());
  constructor(public url: string) { Socket.instances.push(this); }
}
describe('WebSocket lifecycle', () => {
  beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); Socket.instances = []; vi.stubGlobal('WebSocket', Socket); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  it('does not reconnect after unmount or keep its REST fallback alive', async () => {
    const fallback = vi.fn(async () => {});
    const { unmount } = renderHook(() => useWebSocket({ url: 'ws://fixture', fallback }));
    act(() => Socket.instances[0].onclose?.());
    unmount();
    const calls = fallback.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(Socket.instances).toHaveLength(1);
    expect(fallback.mock.calls).toHaveLength(calls);
  });
  it('ignores old socket messages and keeps the latest callback', async () => {
    const old = vi.fn(), current = vi.fn();
    const { rerender } = renderHook(({ url, callback }) => useWebSocket({ url, onMessage: callback }), { initialProps: { url: 'ws://old', callback: old } });
    const socket = Socket.instances[0];
    rerender({ url: 'ws://new', callback: current });
    act(() => { socket.onmessage?.({ data: '{"type":"DATA"}' }); Socket.instances[1].onmessage?.({ data: '{"type":"DATA"}' }); });
    expect(old).not.toHaveBeenCalled(); expect(current).toHaveBeenCalledTimes(1);
  });
  it('does not overlap slow REST fallback requests and stops on handshake', async () => {
    let finish!: () => void;
    const fallback = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    renderHook(() => useWebSocket({ url: 'ws://fixture', fallback }));
    act(() => Socket.instances[0].onclose?.());
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(fallback).toHaveBeenCalledTimes(1);
    act(() => Socket.instances.at(-1)?.onmessage?.({ data: '{"type":"CONNECTED"}' }));
    finish();
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(fallback).toHaveBeenCalledTimes(1);
  });
  it('authenticates in a frame and waits for the server acknowledgement', () => {
    localStorage.setItem('auth_token', 'fixture-token');
    const { result } = renderHook(() => useWebSocket({ url: 'ws://fixture' }));
    const socket = Socket.instances[0];
    act(() => socket.onmessage?.({ data: '{"type":"CONNECTED","data":{"authenticated":false}}' }));
    expect(result.current.isLive).toBe(false);
    expect(JSON.parse(socket.send.mock.calls[0][0])).toEqual({ type: 'AUTHENTICATE', data: { token: 'fixture-token' } });
    act(() => socket.onmessage?.({ data: '{"type":"AUTHENTICATED","data":{"authenticated":true}}' }));
    expect(result.current.isLive).toBe(true);
    expect(socket.url).not.toContain('fixture-token');
  });
  it('closes the old socket when the authenticated account changes or logs out', () => {
    localStorage.setItem('auth_token', 'account-a');
    const { rerender } = renderHook(() => useWebSocket({ url: 'ws://fixture' }));
    localStorage.setItem('auth_token', 'account-b');
    rerender();
    expect(Socket.instances[0].close).toHaveBeenCalledOnce();
    localStorage.removeItem('auth_token');
    rerender();
    expect(Socket.instances[1].close).toHaveBeenCalledOnce();
    expect(Socket.instances).toHaveLength(3);
  });
  it('binds the socket to account identity even when both accounts have the same role and token', () => {
    localStorage.setItem('auth_token', 'fixture-token');
    const events = vi.fn();
    const { rerender } = renderHook(({ account }) => {
      const scope = useMarketRoleEpoch(true, account, true);
      return useWebSocket({ url: 'ws://fixture', connectionScope: scope.current.epoch, onMessage: events });
    }, { initialProps: { account: 'account-a' } });
    const socketA = Socket.instances[0];
    rerender({ account: 'account-b' });
    expect(Socket.instances).toHaveLength(2);
    act(() => {
      socketA.onmessage?.({ data: '{"type":"SCAN_RESULT","data":{"symbol":"OLD"}}' });
      Socket.instances[1].onmessage?.({ data: '{"type":"SCAN_RESULT","data":{"symbol":"SHARED"}}' });
    });
    expect(events).toHaveBeenCalledTimes(1);
    expect(events).toHaveBeenCalledWith({ type: 'SCAN_RESULT', data: { symbol: 'SHARED' } });
  });
  it('ignores an administrator socket after role revocation and preserves new-connection events', () => {
    localStorage.setItem('auth_token', 'fixture-token');
    const events = vi.fn();
    const { rerender } = renderHook(({ admin }) => {
      const scope = useMarketRoleEpoch(admin, 'account-a', true);
      return useWebSocket({ url: 'ws://fixture', connectionScope: scope.current.epoch, onMessage: events });
    }, { initialProps: { admin: true } });
    const adminSocket = Socket.instances[0];
    rerender({ admin: false });
    expect(Socket.instances).toHaveLength(2);
    act(() => {
      adminSocket.onmessage?.({ data: '{"type":"SCAN_RESULT"}' });
      Socket.instances[1].onmessage?.({ data: '{"type":"PRICE_UPDATE"}' });
    });
    expect(events).toHaveBeenCalledTimes(1);
    expect(events).toHaveBeenCalledWith({ type: 'PRICE_UPDATE' });
  });
  it('drops an old account event even before the previous socket effect is cleaned up', () => {
    localStorage.setItem('auth_token', 'fixture-token');
    const events = vi.fn();
    const { rerender } = renderHook(({ account }) => {
      const scope = useMarketRoleEpoch(true, account, true);
      useWebSocket({ url: 'ws://fixture', connectionScope: scope.current.epoch, onMessage: events });
      useLayoutEffect(() => {
        if (account === 'account-b') oldSocket?.onmessage?.({ data: '{"type":"SCAN_RESULT","data":{"symbol":"OLD"}}' });
      }, [account]);
    }, { initialProps: { account: 'account-a' } });
    const oldSocket = Socket.instances[0];
    rerender({ account: 'account-b' });
    expect(events).not.toHaveBeenCalled();
    expect(oldSocket.close).toHaveBeenCalledOnce();
  });
  it('does not report the old socket live or send on it during an identity change', () => {
    const observed = vi.fn();
    const { rerender } = renderHook(({ account }) => {
      const scope = useMarketRoleEpoch(true, account, true);
      const socket = useWebSocket({ url: 'ws://fixture', connectionScope: scope.current.epoch });
      useLayoutEffect(() => {
        if (account === 'account-b') {
          observed(socket.isLive);
          socket.send({ type: 'SUBSCRIBE', data: { channel: 'scans' } });
        }
      }, [account, socket]);
      return socket;
    }, { initialProps: { account: 'account-a' } });
    const oldSocket = Socket.instances[0];
    act(() => oldSocket.onmessage?.({ data: '{"type":"CONNECTED"}' }));
    rerender({ account: 'account-b' });
    expect(observed).toHaveBeenCalledWith(false);
    expect(oldSocket.send).not.toHaveBeenCalled();
  });
  it('reconnects on temporary auth outage without erasing stored credentials', async () => {
    localStorage.setItem('auth_token', 'fixture-token');
    renderHook(() => useWebSocket({ url: 'ws://fixture' }));
    act(() => Socket.instances[0].onmessage?.({ data: '{"type":"SERVER_UNAVAILABLE","data":{"error":"AUTH_UNAVAILABLE"}}' }));
    expect(localStorage.getItem('auth_token')).toBe('fixture-token');
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(Socket.instances).toHaveLength(2);
  });
});
