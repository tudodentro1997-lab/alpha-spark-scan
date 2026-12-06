import type { MarketOverview } from './exchange-hub-api';
import { spotAssetFromBase, type MarketNavigationAsset } from './market-navigation';

export interface HeatmapCell { asset: MarketNavigationAsset; change: number; volume: number }
export function buildHeatmapCells(overview: MarketOverview | null, pairs: readonly string[], limit = 12): HeatmapCell[] {
  const unique = new Map<string, HeatmapCell>();
  for (const item of [...(overview?.topGainers || []), ...(overview?.topLosers || [])]) {
    const asset = spotAssetFromBase(item.symbol, pairs);
    if (asset && typeof item.change === 'number' && Number.isFinite(item.change) && typeof item.volume === 'number' && Number.isFinite(item.volume) && item.volume > 0)
      unique.set(asset.pair, { asset, change: item.change, volume: item.volume });
  }
  return [...unique.values()].sort((a, b) => b.volume - a.volume).slice(0, Math.max(0, limit));
}
export function isHeatmapStale(receivedAt: string | null | undefined, now: number): boolean {
  const timestamp = receivedAt ? Date.parse(receivedAt) : NaN;
  return !Number.isFinite(timestamp) || now - timestamp > 300_000 || timestamp > now + 30_000;
}
