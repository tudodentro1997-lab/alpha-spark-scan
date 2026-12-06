import { describe, expect, it } from 'vitest';
import type { MarketOverview } from './exchange-hub-api';
import { getHomeMarketFreshness, getOverviewSourceTimestamp, hasUsableMarketOverview, mergeHomeMarketOverview } from './home-overview';

const now = Date.parse('2026-10-30T12:00:00.000Z');

const emptyOverview: MarketOverview = {
  marketCap: null, volume24h: null, btcDominance: null, ethDominance: null,
  fearGreed: null, fearGreedClassification: null, trend: 'neutral', btcPrice: null,
  fundingRate: null, openInterest: null, longShortRatio: null, oiIncreasing: null,
  derivativesFallback: true, topGainers: [], topLosers: [], updatedAt: null,
  moversReceivedAt: null, unavailable: {}, importantNews: [],
};

describe('home market overview freshness', () => {
  it('does not call missing timestamps live', () => {
    expect(getHomeMarketFreshness(emptyOverview, now)).toEqual({ current: false, label: 'Atualização indisponível', timestamp: null });
  });

  it('normalizes a seconds timestamp to milliseconds', () => {
    expect(getOverviewSourceTimestamp({ ...emptyOverview, updatedAt: now / 1000 })).toBe(now);
  });

  it('uses the newest available source timestamp instead of a stale macro timestamp', () => {
    const overview = { ...emptyOverview, updatedAt: now - 10 * 60_000, moversReceivedAt: new Date(now - 20_000).toISOString() };
    expect(getOverviewSourceTimestamp(overview)).toBe(now - 20_000);
    expect(getHomeMarketFreshness(overview, now).current).toBe(true);
  });

  it('accepts data exactly at the three-minute freshness boundary', () => {
    expect(getHomeMarketFreshness({ ...emptyOverview, updatedAt: now - 180_000 }, now).current).toBe(true);
  });

  it('marks data stale just beyond the freshness boundary', () => {
    expect(getHomeMarketFreshness({ ...emptyOverview, updatedAt: now - 180_001 }, now)).toMatchObject({ current: false, label: 'Atualizado há 3 min' });
  });

  it('tolerates small clock skew but rejects a larger future timestamp', () => {
    expect(getHomeMarketFreshness({ ...emptyOverview, updatedAt: now + 30_000 }, now).current).toBe(true);
    expect(getHomeMarketFreshness({ ...emptyOverview, updatedAt: now + 30_001 }, now).label).toBe('Horário inválido');
  });

  it('recognizes meaningful metrics even when a provider omitted timestamps', () => {
    expect(hasUsableMarketOverview({ ...emptyOverview, btcPrice: 67_000 })).toBe(true);
  });

  it('preserves the last valid overview when a failed refresh returns an empty fallback', () => {
    const current = { ...emptyOverview, btcDominance: 59.38, updatedAt: now };
    expect(mergeHomeMarketOverview(current, emptyOverview)).toBe(current);
  });

  it('does not replace a newer websocket snapshot with an older poll response', () => {
    const current = { ...emptyOverview, btcDominance: 60, updatedAt: now };
    const older = { ...emptyOverview, btcDominance: 58, updatedAt: now - 60_000 };
    expect(mergeHomeMarketOverview(current, older)).toBe(current);
  });

  it('accepts a newer market snapshot and accepts the first usable response', () => {
    const current = { ...emptyOverview, btcDominance: 59, updatedAt: now - 60_000 };
    const newer = { ...emptyOverview, btcDominance: 60, updatedAt: now };
    expect(mergeHomeMarketOverview(current, newer)).toBe(newer);
    expect(mergeHomeMarketOverview(null, newer)).toBe(newer);
  });
});
