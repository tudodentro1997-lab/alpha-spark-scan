export function resolveChartExchange(value, market) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new Error('INVALID_CHART_EXCHANGE');
  if (['spot', 'futures'].includes(market) && ['binance', 'bybit'].includes(value)) return value;
  if (['forex', 'stock', 'commodity'].includes(market) && value === 'yahoo') return value;
  throw new Error('INVALID_CHART_EXCHANGE');
}

export function resolveChartSymbol(value, market, normalizeSymbol) {
  const raw = String(value || '').toUpperCase();
  const separator = raw.indexOf(':');
  const pair = separator < 0 ? raw : raw.slice(0, separator);
  const suffix = separator < 0 ? '' : raw.slice(separator);
  const symbol = (pair.includes('/') ? pair : pair.replace('-', '/')) + suffix;
  if (symbol.includes(':')) {
    if (market !== 'futures' || !/^[A-Z0-9_.-]+\/[A-Z0-9_.-]+:[A-Z0-9_.-]+$/.test(symbol)) throw new Error('INVALID_CHART_SYMBOL');
    return symbol;
  }
  return normalizeSymbol(symbol, market);
}
