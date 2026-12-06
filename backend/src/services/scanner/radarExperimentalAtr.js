import { createHash } from 'node:crypto';
import { verifiedCollectorProvenance } from '../analysis/candleProvenance.js';
import { selectClosedCandles, inspectCandleSeries } from '../analysis/candleIntegrity.js';
import { calcATR } from '../analysis/indicators.js';

const evidenceSet = new WeakSet();
const sha = value => createHash('sha256').update(value).digest('hex');
export const isExperimentalAtr = value => Boolean(value && evidenceSet.has(value));

export function captureExperimentalAtr({ candles, symbol, exchange, market, timeframe = '15m', asOf = Date.now() } = {}) {
  try {
  const origin = verifiedCollectorProvenance(candles);
  if (!origin || timeframe !== '15m' || origin.symbol !== symbol || origin.exchange !== exchange || origin.marketType !== market ||
      origin.timeframe !== timeframe || !Number.isSafeInteger(origin.receivedAt) || origin.receivedAt > asOf ||
      !Number.isSafeInteger(origin.requestedAt) || origin.requestedAt > origin.receivedAt) return null;
  const closed = selectClosedCandles(candles), quality = inspectCandleSeries(closed, timeframe, asOf);
  if (closed.length < 15 || !quality.executionSafe || !Number.isSafeInteger(quality.lastCloseTime) ||
      quality.lastCloseTime > origin.receivedAt || asOf - quality.lastCloseTime > 960000) return null;
  const value = calcATR(closed, 14);
  if (!Number.isFinite(value) || value <= 0) return null;
  const result = Object.freeze({ value, period: 14, symbol, exchange, market, timeframe, lastClosedAt: quality.lastCloseTime,
    receivedAt: origin.receivedAt, asOf, seriesHash: sha(JSON.stringify(closed)), algorithm: `sha256:${sha(String(calcATR))}` });
  evidenceSet.add(result); return result;
  } catch { return null; }
}
