const validTime = value => Number.isSafeInteger(value) && value > 0;

export function detectionQuoteMaxAge(value = process.env.ANDROS_RADAR_SHADOW_QUOTE_MAX_AGE_MS) {
  if (value === undefined || value === '') return 15000;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1000 && parsed <= 30000 ? parsed : 15000;
}

export function assessDetectionQuote(quote, identity, detectedAt, maxAgeMs = 15000) {
  if (!quote) return { status: 'MISSING' };
  if (quote.symbol !== identity?.symbol || quote.exchange !== identity?.exchange || quote.market !== identity?.market ||
      quote.exchange !== 'binance' || !['spot', 'futures'].includes(quote.market)) return { status: 'IDENTITY_MISMATCH' };
  if (!Number.isFinite(quote.price) || quote.price <= 0 || !validTime(quote.eventAt) || !validTime(quote.receivedAt) ||
      !validTime(quote.requestedAt) || !validTime(detectedAt) || !Number.isSafeInteger(maxAgeMs) || maxAgeMs < 1000 || maxAgeMs > 30000) return { status: 'INVALID' };
  if (quote.eventAt > detectedAt || quote.receivedAt > detectedAt) return { status: 'FUTURE' };
  if (quote.requestedAt > quote.receivedAt || quote.eventAt > quote.receivedAt) return { status: 'INVALID' };
  const ageMs = detectedAt - quote.eventAt;
  if (ageMs > maxAgeMs || detectedAt - quote.receivedAt > maxAgeMs) return { status: 'STALE', ageMs };
  return { status: 'VALID', ageMs };
}
