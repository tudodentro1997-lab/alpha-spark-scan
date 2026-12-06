export const FUTURES_ANALYSIS_TIMEFRAME = '15m';
export const FUTURES_TRIGGER_TIMEFRAME = '5m';

export function isFuturesMarket(marketType) {
  return String(marketType || '').trim().toLowerCase() === 'futures';
}

// The scanner keeps the 15m thesis and may publish a separately analyzed 5m
// signal. Only Radar may call the executor after a closed 5m trigger.
export function requiresFuturesRadarTrigger(marketType) {
  return isFuturesMarket(marketType);
}

export function isFutures15m5mShadowOnlyEnabled(environment = process.env) {
  return String(environment?.NEXUS_FUTURES_15M_5M_SHADOW_ONLY || '').trim().toLowerCase() === 'true';
}
