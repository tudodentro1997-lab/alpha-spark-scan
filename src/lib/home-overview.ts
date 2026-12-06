import type { MarketOverview } from './exchange-hub-api';

const HOME_OVERVIEW_FRESH_MS = 3 * 60_000;
const FUTURE_CLOCK_TOLERANCE_MS = 30_000;

function parseTimestamp(value: number | string | null | undefined): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return null;
    return value < 1e12 ? value * 1000 : value;
  }

  if (typeof value !== 'string' || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function getOverviewSourceTimestamp(overview: MarketOverview | null): number | null {
  if (!overview) return null;
  const timestamps = [parseTimestamp(overview.updatedAt), parseTimestamp(overview.moversReceivedAt)]
    .filter((value): value is number => value != null);
  return timestamps.length ? Math.max(...timestamps) : null;
}

export function getHomeMarketFreshness(overview: MarketOverview | null, now = Date.now()) {
  const timestamp = getOverviewSourceTimestamp(overview);
  if (timestamp == null) return { current: false, label: 'Atualização indisponível', timestamp: null };

  const age = now - timestamp;
  if (age < -FUTURE_CLOCK_TOLERANCE_MS) return { current: false, label: 'Horário inválido', timestamp };
  if (age > HOME_OVERVIEW_FRESH_MS) {
    const minutes = Math.floor(age / 60_000);
    return { current: false, label: `Atualizado há ${minutes} min`, timestamp };
  }
  return { current: true, label: age < 60_000 ? 'Atualizado agora' : `Atualizado há ${Math.floor(age / 60_000)} min`, timestamp };
}

export function hasUsableMarketOverview(overview: MarketOverview | null): overview is MarketOverview {
  if (!overview) return false;
  if (getOverviewSourceTimestamp(overview) != null) return true;
  if (overview.importantNews?.length || overview.topGainers?.length || overview.topLosers?.length) return true;
  return [
    overview.marketCap,
    overview.volume24h,
    overview.btcDominance,
    overview.ethDominance,
    overview.fearGreed,
    overview.btcPrice,
  ].some(value => typeof value === 'number' && Number.isFinite(value));
}

export function mergeHomeMarketOverview(
  current: MarketOverview | null,
  next: MarketOverview,
): MarketOverview {
  if (!hasUsableMarketOverview(next)) return current || next;
  if (!hasUsableMarketOverview(current)) return next;

  const currentTimestamp = getOverviewSourceTimestamp(current);
  const nextTimestamp = getOverviewSourceTimestamp(next);
  if (currentTimestamp != null && (nextTimestamp == null || nextTimestamp < currentTimestamp)) return current;
  return next;
}
