const DEFAULT_EXCHANGE = 'binance';

function normalizeToken(value, fallback = '') {
  return String(value ?? fallback).trim().toLowerCase();
}

export function normalizeMarketSymbol(symbol = '') {
  const raw = String(symbol || '').trim().toUpperCase();
  if (!raw) return '';
  if (raw.includes('/')) return raw;
  return raw.endsWith('USDT') ? `${raw.slice(0, -4)}/USDT` : raw;
}

export function buildMarketIdentity(input = {}) {
  const exchange = normalizeToken(input.exchange, DEFAULT_EXCHANGE) || DEFAULT_EXCHANGE;
  const marketType = normalizeToken(input.marketType, 'spot') || 'spot';
  const symbol = normalizeMarketSymbol(input.symbol);

  if (!symbol) throw new Error('MARKET_IDENTITY_SYMBOL_REQUIRED');

  return Object.freeze({ exchange, marketType, symbol });
}

export function buildMarketIdentityKey(input = {}) {
  const identity = buildMarketIdentity(input);
  return `${identity.exchange}:${identity.marketType}:${identity.symbol}`;
}

export function buildMarketIdentityFilter(input = {}) {
  const identity = buildMarketIdentity(input);
  return {
    exchange: identity.exchange,
    marketType: identity.marketType,
    symbol: identity.symbol,
  };
}

export function buildSignalCooldownKey(input = {}) {
  const identityKey = buildMarketIdentityKey(input);
  const direction = String(input.direction || 'NO_TRADE').trim().toUpperCase();
  const timeframe = input.timeframe ? `:${String(input.timeframe).toLowerCase()}` : '';
  const mode = input.mode ? `:${String(input.mode).toLowerCase()}` : '';
  return `${identityKey}:${direction}${timeframe}${mode}`;
}
