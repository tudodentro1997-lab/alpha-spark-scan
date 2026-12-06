import {
  TF_MS,
  candleCloseTime,
  maxClosedCandleCloseTime,
  validateReplayInput
} from './noLookaheadValidator.js';

import { ANALYSIS_FETCH_LIMITS } from '../services/analysis/marketDataContract.js';
export const PRODUCTION_ANALYSIS_LIMITS = ANALYSIS_FETCH_LIMITS;

function num(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function closedCandlesUntil(candles = [], timeframe, decisionTime, maxCandles = null) {
  let low = 0;
  let high = candles.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (candleCloseTime(candles[mid], timeframe) <= decisionTime) low = mid + 1;
    else high = mid;
  }
  const end = low;
  const limit = Number(maxCandles);
  const start = Number.isFinite(limit) && limit > 0
    ? Math.max(0, end - Math.floor(limit))
    : 0;
  return candles.slice(start, end);
}

export function withOpenStub(closed = [], timeframe, decisionTime) {
  if (!closed.length) return [];
  const last = closed[closed.length - 1];
  const stub = {
    openTime: decisionTime,
    time: decisionTime,
    timestamp: decisionTime,
    open: last.close,
    high: last.close,
    low: last.close,
    close: last.close,
    volume: 0,
    closeTime: decisionTime + (TF_MS[timeframe] || TF_MS['5m']) - 1,
    replayOpenStub: true
  };
  return [...closed, stub];
}

export function buildUnavailableDerivatives() {
  return {
    available: false,
    fundingRate: null,
    openInterest: null,
    openInterestUsd: null,
    oiHistory: [],
    oiChangePct: null,
    orderFlow: {
      available: false,
      delta: null,
      volume: null,
      deltaRatio: null,
      imbalance: null
    },
    source: 'historical_data_unavailable',
    replayProxy: false
  };
}

export function buildReplayInput(
  market,
  decisionTime,
  analysisLimits = PRODUCTION_ANALYSIS_LIMITS,
  marketContext = null
) {
  const timeframes = Object.keys(PRODUCTION_ANALYSIS_LIMITS);
  const closedByTimeframe = {};
  const rawByTimeframe = {};
  for (const timeframe of timeframes) {
    const rawLimit = Number(analysisLimits[timeframe]);
    const closedLimit = Number.isFinite(rawLimit) && rawLimit > 1 ? rawLimit - 1 : null;
    const closed = closedCandlesUntil(market.byTimeframe[timeframe], timeframe, decisionTime, closedLimit);
    closedByTimeframe[timeframe] = closed;
    rawByTimeframe[timeframe] = withOpenStub(closed, timeframe, decisionTime);
  }

  const closed5m = closedByTimeframe['5m'];
  const last = closed5m[closed5m.length - 1];
  const dayStart = decisionTime - 24 * 60 * 60 * 1000;
  const day = closedCandlesUntil(market.byTimeframe['5m'], '5m', decisionTime, 289)
    .filter(candle => candle.openTime >= dayStart);
  const complete = day.length === 288 && day.every((candle, index) => candle.openTime === dayStart + index * TF_MS['5m']);
  const hasQuoteVolume = complete && day.every(candle => candle.quoteVolume != null && Number.isFinite(Number(candle.quoteVolume)) && Number(candle.quoteVolume) >= 0);
  const hasBaseVolume = complete && day.every(candle => candle.volume != null && Number.isFinite(Number(candle.volume)) && Number(candle.volume) >= 0 && Number(candle.close) > 0);
  const volume24h = hasQuoteVolume ? day.reduce((sum, candle) => sum + Number(candle.quoteVolume), 0)
    : hasBaseVolume ? day.reduce((sum, candle) => sum + Number(candle.volume) * Number(candle.close), 0) : null;
  const ticker = {
    lastPrice: last?.close || 0,
    last: last?.close || 0,
    priceChangePercent: complete && Number(day[0]?.open) > 0 ? ((last.close - day[0].open) / day[0].open) * 100 : null,
    quoteVolume: volume24h,
    volumeProvenance: { available: volume24h !== null, source: hasQuoteVolume ? 'HISTORICAL_QUOTE_VOLUME' : hasBaseVolume ? 'BASE_VOLUME_TIMES_CLOSE_ESTIMATE' : 'UNAVAILABLE',
      unit: market.display?.split('/')[1] || null, timestamp: decisionTime, estimated: !hasQuoteVolume && hasBaseVolume },
    coverage24h: { available: complete, candleCount: day.length, volumeSource: hasQuoteVolume ? 'QUOTE_VOLUME' : hasBaseVolume ? 'BASE_VOLUME_TIMES_CLOSE_ESTIMATE' : 'UNAVAILABLE' }
  };

  return {
    input: {
      replayDecisionTime: decisionTime,
      ticker,
      klines1m: rawByTimeframe['1m'],
      klines5m: rawByTimeframe['5m'],
      klines15m: rawByTimeframe['15m'],
      klines1h: rawByTimeframe['1h'],
      klines4h: rawByTimeframe['4h'],
      klines1d: rawByTimeframe['1d'],
      klines1w: rawByTimeframe['1w'],
      derivatives: marketContext?.derivatives || buildUnavailableDerivatives()
    },
    closedByTimeframe,
    validation: validateReplayInput({ decisionTime, closedByTimeframe }),
    analysisCandlesMaxTimestamp: Math.max(
      ...Object.entries(closedByTimeframe).map(([timeframe, candles]) => maxClosedCandleCloseTime(candles, timeframe))
    ),
    marketContext
  };
}
