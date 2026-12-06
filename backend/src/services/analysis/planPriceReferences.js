const positivePrice = value => {
  if (!(typeof value === 'number' || typeof value === 'string' && value.trim())) return null;
  const price = Number(value);
  return Number.isFinite(price) && price > 0 ? price : null;
};

export function isPlanEntryRangeValid(direction, { low, high, stop, target }) {
  if (![low, high, stop, target].every(value => Number.isFinite(value) && value > 0) || low > high) return false;
  if (direction === 'LONG') return stop < low && high < target;
  if (direction === 'SHORT') return target < low && high < stop;
  return false;
}

function grossRiskReward(direction, price, stop, target) {
  if (!isPlanEntryRangeValid(direction, { low:price, high:price, stop, target })) return null;
  const ratio = Math.abs(target - price) / Math.abs(price - stop);
  return Number.isFinite(ratio) ? ratio : null;
}

const targetSources = new Set(['STRUCTURAL_LIQUIDITY', 'SETUP_AWARE', 'MATHEMATICAL_PROJECTION', 'UNVERIFIED_PROJECTION']);
const rangeSources = new Set(['technical_zone', 'auto_tolerance', 'single_entry']);

// Describes existing prices and geometry. It does not fetch a quote or authorize entry.
export function describePlanPriceReferences(snapshot, consumer) {
  const direction = snapshot?.rawSignal;
  const plan = snapshot?.tradePlan;
  const zone = plan?.entry?.zone;
  const referenceEntry = positivePrice(plan?.entry?.price);
  const stop = positivePrice(plan?.stop?.price);
  const target = positivePrice(plan?.targets?.[0]?.price);
  const rawTargetSource = plan?.targets?.[0]?.source;
  const low = positivePrice(zone?.bottom), high = positivePrice(zone?.top);
  const hasRange = zone?.bottom != null && zone?.top != null;
  const rangeValid = isPlanEntryRangeValid(direction, { low, high, stop, target });
  const conservativeEntry = rangeValid ? direction === 'LONG' ? high : low : null;
  const source = consumer === 'MANUAL' ? 'technical_zone' : rangeSources.has(zone?.source) ? zone.source : 'unverified';
  return {
    analysisClose: consumer === 'MANUAL' ? positivePrice(snapshot?.analysisPrice) : null,
    referenceEntry,
    plannedEntry: consumer === 'MANUAL' ? positivePrice(snapshot?.tradeStrategy?.plannedEntry) : null,
    currentQuote: null,
    entryRange: rangeValid ? { low, high, source } : null,
    rangeStatus: rangeValid ? 'VALID' : hasRange && stop !== null && target !== null ? 'INVALID' : 'UNAVAILABLE',
    riskAt: {
      referenceEntry: grossRiskReward(direction, referenceEntry, stop, target),
      conservativeEntry: grossRiskReward(direction, conservativeEntry, stop, target)
    },
    conservativeEntry,
    targetSource: target === null ? null : targetSources.has(rawTargetSource) ? rawTargetSource : 'UNKNOWN'
  };
}
