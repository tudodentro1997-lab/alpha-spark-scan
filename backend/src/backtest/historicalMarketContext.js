const DEFAULT_FLOW_WINDOW_MS = 30 * 60 * 1000;
const DEFAULT_BOOK_MAX_AGE_MS = 60 * 1000;
const NEWS_WINDOW_MS = 15 * 60 * 1000;

function timestampOf(item = {}) {
  if (!item || typeof item !== 'object') return null;
  const raw = item.timestamp ?? item.timestampMs ?? item.time ?? item.openTime;
  const parsed = typeof raw === 'string' ? Date.parse(raw) : Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function finiteOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeSeries(series = []) {
  return (Array.isArray(series) ? series : [])
    .map(item => ({ ...item, timestampMs: timestampOf(item) }))
    .filter(item => Number.isFinite(item.timestampMs))
    .sort((a, b) => a.timestampMs - b.timestampMs);
}

function normalizeNewsSeries(series = []) {
  return (Array.isArray(series) ? series : [])
    .map(item => {
      const eventRaw = item.eventTime ?? item.date ?? item.time ?? item.timestamp;
      const knownRaw = item.knownAt ?? item.retrievedAt ?? item.publishedAt ?? eventRaw;
      const eventTimestampMs = typeof eventRaw === 'string' ? Date.parse(eventRaw) : Number(eventRaw);
      const knownAtTimestampMs = typeof knownRaw === 'string' ? Date.parse(knownRaw) : Number(knownRaw);
      return { ...item, eventTimestampMs, knownAtTimestampMs };
    })
    .filter(item => Number.isFinite(item.eventTimestampMs) && Number.isFinite(item.knownAtTimestampMs))
    .sort((a, b) => a.knownAtTimestampMs - b.knownAtTimestampMs);
}

function latestAtOrBefore(series, asOfTime) {
  let low = 0;
  let high = series.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (series[mid].timestampMs <= asOfTime) low = mid + 1;
    else high = mid;
  }
  return low > 0 ? series[low - 1] : null;
}

function sliceWindow(series, startTime, endTime) {
  return series.filter(item => item.timestampMs >= startTime && item.timestampMs <= endTime);
}

function buildOrderFlow(trades, source) {
  let buyAggressorVolume = 0;
  let sellAggressorVolume = 0;
  let firstPrice = null;
  let lastPrice = null;

  for (const trade of trades) {
    const amount = finiteOrNull(trade.amount ?? trade.qty ?? trade.quantity);
    const price = finiteOrNull(trade.price);
    if (amount === null || amount <= 0) continue;
    if (firstPrice === null && price !== null) firstPrice = price;
    if (price !== null) lastPrice = price;
    const side = String(trade.side || '').toLowerCase();
    const sellAggressor = trade.isBuyerMaker === true || trade.m === true || side === 'sell';
    if (sellAggressor) sellAggressorVolume += amount;
    else if (side === 'buy' || trade.isBuyerMaker === false || trade.m === false) buyAggressorVolume += amount;
  }

  const volume = buyAggressorVolume + sellAggressorVolume;
  if (volume <= 0) {
    return {
      available: false,
      delta: null,
      volume: null,
      deltaRatio: null,
      imbalance: null,
      source: null
    };
  }

  const delta = buyAggressorVolume - sellAggressorVolume;
  const deltaRatio = delta / volume;
  const priceChange = firstPrice !== null && lastPrice !== null ? lastPrice - firstPrice : null;
  let absorption = 'NONE';
  if (priceChange !== null && priceChange <= 0 && deltaRatio > 0.05) absorption = 'BULLISH';
  if (priceChange !== null && priceChange >= 0 && deltaRatio < -0.05) absorption = 'BEARISH';

  return {
    available: true,
    source,
    sampleSize: trades.length,
    buyAggressorVolume,
    sellAggressorVolume,
    delta,
    volume,
    deltaRatio,
    imbalance: deltaRatio,
    realCvd: {
      cvd: delta,
      buyVol: buyAggressorVolume,
      sellVol: sellAggressorVolume,
      delta,
      absorption,
      updatedAt: trades.at(-1)?.timestampMs ?? null
    }
  };
}

function buildNewsGuard(events, asOfTime) {
  const active = events.find(event => {
    const impact = String(event.impact || event.importance || '').toLowerCase();
    return (!impact || impact === 'high') && Math.abs(event.eventTimestampMs - asOfTime) <= NEWS_WINDOW_MS;
  });
  if (!active) return { blocked: false, reason: '', source: events.length ? 'historical_events' : null };
  return {
    blocked: true,
    reason: `Evento historico de alto impacto: ${active.title || active.name || 'sem titulo'}`,
    eventTitle: active.title || active.name || null,
    eventTime: active.eventTimestampMs,
    source: 'historical_events'
  };
}

function buildSessionSnapshot(asOfTime) {
  const hour = new Date(asOfTime).getUTCHours();
  if (hour < 5) return { key: 'ASIA', quality: 'low', scoreAdjustment: -1.0, timestampMs: asOfTime };
  if (hour >= 7 && hour < 12) return { key: 'LONDON', quality: 'high', scoreAdjustment: 1.5, timestampMs: asOfTime };
  if (hour >= 12 && hour < 16) return { key: 'OVERLAP', quality: 'highest', scoreAdjustment: 2.0, timestampMs: asOfTime };
  if (hour >= 16 && hour < 20) return { key: 'NEW_YORK', quality: 'high', scoreAdjustment: 1.0, timestampMs: asOfTime };
  return { key: 'DEAD_ZONE', quality: 'low', scoreAdjustment: -1.5, timestampMs: asOfTime };
}

export function createHistoricalMarketContextProvider(dataset = {}, options = {}) {
  const source = String(options.source || dataset.source || 'historical_dataset');
  const flowWindowMs = Number(options.flowWindowMs || DEFAULT_FLOW_WINDOW_MS);
  const bookMaxAgeMs = Number(options.bookMaxAgeMs || DEFAULT_BOOK_MAX_AGE_MS);
  const funding = normalizeSeries(dataset.funding);
  const openInterest = normalizeSeries(dataset.openInterest);
  const aggressorTrades = normalizeSeries(dataset.aggressorTrades).filter(trade => {
    const amount = finiteOrNull(trade.amount ?? trade.qty ?? trade.quantity), price = finiteOrNull(trade.price);
    const sideKnown = ['buy', 'sell'].includes(String(trade.side || '').toLowerCase()) ||
      typeof trade.isBuyerMaker === 'boolean' || typeof trade.m === 'boolean';
    const normalize = value => String(value).toUpperCase().replace(/[/:]/g, '').replace(/USDTUSDT$/, 'USDT');
    const expectedSymbol = dataset.symbol || options.symbol;
    return amount > 0 && price > 0 && sideKnown && (!trade.symbol || !expectedSymbol || normalize(trade.symbol) === normalize(expectedSymbol)) &&
      (!trade.exchange || trade.exchange === (dataset.exchange || options.exchange)) &&
      (!trade.marketType || trade.marketType === (dataset.marketType || options.marketType));
  });
  const orderBooks = normalizeSeries(dataset.orderBooks);
  const newsEvents = normalizeNewsSeries(dataset.newsEvents);
  const liquidations = normalizeSeries(dataset.liquidations);

  return {
    getSnapshot(asOfTime) {
      const decisionTime = Number(asOfTime);
      if (!Number.isFinite(decisionTime)) throw new Error('asOfTime historico invalido');

      const fundingPoint = latestAtOrBefore(funding, decisionTime);
      const oiPoint = latestAtOrBefore(openInterest, decisionTime);
      const flowTrades = sliceWindow(aggressorTrades, decisionTime - flowWindowMs, decisionTime)
        .filter(trade => timestampOf({ timestamp: trade.receivedAt ?? trade.timestampMs }) <= decisionTime);
      const orderFlow = buildOrderFlow(flowTrades, `${source}:aggtrades`);
      if (orderFlow.realCvd) {
        const provenance = { exchange: dataset.exchange || options.exchange, marketType: dataset.marketType || options.marketType,
          symbol: dataset.symbol || options.symbol, historical: true, windowMs: flowWindowMs };
        const identityKnown = Boolean(provenance.exchange && provenance.marketType && provenance.symbol);
        const warmed = aggressorTrades[0]?.timestampMs <= decisionTime - flowWindowMs;
        const lastEventAt = flowTrades.at(-1)?.timestampMs;
        const receivedAt = timestampOf({ timestamp: flowTrades.at(-1)?.receivedAt ?? lastEventAt });
        const validUntil = Math.min(lastEventAt, receivedAt) + 2 * 60_000;
        const ready = identityKnown && warmed && validUntil >= decisionTime;
        orderFlow.realCvd = { ...orderFlow.realCvd, available: ready,
          state: !identityKnown ? 'SOURCE_IDENTITY_UNKNOWN' : !warmed ? 'WARMUP' : ready ? 'READY' : 'STALE',
          lastEventAt, receivedAt, receiptAssumedEventTime: flowTrades.at(-1)?.receivedAt == null,
          windowStart: decisionTime - flowWindowMs, windowEnd: decisionTime,
          validUntil, volume: ready ? orderFlow.volume : null, provenance,
          delta: ready ? orderFlow.delta : null, cvd: ready ? orderFlow.delta : null,
          absorption: ready ? orderFlow.realCvd.absorption : 'NONE' };
      }
      const fundingRate = finiteOrNull(fundingPoint?.fundingRate ?? fundingPoint?.rate);
      const oi = finiteOrNull(oiPoint?.openInterest ?? oiPoint?.value);
      const oiUsd = finiteOrNull(oiPoint?.openInterestUsd ?? oiPoint?.quoteValue);
      const oiChangePct = finiteOrNull(oiPoint?.oiChangePct ?? oiPoint?.openInterestChangePct);
      const derivativesAvailable = fundingRate !== null || oi !== null || oiUsd !== null || orderFlow.available;
      const bookPoint = latestAtOrBefore(orderBooks, decisionTime);
      const orderBookDepth = bookPoint && decisionTime - bookPoint.timestampMs <= bookMaxAgeMs
        ? { bids: bookPoint.bids || [], asks: bookPoint.asks || [], timestamp: bookPoint.timestampMs }
        : null;
      const liquidationWindow = sliceWindow(liquidations, decisionTime - flowWindowMs, decisionTime);
      const knownNewsEvents = newsEvents.filter(event => event.knownAtTimestampMs <= decisionTime);
      const timestamps = [fundingPoint, oiPoint, flowTrades.at(-1), orderBookDepth ? bookPoint : null]
        .map(timestampOf)
        .filter(Number.isFinite);
      const latestNewsKnownAt = knownNewsEvents.at(-1)?.knownAtTimestampMs;
      if (Number.isFinite(latestNewsKnownAt)) timestamps.push(latestNewsKnownAt);
      const maxDataUsedTimestamp = timestamps.length ? Math.max(...timestamps) : null;

      return {
        asOfTime: decisionTime,
        derivatives: {
          available: derivativesAvailable,
          fundingRate,
          openInterest: oi,
          openInterestUsd: oiUsd,
          oiHistory: oiPoint?.history || [],
          oiChangePct,
          openInterestChangePct: oiChangePct,
          orderFlow,
          source: derivativesAvailable ? source : null,
          reason: derivativesAvailable ? null : 'HISTORICAL_DERIVATIVES_UNAVAILABLE'
        },
        cvdSnapshot: orderFlow.available ? orderFlow.realCvd : null,
        orderBookDepth,
        newsGuardResult: buildNewsGuard(knownNewsEvents, decisionTime),
        sessionSnapshot: buildSessionSnapshot(decisionTime),
        liquidations: {
          available: liquidationWindow.length > 0,
          source: liquidationWindow.length ? `${source}:liquidations` : null,
          events: liquidationWindow
        },
        integrity: {
          lookaheadPass: maxDataUsedTimestamp === null || maxDataUsedTimestamp <= decisionTime,
          maxDataUsedTimestamp,
          source,
          flowWindowMs,
          orderBookHistoricalAvailable: orderBookDepth !== null,
          newsHistoricalAvailable: knownNewsEvents.length > 0,
          liquidationHistoricalAvailable: liquidationWindow.length > 0
        }
      };
    }
  };
}

export function buildReplayParityGate(snapshot = {}, pipeline = {}) {
  const checks = {
    closedCandles: pipeline.closedCandles === true,
    autoscanPrefilters: pipeline.autoscanPrefilters === true,
    finalistsRanking: pipeline.finalistsRanking === true,
    publicationCooldown: pipeline.publicationCooldown === true,
    autoSignalContract: pipeline.autoSignalContract === true,
    watcherMulti: pipeline.watcherMulti === true,
    trigger5m: pipeline.trigger5m === true,
    riskGuard: pipeline.riskGuard === true,
    exchangeExecutionModel: pipeline.exchangeExecutionModel === true,
    noLookahead: snapshot.integrity?.lookaheadPass === true,
    historicalFlow: snapshot.derivatives?.orderFlow?.available === true,
    historicalFundingOi: snapshot.derivatives?.available === true,
    historicalNews: snapshot.integrity?.newsHistoricalAvailable === true,
    historicalOrderBook: snapshot.integrity?.orderBookHistoricalAvailable === true
  };
  const missing = Object.entries(checks).filter(([, pass]) => !pass).map(([name]) => name);
  return {
    status: missing.length === 0 ? 'FULL_LIVE_PARITY' : 'PARTIAL_PARITY',
    checks,
    missing,
    canClaimFullLiveParity: missing.length === 0
  };
}
