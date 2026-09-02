export const TF_MS = {
  '1m': 60 * 1000,
  '5m': 5 * 60 * 1000,
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '4h': 4 * 60 * 60 * 1000,
  '1d': 24 * 60 * 60 * 1000,
  '1w': 7 * 24 * 60 * 60 * 1000
};

export function candleOpenTime(candle = {}) {
  return Number(candle.openTime ?? candle.time ?? candle.timestamp ?? candle[0] ?? 0);
}

export function candleCloseTime(candle = {}, timeframe = '5m') {
  return candleOpenTime(candle) + (TF_MS[timeframe] || TF_MS['5m']);
}

export function maxClosedCandleCloseTime(candles = [], timeframe = '5m') {
  if (!Array.isArray(candles) || candles.length === 0) return 0;
  return Math.max(...candles.map(candle => candleCloseTime(candle, timeframe)));
}

export function validateReplayInput({ decisionTime, closedByTimeframe = {} } = {}) {
  const failures = [];
  for (const [timeframe, candles] of Object.entries(closedByTimeframe)) {
    const maxClose = maxClosedCandleCloseTime(candles, timeframe);
    if (maxClose > decisionTime) {
      failures.push({
        type: 'FUTURE_CANDLE_IN_ANALYSIS',
        timeframe,
        maxClose,
        decisionTime
      });
    }
  }
  return {
    pass: failures.length === 0,
    failures
  };
}

export function validateTradeNoLookahead(trade = {}) {
  const failures = [];
  if (!(Number(trade.entryTimestamp) < Number(trade.exitTimestamp || Infinity))) {
    failures.push('ENTRY_NOT_BEFORE_EXIT');
  }
  if (Number(trade.analysisCandlesMaxTimestamp || 0) > Number(trade.entryTimestamp || 0)) {
    failures.push('ANALYSIS_USED_FUTURE_CANDLE');
  }
  if (Number(trade.stopLossDefinedAt || trade.entryTimestamp || 0) > Number(trade.entryTimestamp || 0)) {
    failures.push('SL_DEFINED_AFTER_ENTRY');
  }
  if (Number(trade.takeProfitDefinedAt || trade.entryTimestamp || 0) > Number(trade.entryTimestamp || 0)) {
    failures.push('TP_DEFINED_AFTER_ENTRY');
  }
  return {
    pass: failures.length === 0,
    failures
  };
}

export function lookaheadStatus(validation) {
  return validation?.pass === false ? 'FAIL' : 'PASS';
}
