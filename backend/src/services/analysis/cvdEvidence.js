export function usableCvdEvidence(value, { now = Date.now(), exchange = null, marketType = null, symbol = null, allowFuturesContext = false, historical = null } = {}) {
  if (!value || value.available !== true || value.state !== 'READY') return null;
  const finite = x => typeof x === 'number' && Number.isFinite(x);
  if (![value.lastEventAt, value.receivedAt, value.windowStart, value.windowEnd, value.validUntil, value.delta, value.volume].every(finite) ||
      value.volume <= 0 || value.windowStart > value.windowEnd || value.windowEnd > now || value.receivedAt > now || value.validUntil < now ||
      value.lastEventAt > now || value.lastEventAt < value.windowStart || value.lastEventAt > value.windowEnd) return null;
  const provenance = value.provenance || {};
  if (!provenance.exchange || !provenance.marketType || !provenance.symbol) return null;
  const normalize = input => String(input).toUpperCase().replace(/[/:]/g, '').replace(/USDTUSDT$/, 'USDT');
  if (exchange && provenance.exchange !== exchange || symbol && normalize(provenance.symbol) !== normalize(symbol)) return null;
  if (marketType && provenance.marketType !== marketType && !(allowFuturesContext && marketType === 'spot' && provenance.marketType === 'futures')) return null;
  if (historical != null && provenance.historical !== historical) return null;
  return value;
}
