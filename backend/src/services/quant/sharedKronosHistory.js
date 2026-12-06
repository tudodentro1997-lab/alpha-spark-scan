import { CANDLE_TIMEFRAME_MS, getCandleCloseTime, getCandleOpenTime } from '../analysis/candleIntegrity.js';
import { buildSnapshot, decodeSnapshot } from './snapshot.js';
import { validateKronosSnapshot } from './kronosScenarios.js';

export const KRONOS_CONTEXT_CANDLES = 512;
export const KRONOS_REQUEST_CANDLES = KRONOS_CONTEXT_CANDLES + 1;
const SUPPORTED_TIMEFRAMES = new Set(['5m', '15m', '1h', '4h']);

function freezeSnapshot(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeSnapshot(child);
    Object.freeze(value);
  }
  return value;
}

/** Collect a closed, identity-bound history for a non-operational comparison. */
export async function collectSharedKronosHistory({ exchangeService, symbol, exchange, market, timeframe, now, clock = Date.now }) {
  if (!exchangeService || typeof exchangeService.fetchOHLCV !== 'function' ||
      typeof symbol !== 'string' || !/^[A-Z0-9][A-Z0-9/_.:-]{1,39}$/.test(symbol) ||
      typeof exchange !== 'string' || !/^[a-z0-9_-]{2,30}$/.test(exchange) ||
      !['spot', 'futures'].includes(market) || !SUPPORTED_TIMEFRAMES.has(timeframe) ||
      typeof clock !== 'function' || (now !== undefined && !Number.isFinite(now))) throw new Error('UNSUPPORTED_OR_INVALID_HISTORY_REQUEST');

  const startedAt = now ?? clock();
  if (!Number.isFinite(startedAt)) throw new Error('INVALID_HISTORY_CLOCK');
  const raw = await exchangeService.fetchOHLCV(symbol, timeframe, KRONOS_REQUEST_CANDLES, exchange, market);
  const completedAt = now ?? clock();
  if (!Number.isFinite(completedAt) || completedAt < startedAt) throw new Error('INVALID_HISTORY_CLOCK');
  if (!Array.isArray(raw) || raw.length > KRONOS_REQUEST_CANDLES) throw new Error('INVALID_HISTORY_RESPONSE');
  const origin = raw.collection;
  if (!origin || origin.symbol !== symbol || origin.exchange !== exchange || origin.marketType !== market ||
      origin.timeframe !== timeframe || origin.requestedLimit !== KRONOS_REQUEST_CANDLES) {
    throw new Error('HISTORY_IDENTITY_UNVERIFIED');
  }
  if (origin.transport !== undefined && origin.transport !== 'isolated_public_ccxt') throw new Error('HISTORY_TRANSPORT_UNVERIFIED');
  const interval = CANDLE_TIMEFRAME_MS[timeframe];
  for (const candle of raw) {
    const open = getCandleOpenTime(candle);
    const close = getCandleCloseTime(candle, timeframe);
    const openAliases = [candle?.openTime, candle?.time, candle?.timestamp].filter(value => value != null);
    const closeAliases = [candle?.closeTime, candle?.closeTimestamp].filter(value => value != null);
    if (!Number.isFinite(open) || !Number.isFinite(close) || close !== open + interval ||
        openAliases.some(value => Number(value) !== open) || closeAliases.some(value => Number(value) !== close) ||
        (candle.isClosed === true && close > completedAt)) throw new Error('HISTORY_CANDLE_TIME_MISMATCH');
  }
  const closed = raw.filter(candle => candle?.isClosed === true && getCandleCloseTime(candle, timeframe) <= completedAt);
  if (closed.length < KRONOS_CONTEXT_CANDLES) throw new Error('INSUFFICIENT_CLOSED_CANDLES');
  const candles = closed.slice(-KRONOS_CONTEXT_CANDLES);
  const envelope = buildSnapshot({ source: `${exchange}:ohlcv`, exchange, market, symbol, timeframe, asOf: completedAt, candles });
  const verified = validateKronosSnapshot(envelope, { now: completedAt });
  if (verified.snapshot.candles.length !== KRONOS_CONTEXT_CANDLES ||
      verified.lastClosedAt !== getCandleCloseTime(candles.at(-1), timeframe)) {
    throw new Error('HISTORY_SNAPSHOT_MISMATCH');
  }
  return Object.freeze({ envelope: freezeSnapshot(envelope), snapshot: freezeSnapshot(decodeSnapshot(envelope)),
    lastClosedAt: verified.lastClosedAt, collectedAt: completedAt,
    validUntil: verified.lastClosedAt + interval, dataTransport: origin.transport || 'shared_exchange_service', operational: false });
}
