function num(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const DERIVATIVES_MODES = Object.freeze({
  DISABLED: 'disabled',
  SYNTHETIC_ABLATION: 'synthetic-ablation',
  HISTORICAL_REAL: 'historical-real'
});

export function normalizeDerivativesMode(value) {
  const mode = String(value || DERIVATIVES_MODES.DISABLED).toLowerCase();
  if (!Object.values(DERIVATIVES_MODES).includes(mode)) {
    throw new Error(`REPLAY_DERIVATIVES_MODE_INVALID:${value}`);
  }
  return mode;
}

function disabledDerivatives() {
  return {
    available: false,
    source: 'DISABLED_FOR_REPLAY',
    synthetic: false,
    fundingRate: null,
    openInterest: null,
    openInterestUsd: null,
    oiHistory: [],
    oiChangePct: null,
    orderFlow: {
      available: false,
      source: 'DISABLED_FOR_REPLAY',
      synthetic: false,
      delta: null,
      volume: null,
      deltaRatio: null,
      imbalance: null
    }
  };
}

function syntheticAblation(closed5m = []) {
  const recent = closed5m.slice(-48);
  const recent12 = closed5m.slice(-12);
  const volume = recent12.reduce((sum, candle) => sum + num(candle.volume), 0);
  const avgVolume = recent.length
    ? recent.reduce((sum, candle) => sum + num(candle.volume), 0) / recent.length
    : 0;
  const delta = recent12.reduce((sum, candle) => {
    const range = Math.max(num(candle.high) - num(candle.low), 1e-12);
    const body = Math.abs(num(candle.close) - num(candle.open));
    return sum + num(candle.volume) * (body / range) * (num(candle.close) >= num(candle.open) ? 1 : -1);
  }, 0);
  const oiBase = 1_000_000 + volume * 10;

  return {
    available: true,
    source: 'SYNTHETIC_ABLATION',
    synthetic: true,
    fundingRate: 0,
    openInterest: oiBase,
    openInterestUsd: oiBase,
    oiHistory: [oiBase * 0.97, oiBase * 0.99, oiBase],
    oiChangePct: avgVolume > 0 ? ((volume / Math.max(avgVolume * 12, 1)) - 1) * 10 : 0,
    orderFlow: {
      available: true,
      source: 'SYNTHETIC_ABLATION',
      synthetic: true,
      delta,
      volume,
      deltaRatio: volume > 0 ? delta / volume : 0,
      imbalance: volume > avgVolume * 18 ? 0.65 : 0.2
    }
  };
}

export function buildReplayDerivatives({
  mode = DERIVATIVES_MODES.DISABLED,
  closed5m = [],
  historicalData = null,
  ablationStudy = false
} = {}) {
  const normalizedMode = normalizeDerivativesMode(mode);
  if (normalizedMode === DERIVATIVES_MODES.DISABLED) return disabledDerivatives();
  if (normalizedMode === DERIVATIVES_MODES.SYNTHETIC_ABLATION) {
    if (ablationStudy !== true) throw new Error('SYNTHETIC_DERIVATIVES_REQUIRE_EXPLICIT_ABLATION');
    return syntheticAblation(closed5m);
  }
  if (!historicalData || historicalData.available !== true || historicalData.synthetic === true) {
    throw new Error('HISTORICAL_REAL_DERIVATIVES_UNAVAILABLE');
  }
  return {
    ...historicalData,
    available: true,
    source: historicalData.source || 'HISTORICAL_REAL',
    synthetic: false
  };
}

