import {
  TF_MS,
  candleCloseTime,
  maxClosedCandleCloseTime,
  validateReplayInput
} from './noLookaheadValidator.js';

export const PRODUCTION_ANALYSIS_LIMITS = Object.freeze({
  '1m': 30,
  '5m': 50,
  '15m': 50,
  '1h': 150,
  '4h': 150,
  '1d': 200,
  '1w': 80
});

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
  const dayAgo = closed5m.find(candle => candle.openTime >= decisionTime - 24 * 60 * 60 * 1000) || closed5m[0];
  const volume24h = closed5m
    .filter(candle => candle.openTime >= decisionTime - 24 * 60 * 60 * 1000)
    .reduce((sum, candle) => sum + num(candle.volume) * num(candle.close), 0);
  const ticker = {
    lastPrice: last?.close || 0,
    last: last?.close || 0,
    priceChangePercent: dayAgo?.close ? ((last.close - dayAgo.close) / dayAgo.close) * 100 : 0,
    quoteVolume: volume24h
  };

  return {
    input: {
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
