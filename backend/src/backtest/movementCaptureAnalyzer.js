function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function iso(ms) {
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function normalizeSide(value = '') {
  const upper = String(value || '').toUpperCase();
  if (upper === 'LONG' || upper === 'SHORT') return upper;
  return 'NO_TRADE';
}

function candleTime(candle = {}) {
  return num(candle.openTime ?? candle.time ?? candle.timestamp, 0);
}

function findCandleIndexAtOrAfter(candles = [], timestamp) {
  let low = 0;
  let high = candles.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (candleTime(candles[mid]) < timestamp) low = mid + 1;
    else high = mid;
  }
  return low < candles.length ? low : -1;
}

function favorableMovePct(side, fromPrice, bestPrice) {
  const from = num(fromPrice, 0);
  const best = num(bestPrice, 0);
  if (!(from > 0) || !(best > 0)) return 0;
  if (side === 'LONG') return ((best - from) / from) * 100;
  if (side === 'SHORT') return ((from - best) / from) * 100;
  return 0;
}

function bestFavorablePrice(side, future = []) {
  if (!future.length) return null;
  if (side === 'LONG') return Math.max(...future.map(candle => num(candle.high, 0)));
  if (side === 'SHORT') return Math.min(...future.map(candle => num(candle.low, Infinity)));
  return null;
}

function adversePrice(side, future = []) {
  if (!future.length) return null;
  if (side === 'LONG') return Math.min(...future.map(candle => num(candle.low, Infinity)));
  if (side === 'SHORT') return Math.max(...future.map(candle => num(candle.high, 0)));
  return null;
}

function findTradeForEpisode(trades = [], episode, claimedTrades = new Set()) {
  const end = episode.firstTimestampMs + episode.horizonMs;
  return trades
    .filter(trade =>
      !claimedTrades.has(trade) &&
      trade.symbol === episode.symbol &&
      trade.side === episode.side &&
      num(trade.entryTimestamp, 0) >= episode.firstTimestampMs &&
      num(trade.entryTimestamp, 0) <= end
    )
    .sort((a, b) => num(a.entryTimestamp) - num(b.entryTimestamp))[0] || null;
}

function buildEpisodeFromDecision({ decision, market, horizonCandles, minMovePct, episodeGapMs }) {
  const side = normalizeSide(decision.decision || decision.sideCandidate);
  if (side !== 'LONG' && side !== 'SHORT') return null;
  const candles = market?.byTimeframe?.['5m'] || market?.['5m'] || [];
  const startIndex = findCandleIndexAtOrAfter(candles, num(decision.timestampMs, 0));
  if (startIndex < 0) return null;
  const startCandle = candles[startIndex];
  const detectionPrice = num(startCandle.close, num(decision.entry, 0));
  const future = candles.slice(startIndex + 1, startIndex + 1 + horizonCandles);
  if (!(detectionPrice > 0) || !future.length) return null;
  const bestPrice = bestFavorablePrice(side, future);
  const worstPrice = adversePrice(side, future);
  const maxMovePct = favorableMovePct(side, detectionPrice, bestPrice);
  if (maxMovePct < minMovePct) return null;
  return {
    opportunityId: decision.opportunityId || null,
    symbol: decision.symbol,
    side,
    firstTimestampMs: num(decision.timestampMs, 0),
    firstTimestamp: decision.timestamp || iso(num(decision.timestampMs, 0)),
    firstDetectedPrice: detectionPrice,
    firstScore: num(decision.score, 0),
    firstSetup: decision.setup || 'UNKNOWN',
    firstDecision: decision.decision || 'NO_TRADE',
    firstReason: decision.reason || '',
    firstMovementPhase: decision.movementLifecycle?.phase || null,
    firstMovementScores: decision.movementLifecycle?.scores || null,
    horizonCandles,
    horizonMs: horizonCandles * 5 * 60 * 1000,
    episodeGapMs,
    bestFavorablePrice: bestPrice,
    worstAdversePrice: worstPrice,
    maxMovePct,
    adverseMovePct: favorableMovePct(side === 'LONG' ? 'SHORT' : 'LONG', detectionPrice, worstPrice)
  };
}

export function analyzeMovementCapture({
  decisions = [],
  trades = [],
  markets = {},
  horizonCandles = 288,
  minMovePct = 0.8,
  episodeGapMs = 60 * 60 * 1000
} = {}) {
  const sorted = [...decisions]
    .filter(decision => normalizeSide(decision.decision || decision.sideCandidate) !== 'NO_TRADE')
    .sort((a, b) => num(a.timestampMs, 0) - num(b.timestampMs, 0));

  const episodes = [];
  const latestByRoute = new Map();
  const claimedTrades = new Set();

  for (const decision of sorted) {
    const side = normalizeSide(decision.decision || decision.sideCandidate);
    const key = decision.opportunityId || `${decision.symbol}|${side}`;
    const timestamp = num(decision.timestampMs, 0);
    const latest = latestByRoute.get(key);
    if (Number.isFinite(latest) && timestamp - latest <= episodeGapMs) {
      latestByRoute.set(key, timestamp);
      continue;
    }
    const episode = buildEpisodeFromDecision({
      decision,
      market: markets[decision.symbol],
      horizonCandles,
      minMovePct,
      episodeGapMs
    });
    if (!episode) continue;
    latestByRoute.set(key, timestamp);

    const trade = findTradeForEpisode(trades, episode, claimedTrades);
    const fullMove = Math.abs(num(episode.bestFavorablePrice, 0) - num(episode.firstDetectedPrice, 0));
    if (trade && fullMove > 0) {
      claimedTrades.add(trade);
      const entryFill = num(trade.entryFill, num(trade.entry, 0));
      const delayMs = num(trade.entryTimestamp, 0) - episode.firstTimestampMs;
      const missedBeforeEntry = episode.side === 'LONG'
        ? Math.max(0, entryFill - episode.firstDetectedPrice)
        : Math.max(0, episode.firstDetectedPrice - entryFill);
      const capturedAfterEntry = episode.side === 'LONG'
        ? Math.max(0, episode.bestFavorablePrice - entryFill)
        : Math.max(0, entryFill - episode.bestFavorablePrice);
      episode.executed = true;
      episode.entryTimestampMs = num(trade.entryTimestamp, 0);
      episode.entryTimestamp = iso(episode.entryTimestampMs);
      episode.entryPrice = entryFill;
      episode.entryDelayMinutes = delayMs / 60000;
      episode.moveLostBeforeEntryPct = clamp((missedBeforeEntry / fullMove) * 100, 0, 100);
      episode.capturedMovePct = clamp((capturedAfterEntry / fullMove) * 100, 0, 100);
      episode.tradeResultR = num(trade.resultR, 0);
      episode.tradeNetPnl = num(trade.netPnl, 0);
      episode.tradeCloseReason = trade.closeReason || null;
    } else {
      episode.executed = false;
      episode.entryTimestampMs = null;
      episode.entryTimestamp = null;
      episode.entryPrice = null;
      episode.entryDelayMinutes = null;
      episode.moveLostBeforeEntryPct = 100;
      episode.capturedMovePct = 0;
      episode.tradeResultR = null;
      episode.tradeNetPnl = null;
      episode.tradeCloseReason = null;
    }
    episodes.push(episode);
  }

  return {
    version: 'movement-capture-v1',
    horizonCandles,
    minMovePct,
    summary: summarizeMovementCapture(episodes),
    bySymbol: summarizeBy(episodes, episode => episode.symbol),
    bySide: summarizeBy(episodes, episode => episode.side),
    bySetup: summarizeBy(episodes, episode => episode.firstSetup || 'UNKNOWN'),
    topMissed: episodes
      .filter(episode => !episode.executed)
      .sort((a, b) => b.maxMovePct - a.maxMovePct)
      .slice(0, 20),
    latestEntries: episodes
      .filter(episode => episode.executed)
      .sort((a, b) => b.moveLostBeforeEntryPct - a.moveLostBeforeEntryPct)
      .slice(0, 20),
    episodes
  };
}

function summarizeMovementCapture(episodes = []) {
  const executed = episodes.filter(episode => episode.executed);
  const missed = episodes.filter(episode => !episode.executed);
  const largeMissed = missed.filter(episode => episode.maxMovePct >= 2);
  const avg = (items, selector) => items.length
    ? items.reduce((sum, item) => sum + num(selector(item), 0), 0) / items.length
    : 0;
  return {
    opportunities: episodes.length,
    executed: executed.length,
    uniqueExecutedTrades: executed.length,
    missed: missed.length,
    largeMissed: largeMissed.length,
    executionRatePct: episodes.length ? (executed.length / episodes.length) * 100 : 0,
    avgMaxMovePct: avg(episodes, item => item.maxMovePct),
    avgCapturedMovePct: avg(executed, item => item.capturedMovePct),
    avgMoveLostBeforeEntryPct: avg(executed, item => item.moveLostBeforeEntryPct),
    avgEntryDelayMinutes: avg(executed, item => item.entryDelayMinutes),
    avgTradeR: avg(executed, item => item.tradeResultR),
    missedPotentialPct: avg(missed, item => item.maxMovePct)
  };
}

function summarizeBy(episodes = [], keyFn) {
  const groups = new Map();
  for (const episode of episodes) {
    const key = keyFn(episode) || 'UNKNOWN';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(episode);
  }
  return [...groups.entries()]
    .map(([key, rows]) => ({ key, ...summarizeMovementCapture(rows) }))
    .sort((a, b) => b.opportunities - a.opportunities);
}

export function compareMovementCapture(modeResults = []) {
  const rows = modeResults
    .filter(mode => mode.movementCapture?.summary)
    .map(mode => ({
      key: mode.key,
      label: mode.label,
      ...mode.movementCapture.summary
    }));
  const currentRows = rows.filter(row => /current|atual|hunter|conservative/i.test(row.key));
  const legacyRows = rows.filter(row => /legacy|sem/i.test(row.key));
  return {
    version: 'movement-capture-comparison-v1',
    rows,
    bestExecutionRate: [...rows].sort((a, b) => b.executionRatePct - a.executionRatePct)[0] || null,
    fewestLargeMissed: [...rows].sort((a, b) => a.largeMissed - b.largeMissed)[0] || null,
    legacyRows,
    currentRows
  };
}
