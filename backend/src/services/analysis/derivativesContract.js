function finiteOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function normalizeDerivativesContract(input, { marketType = 'spot', source = null } = {}) {
  const raw = input && typeof input === 'object' ? input : {};
  const supportedMarket = String(marketType).toLowerCase() === 'futures';
  const values = {
    fundingRate: finiteOrNull(raw.fundingRate),
    openInterest: finiteOrNull(raw.openInterest),
    openInterestUsd: finiteOrNull(raw.openInterestUsd),
    oiChangePct: finiteOrNull(raw.oiChangePct ?? raw.openInterestChangePct ?? raw.oiChange24h),
  };
  const hasRealValue = Object.values(values).some(value => value !== null);
  const available = supportedMarket && raw.available !== false && hasRealValue;

  return {
    ...raw,
    available,
    source: available ? (raw.source || source || null) : null,
    unavailableReason: available
      ? null
      : raw.unavailableReason || raw.reason || (supportedMarket ? 'DERIVATIVES_DATA_UNAVAILABLE' : 'MARKET_DOES_NOT_SUPPORT_DERIVATIVES'),
    fundingRate: available ? values.fundingRate : null,
    openInterest: available ? values.openInterest : null,
    openInterestUsd: available ? values.openInterestUsd : null,
    oiChangePct: available ? values.oiChangePct : null,
    oiHistory: available && Array.isArray(raw.oiHistory) ? raw.oiHistory : [],
    orderFlow: raw.orderFlow?.available === true
      ? raw.orderFlow
      : { available: false, value: null, source: null, unavailableReason: raw.orderFlow?.unavailableReason || raw.orderFlow?.reason || 'ORDER_FLOW_UNAVAILABLE' },
  };
}
