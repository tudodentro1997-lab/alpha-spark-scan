// A display freshness bound, not a promise of liquidity or an entry threshold.
export const RADAR_QUOTE_MAX_AGE_MS = 15_000;
const unavailable = status => ({ version: 'radar-quote-observation-v1', status, operational: false, entryStatus: 'NOT_EVALUATED', validUntil: 0 });
const positive = value => {
  if (!['number', 'string'].includes(typeof value) || (typeof value === 'string' && !value.trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export function assessRadarQuote({ entry, trigger, timing, ticker, asOf } = {}) {
  const id = trigger?.identity;
  if (!entry?._id || !entry.opportunityId || entry.marketType !== 'spot' || !entry.exchange || !entry.symbol ||
      !trigger || trigger.status !== 'TECHNICAL_TRIGGER_OBSERVED' || trigger.operational !== false ||
      trigger.entryStatus !== 'NOT_EVALUATED' || trigger.opportunityId !== entry.opportunityId ||
      trigger.direction !== 'LONG' || trigger.triggerTimeframe !== '5m' || !['FULL', 'SCOUT'].includes(trigger.mode) ||
      !trigger.movementSnapshotId || !trigger.detectionSnapshotId || trigger.detectionSnapshotId !== entry.initialThesis?.snapshotId ||
      !id || id.exchange !== entry.exchange || id.marketType !== entry.marketType || id.symbol !== entry.symbol ||
      !timing || timing.exchange !== entry.exchange || timing.marketType !== entry.marketType || timing.symbol !== entry.symbol ||
      !Number.isFinite(asOf) || !Number.isFinite(trigger.triggerClosedAt) || trigger.triggerClosedAt > asOf ||
      !Number.isFinite(trigger.validUntil) || trigger.validUntil <= asOf || trigger.validUntil > trigger.triggerClosedAt + 360_000 ||
      !Number.isFinite(timing.requestedAt) || !Number.isFinite(timing.receivedAt) ||
      timing.requestedAt > timing.receivedAt || timing.receivedAt > asOf ||
      !Number.isFinite(ticker?.timestamp) || ticker.timestamp > timing.receivedAt || ticker.timestamp < trigger.triggerClosedAt) {
    return unavailable('QUOTE_UNAVAILABLE');
  }
  const bid = positive(ticker.bid), ask = positive(ticker.ask);
  if (bid == null || ask == null || ask < bid) return unavailable('QUOTE_INVALID');
  const validUntil = Math.min(ticker.timestamp + RADAR_QUOTE_MAX_AGE_MS, timing.receivedAt + RADAR_QUOTE_MAX_AGE_MS, trigger.validUntil);
  if (asOf >= validUntil) return unavailable('QUOTE_STALE');
  return { version: 'radar-quote-observation-v1', status: 'QUOTE_OBSERVED', opportunityId: entry.opportunityId,
    detectionSnapshotId: trigger.detectionSnapshotId, movementSnapshotId: trigger.movementSnapshotId,
    identity: { exchange: entry.exchange, marketType: entry.marketType, symbol: entry.symbol },
    bid, ask, spread: ask - bid, eventAt: ticker.timestamp, receivedAt: timing.receivedAt, validUntil,
    operational: false, entryStatus: 'NOT_EVALUATED' };
}
