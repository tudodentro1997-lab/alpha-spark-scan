import { useCallback, useEffect, useRef, useState } from 'react';

export type CryptoMarket = 'spot' | 'futures';
type MarketIdentity = { isAdmin: boolean; isAuthenticated: boolean; epoch: number };

export function canAcceptSharedScan(identity: MarketIdentity, listenerEpoch: number): boolean {
  return identity.isAdmin && identity.isAuthenticated && identity.epoch === listenerEpoch;
}

export function allowedCryptoMarket(market: CryptoMarket, isAdmin: boolean): CryptoMarket | null {
  return market === 'futures' && !isAdmin ? null : market;
}

export function useMarketRoleEpoch(isAdmin: boolean, identity: string | null = null, isAuthenticated = true) {
  const current = useRef({ isAdmin, identity, isAuthenticated, epoch: 0 });
  if (current.current.isAdmin !== isAdmin || current.current.identity !== identity || current.current.isAuthenticated !== isAuthenticated) {
    current.current = { isAdmin, identity, isAuthenticated, epoch: current.current.epoch + 1 };
  }
  return current;
}

export function useCryptoMarket(isAdmin: boolean) {
  const [selection, setSelection] = useState<CryptoMarket>(isAdmin ? 'futures' : 'spot');

  useEffect(() => {
    setSelection(isAdmin ? 'futures' : 'spot');
  }, [isAdmin]);

  const setMarketType = useCallback((market: CryptoMarket) => {
    const allowed = allowedCryptoMarket(market, isAdmin);
    if (allowed) setSelection(allowed);
  }, [isAdmin]);

  return { marketType: allowedCryptoMarket(selection, isAdmin) ?? 'spot', setMarketType };
}
