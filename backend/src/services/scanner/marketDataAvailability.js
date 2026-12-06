export function buildUnavailableDerivatives(reason = 'DERIVATIVES_UNAVAILABLE') {
  return {
    available: false,
    reason: String(reason || 'DERIVATIVES_UNAVAILABLE'),
    fundingRate: null,
    openInterest: null,
    openInterestUsd: null,
    oiHistory: [],
    oiChangePct: null,
    openInterestChangePct: null,
    source: null,
    orderFlow: {
      available: false,
      delta: null,
      volume: null,
      deltaRatio: null,
      imbalance: null,
      source: null
    }
  };
}

export function markDerivativesAvailable(derivatives = {}) {
  const fundingRate = finiteOrNull(derivatives.fundingRate);
  const openInterest = finiteOrNull(derivatives.openInterest);
  const openInterestUsd = finiteOrNull(derivatives.openInterestUsd);
  const oiChangePct = finiteOrNull(
    derivatives.oiChangePct ?? derivatives.openInterestChangePct
  );
  const orderFlowAvailable = derivatives.orderFlow?.available === true;
  const hasRealValue = fundingRate !== null || openInterest !== null ||
    openInterestUsd !== null || orderFlowAvailable;

  if (derivatives.available === false || !hasRealValue) {
    return {
      ...buildUnavailableDerivatives(derivatives.reason || 'DERIVATIVES_SOURCE_RETURNED_NO_DATA'),
      orderFlow: orderFlowAvailable
        ? derivatives.orderFlow
        : buildUnavailableDerivatives().orderFlow
    };
  }

  return {
    ...derivatives,
    available: true,
    reason: null,
    fundingRate,
    openInterest,
    openInterestUsd,
    oiChangePct,
    openInterestChangePct: oiChangePct,
    source: derivatives.source || 'market_provider',
    orderFlow: orderFlowAvailable
      ? derivatives.orderFlow
      : buildUnavailableDerivatives().orderFlow
  };
}

function finiteOrNull(value) {
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim()) || typeof value === 'boolean' || typeof value === 'object') return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}
