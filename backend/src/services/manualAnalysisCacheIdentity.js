export function buildManualAnalysisCacheKey({
  exchange,
  marketType,
  symbol,
  engineVersion,
  scoreVersion,
  configHash,
  maxCandleCloseTime,
} = {}) {
  const values = { exchange, marketType, symbol, engineVersion, scoreVersion, configHash, maxCandleCloseTime };
  const missing = Object.entries(values).filter(([, value]) => value === null || value === undefined || value === '').map(([key]) => key);
  if (missing.length) throw new Error(`MANUAL_CACHE_IDENTITY_MISSING:${missing.join(',')}`);
  return [exchange, marketType, symbol, engineVersion, scoreVersion, configHash, maxCandleCloseTime]
    .map(value => String(value).trim().toLowerCase())
    .join(':');
}
