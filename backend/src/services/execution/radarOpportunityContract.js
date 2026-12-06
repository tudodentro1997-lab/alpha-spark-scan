// Research boundary only: a valid contract is not permission to trade.
const text = value => typeof value === 'string' && value.trim().length > 0;
const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;

export function validateRadarOpportunityV1(input, now) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { valid: false, errors: ['INVALID_CONTRACT'] };
  if (input.version !== 'radar-opportunity-v1') errors.push('INVALID_VERSION');
  for (const key of ['signalId', 'symbol', 'sourceExchange', 'timeframe', 'thesis', 'reevaluationState', 'strategyVersion']) {
    if (!text(input[key])) errors.push(`MISSING_${key.toUpperCase()}`);
  }
  if (!['spot', 'futures'].includes(input.sourceMarket)) errors.push('INVALID_SOURCE_MARKET');
  if (!['LONG', 'SHORT'].includes(input.direction)) errors.push('INVALID_DIRECTION');
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(input.issuedAt) || input.issuedAt <= 0 || input.issuedAt > now) errors.push('INVALID_ISSUED_AT');
  if (!Number.isSafeInteger(input.validUntil) || !Number.isSafeInteger(now) || input.validUntil <= now || input.validUntil <= input.issuedAt) errors.push('INVALID_OR_EXPIRED_VALIDITY');
  for (const key of ['referencePrice', 'stopLoss', 'takeProfit', 'invalidation']) {
    if (!positive(input[key])) errors.push(`INVALID_${key.toUpperCase()}`);
  }
  const low = input.entryRange?.low, high = input.entryRange?.high;
  if (!positive(low) || !positive(high) || low > high) errors.push('INVALID_ENTRY_RANGE');
  else if (positive(input.stopLoss) && positive(input.takeProfit)) {
    const coherent = input.direction === 'LONG' ? input.stopLoss < low && high < input.takeProfit
      : input.direction === 'SHORT' ? input.takeProfit < low && high < input.stopLoss : false;
    if (!coherent) errors.push('INVALID_PLAN_GEOMETRY');
  }
  return { valid: errors.length === 0, errors };
}
