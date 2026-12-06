export interface MarketNavigationAsset {
  base: string;
  pair: string;
  exchange: 'binance';
  market: 'spot' | 'futures';
  newsTerm: string;
}

export function spotAssetFromBase(value: string, availablePairs: readonly string[]): MarketNavigationAsset | null {
  const base = value.trim().toUpperCase();
  if (!/^[A-Z0-9]{2,15}$/.test(base) || base === 'USDT') return null;
  const pair = `${base}/USDT`;
  if (!availablePairs.includes(pair)) return null;
  return { base, pair, exchange: 'binance', market: 'spot', newsTerm: base };
}

export function isSafeNewsUrl(value: string): boolean {
  try { const url = new URL(value); return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password; }
  catch { return false; }
}
