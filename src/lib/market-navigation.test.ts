import { describe, expect, it } from 'vitest';
import { spotAssetFromBase, isSafeNewsUrl } from './market-navigation';
import { buildHeatmapCells, isHeatmapStale } from './crypto-heatmap';
import type { MarketOverview } from './exchange-hub-api';

describe('identidade do mapa', () => {
  it('confirma o par Spot antes de navegar', () => {
    expect(spotAssetFromBase('btc', ['BTC/USDT'])).toEqual({ base: 'BTC', pair: 'BTC/USDT', exchange: 'binance', market: 'spot', newsTerm: 'BTC' });
    expect(spotAssetFromBase('BTC', ['BTC/USD'])).toBeNull();
    expect(spotAssetFromBase('../BTC', ['BTC/USDT'])).toBeNull();
  });
  it('nao mistura par desconhecido ou volume ausente com volume USDT', () => {
    const overview = { topGainers: [{symbol:'BTC',change:2,volume:100}, {symbol:'ETH',change:3}, {symbol:'OTHER',change:4,volume:50}], topLosers: [{symbol:'SOL',change:-1,volume:20}] } as MarketOverview;
    expect(buildHeatmapCells(overview, ['BTC/USDT','ETH/USDT','SOL/USDT']).map(x => x.asset.pair)).toEqual(['BTC/USDT','SOL/USDT']);
  });
  it('marca snapshot ausente, futuro ou antigo como desatualizado', () => {
    const now = Date.parse('2026-10-29T12:00:00Z');
    expect(isHeatmapStale(null, now)).toBe(true);
    expect(isHeatmapStale('2026-10-29T11:59:00Z', now)).toBe(false);
    expect(isHeatmapStale('2026-10-29T11:50:00Z', now)).toBe(true);
    expect(isHeatmapStale('2026-10-29T12:02:00Z', now)).toBe(true);
  });
  it('aceita somente links http(s) sem credenciais', () => {
    expect(isSafeNewsUrl('https://example.org/news')).toBe(true);
    expect(isSafeNewsUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeNewsUrl('https://user:password@example.org/')).toBe(false);
  });
});
