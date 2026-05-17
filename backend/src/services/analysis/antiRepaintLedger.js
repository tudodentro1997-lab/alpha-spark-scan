export function getCandleTimestamp(candle) {
  return candle?.time ?? candle?.openTime ?? candle?.timestamp ?? null;
}

export function buildTimeframeLedger({
  timeframe,
  role,
  rawCandles = [],
  closedCandles = []
} = {}) {
  const raw = Array.isArray(rawCandles) ? rawCandles : [];
  const closed = Array.isArray(closedCandles) ? closedCandles : [];
  const lastInput = raw[raw.length - 1] || null;
  const lastUsed = closed[closed.length - 1] || null;
  const discardedCount = Math.max(0, raw.length - closed.length);
  const lastInputTime = getCandleTimestamp(lastInput);
  const lastUsedTime = getCandleTimestamp(lastUsed);

  return {
    timeframe,
    role,
    inputCandles: raw.length,
    closedCandles: closed.length,
    discardedCandles: discardedCount,
    discardedCurrentCandle: discardedCount > 0,
    lastInputTime,
    lastClosedTime: lastUsedTime,
    lastInputClose: Number.isFinite(Number(lastInput?.close)) ? Number(lastInput.close) : null,
    lastClosedClose: Number.isFinite(Number(lastUsed?.close)) ? Number(lastUsed.close) : null,
    closedBeforeOrAtInput: !lastInputTime || !lastUsedTime || lastUsedTime <= lastInputTime,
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
      closedCandles: payload?.closed
    });
    return acc;
  }, {});

  const warnings = [];
  for (const row of Object.values(rows)) {
    if (!row.usable) warnings.push(`NO_CLOSED_CANDLES_${row.timeframe}`);
    if (!row.closedBeforeOrAtInput) warnings.push(`TIME_ALIGNMENT_SUSPECT_${row.timeframe}`);
  }
  if (Number(displayPrice) && Number(analysisPrice) && Number(displayPrice) !== Number(analysisPrice)) {
    warnings.push('LIVE_TICKER_DISPLAY_ONLY_NOT_SIGNAL_PRICE');
  }

  return {
    version: 'anti-repaint-ledger-v1',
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
      lookaheadProtected: Object.values(rows).every(row => row.closedBeforeOrAtInput),
      repaintRisk: warnings.some(warning => warning.startsWith('TIME_ALIGNMENT')) ? 'elevated' : 'low'
    }
  };
}
