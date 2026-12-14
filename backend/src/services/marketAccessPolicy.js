export const MARKET_FEATURES = Object.freeze({
  MANUAL_ANALYSIS: 'MANUAL_ANALYSIS',
  AUTOSCAN: 'AUTOSCAN',
  AUTO_SIGNALS: 'AUTO_SIGNALS',
  RADAR_EXECUTION: 'RADAR_EXECUTION',
  REAL_EXECUTION: 'REAL_EXECUTION',
});

const PUBLIC_FUTURES_ANALYSIS_FEATURES = new Set([
  MARKET_FEATURES.MANUAL_ANALYSIS,
]);

export function canAccessMarket({
  user = null,
  marketType = 'spot',
  feature = MARKET_FEATURES.MANUAL_ANALYSIS,
  isAdmin = false,
} = {}) {
  const admin = isAdmin === true || user?.isAdmin === true || user?.role === 'admin';
  const market = String(marketType || 'spot').toLowerCase();
  if (admin) return { allowed: true, reasonCode: 'ADMIN_MARKET_ACCESS' };
  if (market !== 'futures') return { allowed: true, reasonCode: 'PUBLIC_NON_FUTURES_ACCESS' };
  if (PUBLIC_FUTURES_ANALYSIS_FEATURES.has(feature)) {
    return { allowed: true, reasonCode: 'PUBLIC_FUTURES_ANALYSIS_ONLY' };
  }
  return { allowed: false, reasonCode: 'PUBLIC_FUTURES_OPERATION_BLOCKED' };
}
