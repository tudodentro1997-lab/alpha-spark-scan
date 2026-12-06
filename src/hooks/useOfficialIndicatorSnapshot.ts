import { useEffect, useState } from 'react';
import { authFetch, getApiBaseUrl } from '@/lib/exchange-hub-api';
import { matchingIndicatorSnapshot, customChartSettings, type OfficialIndicatorSnapshot } from '@/lib/official-indicator-snapshot';
import type { ChartIndicatorSettings } from '@/lib/chart-types';

const cache = new Map<string, OfficialIndicatorSnapshot>();
const pending = new Map<string, Promise<OfficialIndicatorSnapshot>>();
async function load(symbol: string, market: string, timeframe: string, settingsKey: string) {
  const key = [symbol, market, timeframe, settingsKey].join(':');
  const cached = cache.get(key);
  if (cached && Date.now() - cached.asOf < 15000) return cached;
  if (pending.has(key)) return pending.get(key)!;
  const task = (async () => {
    const params = new URLSearchParams({ market, timeframe });
    if (settingsKey !== 'null') params.set('settings', settingsKey);
    const response = await authFetch(`${getApiBaseUrl()}/market/chart-indicators/${encodeURIComponent(symbol.replace('/', '-'))}?${params}`, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('CHART_INDICATORS_UNAVAILABLE');
    const body = await response.json();
    const snapshot = matchingIndicatorSnapshot(body?.data, symbol, market, timeframe);
    if (!snapshot) throw new Error('CHART_SNAPSHOT_IDENTITY_MISMATCH');
    cache.set(key, snapshot); while (cache.size > 32) cache.delete(cache.keys().next().value);
    return snapshot;
  })();
  pending.set(key, task);
  try { return await task; } finally { pending.delete(key); }
}

export function useOfficialIndicatorSnapshot(symbol: string, market: string, timeframe: string, attached?: OfficialIndicatorSnapshot | null, settings?: ChartIndicatorSettings) {
  const [loaded, setLoaded] = useState<OfficialIndicatorSnapshot | null>(null);
  const settingsKey = JSON.stringify(customChartSettings(settings));
  const accept = (value?: OfficialIndicatorSnapshot | null) => {
    const matched = matchingIndicatorSnapshot(value, symbol, market, timeframe);
    return matched && (settingsKey === 'null' ? matched.parameters.profile === 'andros-classic-v1' : JSON.stringify(matched.parameters.settings) === settingsKey) ? matched : null;
  };
  const preferred = accept(attached);
  useEffect(() => {
    let cancelled = false;
    setLoaded(null);
    if (preferred || !['spot', 'futures', 'forex', 'stock', 'commodity'].includes(market)) return;
    const refresh = () => { void load(symbol, market, timeframe, settingsKey).then(snapshot => { if (!cancelled) setLoaded(snapshot); }).catch(() => { if (!cancelled) setLoaded(null); }); };
    refresh(); const timer = setInterval(refresh, 60000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [symbol, market, timeframe, preferred, settingsKey]);
  return preferred || accept(loaded);
}
