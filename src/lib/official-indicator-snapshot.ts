import type { Time, LineData } from 'lightweight-charts';
import { sameKronosSymbol } from './kronos-identity';

export interface OfficialIndicatorSnapshot {
  version: 1;
  snapshotId: string;
  symbol: string;
  requestedSymbol?: string;
  market: string;
  exchange: string;
  source: string;
  timeframe: string;
  asOf: number;
  lastClosedAt: number;
  priceTickSize?: number;
  provider: string;
  engineVersion: string;
  confirmed: boolean;
  parameters: { profile: string; settings?: Record<string, Record<string, number>> };
  visualOnly?: boolean;
  candles: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number | null }>;
  series: Record<string, Array<number | null>>;
}

const identity = (value: string) => value.split(':')[0].toUpperCase().replace(/[^A-Z0-9]/g, '');
export function customChartSettings(settings?: import('./chart-types').ChartIndicatorSettings) {
  const defaults = { ema9: { period: 9 }, ema21: { period: 21 }, ema50: { period: 50 }, ema200: { period: 200 },
    rsi: { period: 14 }, bb: { period: 20, multiplier: 2 }, macd: { fast: 12, slow: 26, signal: 9 } };
  if (!settings) return null;
  const result = Object.fromEntries(Object.entries(defaults).map(([key, fields]) => {
    const configured = (settings[key] || {}) as Record<string, unknown>;
    return [key, Object.fromEntries(Object.entries(fields).map(([field, value]) => [field, Object.prototype.hasOwnProperty.call(configured, field) ? configured[field] : value]))];
  }));
  return JSON.stringify(result) === JSON.stringify(defaults) ? null : result;
}
export function matchingIndicatorSnapshot(snapshot: OfficialIndicatorSnapshot | null | undefined, symbol: string, market: string, timeframe: string) {
  const traditionalAlias = snapshot?.exchange === 'yahoo' && ['forex', 'stock', 'commodity'].includes(market) &&
    typeof snapshot.requestedSymbol === 'string' && identity(snapshot.requestedSymbol) === identity(symbol);
  if (!snapshot || snapshot.version !== 1 || !snapshot.confirmed || snapshot.timeframe !== timeframe || snapshot.market !== market ||
      typeof snapshot.symbol !== 'string' || typeof snapshot.snapshotId !== 'string' || !/^[a-f0-9]{64}$/.test(snapshot.snapshotId) ||
      (!traditionalAlias && (market === 'futures' && symbol.includes(':') ? !sameKronosSymbol(snapshot.symbol, symbol) : identity(snapshot.symbol) !== identity(symbol))) || !Array.isArray(snapshot.candles) || !snapshot.candles.length || snapshot.candles.length > 5000 || !snapshot.series ||
      !Number.isFinite(snapshot.lastClosedAt) || snapshot.lastClosedAt > snapshot.asOf) return null;
  const n = snapshot.candles.length;
  if (Object.values(snapshot.series).some(values => !Array.isArray(values) || values.length !== n || values.some(v => v !== null && (typeof v !== 'number' || !Number.isFinite(v))))) return null;
  if (snapshot.candles.some((c, i) => !Number.isFinite(c.time) || i > 0 && c.time <= snapshot.candles[i - 1].time)) return null;
  return snapshot;
}

export function officialPoints(snapshot: OfficialIndicatorSnapshot | null, key: string): LineData<Time>[] {
  if (!snapshot) return [];
  return (snapshot.series[key] || []).flatMap((v, i) => v === null || !Number.isFinite(v) ? [] : [{ time: (snapshot.candles[i].time / 1000) as Time, value: v }]);
}

export function officialPanelIndicators(snapshot: OfficialIndicatorSnapshot | null, offset = 1): import('../engines/IndicatorsEngine').IndicatorData | null {
  if (!snapshot) return null;
  const get = (key: string) => snapshot.series[key]?.at(-offset);
  const required = ['ema9', 'ema21', 'ema50', 'ema200', 'rsi', 'macd', 'macdSignal', 'macdHistogram', 'atr', 'volumeSma20'];
  if (required.some(k => get(k) == null || !Number.isFinite(get(k)))) return null;
  return { ema9: get('ema9')!, ema21: get('ema21')!, ema50: get('ema50')!, ema200: get('ema200')!, rsi: get('rsi')!,
    macd: { value: get('macd')!, signal: get('macdSignal')!, histogram: get('macdHistogram')! }, atr: get('atr')!, avgVolume20: get('volumeSma20')! };
}
