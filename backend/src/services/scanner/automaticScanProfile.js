function boundedInteger(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.max(min, Math.min(max, Math.round(parsed)));
}

export const GLOBAL_AUTOSCAN_LIMIT = boundedInteger(
  process.env.SCAN_FAST_DISCOVERY_LIMIT,
  70,
  10,
  120
);

// Shared by manual Autoscan, scheduled feed and WhatsApp Autoscan.
export const GLOBAL_AUTOSCAN_PROFILE = Object.freeze({
  scanScope: 'fast_discovery',
  fastDiscovery: true,
  fastDiscoveryLimit: GLOBAL_AUTOSCAN_LIMIT,
  respectFocus: false,
});
