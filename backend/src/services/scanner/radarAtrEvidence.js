// Declared snapshot evidence only: it is not an independent provenance attestation.
const intervals = Object.freeze({ '1m': 60000, '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000 });
const unavailable = reason => ({ status: 'UNAVAILABLE', reason, operational: false });

export function extractAtrEvidence({ chart, identity, quality, emissionAt, maxAgeMs } = {}) {
  if (!identity || !['spot', 'futures'].includes(identity.market) ||
      !identity.symbol || !identity.exchange || !intervals[identity.timeframe] ||
      !Number.isSafeInteger(emissionAt) || emissionAt <= 0 ||
      !Number.isSafeInteger(maxAgeMs) || maxAgeMs < 0) return unavailable('CONTEXT_INCOMPLETE');
  if (!chart || chart.confirmed !== true || !chart.snapshotId || !chart.source || !chart.provider || !chart.engineVersion) return unavailable('SNAPSHOT_UNCONFIRMED');
  if (chart.parameters?.profile !== 'andros-classic-v1') return unavailable('ATR_PERIOD_UNVERIFIED');
  if (chart.symbol !== identity.symbol || chart.exchange !== identity.exchange || chart.market !== identity.market ||
      chart.timeframe !== identity.timeframe) return unavailable('IDENTITY_MISMATCH');
  if (!quality || quality.identityStatus !== 'VERIFIED' || quality.integritySafe !== true || quality.absoluteFresh !== true ||
      !Number.isSafeInteger(quality.receivedAt) || quality.receivedAt > emissionAt) return unavailable('QUALITY_UNVERIFIED');
  if (!Number.isSafeInteger(chart.lastClosedAt) || !Number.isSafeInteger(chart.asOf) ||
      chart.lastClosedAt <= 0 || chart.lastClosedAt > chart.asOf || chart.asOf > emissionAt ||
      quality.lastClosedAt !== chart.lastClosedAt || quality.receivedAt < chart.lastClosedAt ||
      emissionAt - chart.lastClosedAt > maxAgeMs) return unavailable('TIME_UNVERIFIED');
  const candles = chart.candles, values = chart.series?.atr;
  if (!Array.isArray(candles) || !Array.isArray(values) || candles.length < 15 || values.length !== candles.length ||
      !Number.isSafeInteger(candles.at(-1)?.time) || candles.at(-1).time + intervals[identity.timeframe] !== chart.lastClosedAt) return unavailable('ATR_SERIES_INCOMPLETE');
  const atr = values.at(-1);
  if (typeof atr !== 'number' || !Number.isFinite(atr) || atr <= 0) return unavailable('ATR_INVALID');
  return { status: 'CANDIDATE_DECLARED_PROVENANCE', atr, period: 14, timeframe: identity.timeframe,
    lastClosedAt: chart.lastClosedAt, snapshotId: chart.snapshotId, source: chart.source,
    provider: chart.provider, indicatorEngineVersion: chart.engineVersion,
    independentProvenanceVerified: false, operational: false };
}
