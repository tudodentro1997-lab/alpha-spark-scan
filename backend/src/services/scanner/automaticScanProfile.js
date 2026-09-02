function boundedInteger(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.max(min, Math.min(max, Math.round(parsed)));
}

export const GLOBAL_AUTOSCAN_LIMIT = boundedInteger(
  process.env.SCAN_FAST_DISCOVERY_LIMIT,
  20,
  10,
  120
);

// Shared by manual Autoscan and the scheduled signal feed.
export const GLOBAL_AUTOSCAN_PROFILE = Object.freeze({
  scanScope: 'fast_discovery',
  fastDiscovery: true,
  fastDiscoveryLimit: GLOBAL_AUTOSCAN_LIMIT,
  respectFocus: false,
  // The scheduled Futures scanner uses the fast 5m lane by default. The
  // policy still requires a clean plan, closed candles and 15m alignment.
  autoscan5mMode: process.env.AUTOSCAN_5M_MODE || 'operational',
});
