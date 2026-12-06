import {
  getCandleCloseTime,
  getCandleOpenTime,
  inspectCandleSeries
} from './candleIntegrity.js';

export function getCandleTimestamp(candle) {
  return getCandleOpenTime(candle);
}

export function buildTimeframeLedger({
  timeframe,
  role,
  rawCandles = [],
  closedCandles = [],
  asOfTime = null
} = {}) {
  const raw = Array.isArray(rawCandles) ? rawCandles : [];
  const closed = Array.isArray(closedCandles) ? closedCandles : [];
  const lastInput = raw[raw.length - 1] || null;
  const lastUsed = closed[closed.length - 1] || null;
  const discardedCount = Math.max(0, raw.length - closed.length);
  const lastInputTime = getCandleTimestamp(lastInput);
  const lastUsedTime = getCandleTimestamp(lastUsed);
  const lastInputCloseTime = getCandleCloseTime(lastInput, timeframe);
  const lastUsedCloseTime = getCandleCloseTime(lastUsed, timeframe);
  const integrity = inspectCandleSeries(closed, timeframe, asOfTime);
  const decisionTime = Number(asOfTime);
  const hasDecisionTime = Number.isFinite(decisionTime);
  const closedBeforeOrAtAsOf = hasDecisionTime &&
    integrity.futureClosedCandles === 0 &&
    integrity.missingTimestamp === 0;

  return {
    timeframe,
    role,
    inputCandles: raw.length,
    closedCandles: closed.length,
    discardedCandles: discardedCount,
    discardedCurrentCandle: discardedCount > 0,
    lastInputTime,
    lastClosedTime: lastUsedTime,
    lastInputCloseTime,
    lastClosedCloseTime: lastUsedCloseTime,
    lastInputClose: Number.isFinite(Number(lastInput?.close)) ? Number(lastInput.close) : null,
    lastClosedClose: Number.isFinite(Number(lastUsed?.close)) ? Number(lastUsed.close) : null,
    closedBeforeOrAtInput: !lastInputCloseTime || !lastUsedCloseTime || lastUsedCloseTime <= lastInputCloseTime,
    closedBeforeOrAtAsOf,
    integrity,
    usable: closed.length > 0
  };
}

export function buildAntiRepaintLedger({
  timeframes = {},
  executionTF = '1h',
  asOfTime = null,
  backtestMode = false,
  analysisPrice = 0,
  displayPrice = 0
} = {}) {
  const rows = Object.entries(timeframes).reduce((acc, [timeframe, payload]) => {
    acc[timeframe] = buildTimeframeLedger({
      timeframe,
      role: timeframe === executionTF ? 'execution' : 'confirmation',
      rawCandles: payload?.raw,
      closedCandles: payload?.closed,
      asOfTime
    });
    return acc;
  }, {});

  const warnings = [];
  for (const row of Object.values(rows)) {
    if (!row.usable) warnings.push(`NO_CLOSED_CANDLES_${row.timeframe}`);
    if (!row.closedBeforeOrAtInput) warnings.push(`TIME_ALIGNMENT_SUSPECT_${row.timeframe}`);
    if (!row.closedBeforeOrAtAsOf && row.usable) warnings.push(`CANDLE_CLOSE_AFTER_AS_OF_${row.timeframe}`);
    if (row.integrity.duplicateTimestamps > 0) warnings.push(`DUPLICATE_CANDLES_${row.timeframe}`);
    if (row.integrity.outOfOrder > 0) warnings.push(`OUT_OF_ORDER_CANDLES_${row.timeframe}`);
    if (row.integrity.invalidOhlc > 0) warnings.push(`INVALID_OHLC_${row.timeframe}`);
    if (row.integrity.invalidVolume > 0) warnings.push(`INVALID_VOLUME_${row.timeframe}`);
    if (row.integrity.stale) warnings.push(`STALE_CANDLES_${row.timeframe}`);
  }
  if (!Number.isFinite(Number(asOfTime))) warnings.push('AS_OF_TIME_MISSING');
  if (Number(displayPrice) && Number(analysisPrice) && Number(displayPrice) !== Number(analysisPrice)) {
    warnings.push('LIVE_TICKER_DISPLAY_ONLY_NOT_SIGNAL_PRICE');
  }

  const usableRows = Object.values(rows).filter(row => row.usable);
  const lookaheadProtected = Number.isFinite(Number(asOfTime)) &&
    usableRows.length > 0 &&
    usableRows.every(row => row.closedBeforeOrAtAsOf && row.integrity.executionSafe);

  return {
    version: 'anti-repaint-ledger-v2',
    generatedAt: Date.now(),
    backtestMode,
    executionTF,
    asOfTime,
    analysisPrice,
    displayPrice,
    policy: {
      usesClosedCandlesOnly: true,
      currentCandleDiscardedPerTimeframe: true,
      liveTickerAllowedForDisplayOnly: true,
      liveCvdDisabledInBacktest: true
    },
    timeframes: rows,
    warnings: [...new Set(warnings)],
    verdict: {
      lookaheadProtected,
      repaintRisk: lookaheadProtected ? 'low' : 'elevated'
    }
  };
}
