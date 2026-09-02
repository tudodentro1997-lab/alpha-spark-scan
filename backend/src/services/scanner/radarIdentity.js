import crypto from 'crypto';

export function normalizeRadarExchange(exchange = 'binance') {
  return String(exchange || 'binance').trim().toLowerCase() || 'binance';
}

export function buildRadarIdentity({ exchange = 'binance', symbol, marketType = 'futures' } = {}) {
  return {
    exchange: normalizeRadarExchange(exchange),
    symbol: String(symbol || '').trim().toUpperCase(),
    marketType: String(marketType || 'futures').trim().toLowerCase() === 'spot' ? 'spot' : 'futures'
  };
}

export function buildOpportunityId({ exchange, symbol, marketType, direction, route, setupType, keyLevel, detectedAt } = {}) {
  const bucket = Math.floor(new Date(detectedAt || Date.now()).getTime() / (15 * 60 * 1000));
  const key = [
    normalizeRadarExchange(exchange), String(marketType || 'futures').toLowerCase(), String(symbol || '').toUpperCase(),
    String(direction || 'NO_TRADE').toUpperCase(), String(route || 'UNKNOWN').toUpperCase(),
    String(setupType || 'UNKNOWN').toUpperCase(), Number.isFinite(Number(keyLevel)) ? Number(keyLevel).toFixed(8) : 'NO_LEVEL', bucket
  ].join('|');
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 24);
}

export function buildRadarSnapshotId({ opportunityId, observedAt = Date.now(), price } = {}) {
  return crypto.createHash('sha256')
    .update([opportunityId || 'unknown', new Date(observedAt).toISOString(), Number(price || 0).toFixed(8)].join('|'))
    .digest('hex').slice(0, 24);
}
