import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { allowedCryptoMarket, canAcceptSharedScan, useCryptoMarket, useMarketRoleEpoch } from './useCryptoMarket';

describe('market selection for public and administrator', () => {
  it.each(['plus', 'pro', 'ultra', 'premium', 'PLUS'])('keeps public %s accounts in Spot', (plan) => {
    const { result } = renderHook(() => useCryptoMarket(false));
    expect(result.current.marketType).toBe('spot');
  });

  it('keeps the selected Spot when an administrator changes plans', () => {
    const { result, rerender } = renderHook(({ plan }) => { void plan; return useCryptoMarket(true); }, { initialProps: { plan: 'free' } });
    act(() => result.current.setMarketType('spot'));
    rerender({ plan: 'pro' });
    expect(result.current.marketType).toBe('spot');
  });

  it('refuses a public request to select Futures', () => {
    const { result } = renderHook(() => useCryptoMarket(false));
    act(() => result.current.setMarketType('futures'));
    expect(result.current.marketType).toBe('spot');
  });

  it('starts administrators in Futures and lets them explicitly choose Spot and Futures', () => {
    const { result } = renderHook(() => useCryptoMarket(true));
    expect(result.current.marketType).toBe('futures');
    act(() => result.current.setMarketType('spot'));
    expect(result.current.marketType).toBe('spot');
    act(() => result.current.setMarketType('futures'));
    expect(result.current.marketType).toBe('futures');
  });

  it('switches to Spot after administrator access is removed', () => {
    const { result, rerender } = renderHook(({ admin }) => useCryptoMarket(admin), { initialProps: { admin: true } });
    rerender({ admin: false });
    expect(result.current.marketType).toBe('spot');
  });

  it('restores the administrator default when access is granted', () => {
    const { result, rerender } = renderHook(({ admin }) => useCryptoMarket(admin), { initialProps: { admin: false } });
    rerender({ admin: true });
    expect(result.current.marketType).toBe('futures');
  });

  it('rejects explicit Futures analysis for public users instead of changing its market', () => {
    expect(allowedCryptoMarket('futures', false)).toBeNull();
  });

  it('preserves explicit Futures analysis for administrators', () => {
    expect(allowedCryptoMarket('futures', true)).toBe('futures');
  });

  it('preserves explicit Spot analysis for either role', () => {
    expect(allowedCryptoMarket('spot', false)).toBe('spot');
    expect(allowedCryptoMarket('spot', true)).toBe('spot');
  });

  it('invalidates an in-flight administrator request after access is removed', async () => {
    const { result, rerender } = renderHook(({ admin }) => useMarketRoleEpoch(admin), { initialProps: { admin: true } });
    const captured = result.current.current.epoch;
    let resolve!: (value: string) => void;
    const response = new Promise<string>((done) => { resolve = done; });
    const display = vi.fn();
    const pending = response.then((value) => {
      if (result.current.current.epoch === captured) display(value);
    });
    rerender({ admin: false });
    resolve('futures data');
    await pending;
    expect(display).not.toHaveBeenCalled();
    expect(result.current.current.epoch).not.toBe(captured);
    expect(result.current.current.isAdmin).toBe(false);
  });

  it('does not revive an old request if admin access is restored', () => {
    const { result, rerender } = renderHook(({ admin }) => useMarketRoleEpoch(admin), { initialProps: { admin: true } });
    const captured = result.current.current.epoch;
    rerender({ admin: false });
    rerender({ admin: true });
    expect(result.current.current.epoch).not.toBe(captured);
  });

  it('invalidates an in-flight request on a same-role account change', async () => {
    const { result, rerender } = renderHook(({ account }) => useMarketRoleEpoch(false, account), { initialProps: { account: 'account-a' } });
    const captured = result.current.current.epoch;
    let resolve!: (value: string) => void;
    const response = new Promise<string>((done) => { resolve = done; });
    const display = vi.fn();
    const pending = response.then((value) => {
      if (result.current.current.epoch === captured) display(value);
    });
    rerender({ account: 'account-b' });
    resolve('account-a result');
    await pending;
    expect(display).not.toHaveBeenCalled();
  });

  it('keeps the generation when an unchanged account and role rerender', () => {
    const { result, rerender } = renderHook(({ account }) => useMarketRoleEpoch(true, account), { initialProps: { account: 'account-a' } });
    const captured = result.current.current.epoch;
    rerender({ account: 'account-a' });
    expect(result.current.current.epoch).toBe(captured);
  });

  it('invalidates the request on logout even if the profile has not yet cleared', () => {
    const { result, rerender } = renderHook(({ authenticated }) => useMarketRoleEpoch(true, 'account-a', authenticated), { initialProps: { authenticated: true } });
    const captured = result.current.current.epoch;
    rerender({ authenticated: false });
    expect(result.current.current.epoch).not.toBe(captured);
  });

  it('accepts a shared scan without requiring a locally initiated scan', () => {
    expect(canAcceptSharedScan({ isAdmin: true, isAuthenticated: true, epoch: 0 }, 0)).toBe(true);
  });

  it('rejects shared scan callbacks captured before a same-role account change', () => {
    const { result, rerender } = renderHook(({ account }) => useMarketRoleEpoch(true, account), { initialProps: { account: 'account-a' } });
    const oldListener = result.current.current.epoch;
    rerender({ account: 'account-b' });
    expect(canAcceptSharedScan(result.current.current, oldListener)).toBe(false);
    expect(canAcceptSharedScan(result.current.current, result.current.current.epoch)).toBe(true);
  });

  it('rejects shared scan callbacks after administrator access is revoked', () => {
    expect(canAcceptSharedScan({ isAdmin: false, isAuthenticated: true, epoch: 1 }, 0)).toBe(false);
    expect(canAcceptSharedScan({ isAdmin: false, isAuthenticated: true, epoch: 1 }, 1)).toBe(false);
  });
});
