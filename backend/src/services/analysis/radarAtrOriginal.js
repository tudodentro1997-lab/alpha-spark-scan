import { createHash } from 'node:crypto';
import { hasLiveInputProvenance } from './marketDataContract.js';

const sha256 = value => createHash('sha256').update(value).digest('hex');
const officialEvidence = new WeakSet();
export const isOfficialAtrEvidence = value => Boolean(value && typeof value === 'object' && officialEvidence.has(value));

export function captureOfficialAtr({ quality, atr, timeframe, candles, calculation, observedAt = Date.now() } = {}) {
  const row = quality?.timeframes?.[timeframe];
  if (!hasLiveInputProvenance(quality, observedAt) || row?.identityStatus !== 'VERIFIED' || row.integritySafe !== true ||
      row.absoluteFresh !== true || !Number.isFinite(atr) || atr <= 0 || !Array.isArray(candles) || candles.length < 15 ||
      typeof calculation !== 'function' || !Number.isSafeInteger(row.lastClosedAt) || !Number.isSafeInteger(row.receivedAt) ||
      !Number.isSafeInteger(quality.decisionAt) || row.receivedAt > quality.decisionAt || quality.decisionAt > observedAt) return null;
  const seriesHash = sha256(JSON.stringify(candles));
  const calculationVersion = `sha256:${sha256(Function.prototype.toString.call(calculation))}`;
  const identity = { symbol: quality.symbol, exchange: quality.exchange, market: quality.marketType, timeframe };
  if (!Object.values(identity).every(value => typeof value === 'string' && value.length > 0)) return null;
  const analysisId = sha256(JSON.stringify([identity, row.lastClosedAt, row.receivedAt, quality.decisionAt, seriesHash, atr, calculationVersion]));
  const evidence = Object.freeze({ value: atr, period: 14, ...identity, lastClosedAt: row.lastClosedAt,
    receivedAt: row.receivedAt, analysisAt: quality.decisionAt, seriesHash, calculationVersion, analysisId });
  officialEvidence.add(evidence);
  return evidence;
}
