import { CANDLE_TIMEFRAME_MS, getCandleCloseTime, getCandleOpenTime } from '../analysis/candleIntegrity.js';
import { prepareAnalysisIndicators, localSeries } from './analysisIntegration.js';
import { getQuantConfig } from './client.js';
import { createHash } from 'node:crypto';
import { ChartSettings, buildSnapshot, decodeSnapshot } from './snapshot.js';
import { quantClient } from './client.js';
import { prepareTraditionalTechnicalData } from '../analysis/traditionalTechnicalData.js';
import { resolveChartSymbol } from './chartMarketIdentity.js';
import { buildInputDataQuality } from '../analysis/marketDataContract.js';

function confirmedCryptoCandles(candles, closed, timeframe, asOf, exchange, marketType, symbol) {
  return buildInputDataQuality({ closedByTimeframe: { [timeframe]: closed }, rawByTimeframe: { [timeframe]: candles },
    requiredTimeframes: [timeframe], decisionTime: asOf, exchange, marketType, symbol }).executionAllowed;
}

export function createChartSnapshotService({ fetchCandles, normalizeSymbol, clock = Date.now, prepare = prepareAnalysisIndicators, client = quantClient, getConfig = getQuantConfig }) {
  const cache = new Map(), pending = new Map();
  return async ({ symbol, market, timeframe, settings }) => {
    const custom = settings ? ChartSettings.parse(settings) : null;
    const traditional = ['forex', 'stock', 'commodity'].includes(market);
    if (!['spot', 'futures', 'forex', 'stock', 'commodity'].includes(market) || !CANDLE_TIMEFRAME_MS[timeframe] || !/^[A-Z0-9^=./:_-]{2,40}$/.test(symbol)) throw new Error('INVALID_CHART_REQUEST');
    let canonical;
    try { canonical = resolveChartSymbol(symbol, market, normalizeSymbol); } catch { throw new Error('INVALID_CHART_REQUEST'); }
    const config = getConfig();
    const describe = chart => ({ ...structuredClone(chart), requestedSymbol: symbol });
    const key = `${market}:${canonical}:${timeframe}:${config.provider}:${JSON.stringify(custom)}`;
    const now = clock();
    if (cache.has(key) && now - cache.get(key).at < 15000) return describe(cache.get(key).chart);
    if (pending.has(key)) return describe(await pending.get(key));
    if (pending.size >= 2) throw new Error('CHART_BUSY');
    const work = (async () => {
      let exchange = traditional ? 'yahoo' : 'binance';
      let candles = await fetchCandles(canonical, timeframe, 500, exchange, market);
      if (!candles?.length && !traditional) { exchange = 'bybit'; candles = await fetchCandles(canonical, timeframe, 500, exchange, market); }
      const asOf = clock();
      if (custom) {
        const closed = traditional ? prepareTraditionalTechnicalData(candles, timeframe, asOf).candles.map(c => ({ ...c, volume: c.volume ?? null, closeTime: c.sessionCloseTime ?? getCandleCloseTime(c, timeframe) }))
          : (candles || []).filter(c => c.isClosed !== false && getCandleCloseTime(c, timeframe) <= asOf);
        const envelope = buildSnapshot({ source: `${exchange}:ohlcv`, exchange, market, symbol: canonical, timeframe, asOf, candles: closed,
          parameters: { profile: 'chart-custom-v1', settings: custom } });
        const native = await client.calculate(envelope, config), snapshot = decodeSnapshot(envelope);
        const chart = { version: 1, snapshotId: envelope.snapshotId, symbol: canonical, exchange, market, timeframe,
          source: snapshot.source, asOf, lastClosedAt: native.lastClosedAt, provider: 'talib-custom', engineVersion: native.engineVersion,
          parameters: snapshot.parameters, candles: snapshot.candles, series: native.series,
          confirmed: traditional || confirmedCryptoCandles(candles, closed, timeframe, asOf, exchange, market, canonical), visualOnly: true, stabilityValidated: false };
        cache.set(key, { at: clock(), chart }); while (cache.size > 32) cache.delete(cache.keys().next().value);
        return chart;
      }
      if (traditional) {
        const prepared = prepareTraditionalTechnicalData(candles, timeframe, asOf);
        const rows = prepared.candles.map(c => ({ time: getCandleOpenTime(c), open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume }));
        if (!rows.length || rows.some(c => !Number.isFinite(c.time))) throw new Error('CLOSED_CHART_DATA_UNAVAILABLE');
        const last = prepared.candles.at(-1), lastClosedAt = last.sessionCloseTime ?? getCandleCloseTime(last, timeframe);
        if (!Number.isFinite(lastClosedAt) || lastClosedAt > asOf) throw new Error('CLOSED_CHART_DATA_UNAVAILABLE');
        const parameters = { profile: 'andros-classic-v1' };
        const snapshotId = createHash('sha256').update(JSON.stringify({ symbol: canonical, market, exchange, timeframe, candles: rows, parameters })).digest('hex');
        const chart = { version: 1, snapshotId, symbol: canonical, market, exchange, timeframe, source: 'yahoo:ohlcv', asOf, lastClosedAt, parameters,
          provider: 'andros-traditional', engineVersion: 'andros-classic-v1', confirmed: true, stabilityValidated: false,
          candles: rows, series: localSeries(rows), calendarPolicy: prepared.readiness.closurePolicy,
          units: { price: 'QUOTE_PER_UNIT', volume: 'PROVIDER_NATIVE_NOT_ASSUMED_USD', time: 'UTC_EPOCH_MS' } };
        cache.set(key, { at: clock(), chart }); while (cache.size > 32) cache.delete(cache.keys().next().value);
        return chart;
      }
      const closed = (candles || []).filter(c => c.isClosed !== false && getCandleCloseTime(c, timeframe) <= asOf);
      if (!closed.length) throw new Error('CLOSED_CHART_DATA_UNAVAILABLE');
      const prepared = await prepare({ symbol: canonical, exchange, market, closedByTimeframe: { [timeframe]: closed }, asOf, config });
      const candidate = prepared.entries[0]?.chart;
      if (!candidate) throw new Error('CHART_INDICATORS_UNAVAILABLE');
      const chart = { ...candidate, confirmed: candidate.confirmed === true &&
        confirmedCryptoCandles(candles, closed, timeframe, asOf, exchange, market, canonical) };
      cache.set(key, { at: clock(), chart }); while (cache.size > 32) cache.delete(cache.keys().next().value);
      return chart;
    })();
    pending.set(key, work);
    try { return describe(await work); } finally { pending.delete(key); }
  };
}

export function createChartSnapshotController({ load, adminCheck }) {
  return async (req, res) => {
    if (!req.user?.uid) return res.status(401).json({ success: false, error: 'UNAUTHORIZED' });
    const market = String(req.query.market || 'spot');
    if (market === 'futures' && !adminCheck(req.user)) return res.status(403).json({ success: false, error: 'FUTURES_ADMIN_REQUIRED' });
    try {
      const encoded = req.query.settings;
      if (encoded !== undefined && (typeof encoded !== 'string' || encoded.length > 2048)) throw new Error('INVALID_CHART_REQUEST');
      const settings = encoded === undefined ? undefined : ChartSettings.parse(JSON.parse(encoded));
      const chart = await load({ symbol: String(req.params.symbol || '').toUpperCase(), market, timeframe: String(req.query.timeframe || '1h'), settings });
      res.setHeader('Cache-Control', 'private, no-store');
      return res.json({ success: true, data: chart });
    } catch (error) {
      return res.status(error.message === 'INVALID_CHART_REQUEST' || ['SyntaxError', 'ZodError'].includes(error.name) ? 400 : 503).json({ success: false, error: 'CHART_SNAPSHOT_UNAVAILABLE' });
    }
  };
}
