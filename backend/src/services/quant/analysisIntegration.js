import * as local from '../analysis/indicators.js';
import { withNativeIndicators } from '../analysis/indicatorContext.js';
import { buildSnapshot, decodeSnapshot } from './snapshot.js';
import { quantClient, getQuantConfig } from './client.js';

export const PERIODS = [9, 12, 14, 21, 24, 26, 50, 100, 200];
const legacySeriesCache = new Map();
export function localSeries(candles) {
  const closes = candles.map(c => c.close), n = candles.length;
  const missing = () => Array(n).fill(null);
  const hasVolume = candles.every(c => typeof c.volume === 'number' && Number.isFinite(c.volume) && c.volume >= 0);
  const series = {};
  for (const p of PERIODS) { series[`ema${p}`] = local.calcEMA(closes, p) || missing(); series[`sma${p}`] = local.calcSMA(closes, p) || missing(); }
  const macd = local.calcMACD(closes, true), bb = local.calcBollingerBands(closes, 20, true);
  const stoch = local.calcStochasticRSI(closes, 14, 3, 3, true);
  Object.assign(series, { rsi: local.calcRSI(closes, 14, true) || missing(),
    volumeSma20: hasVolume ? local.calcSMA(candles.map(c => c.volume), 20) || missing() : missing(),
    atr: local.calcATR(candles, 14, true) || missing(), adx: local.calcADX(candles, 14, { returnSeries: true })?.series || missing(),
    macd: macd?.macd || missing(), macdSignal: macd?.signal || missing(), macdHistogram: macd?.histogram || missing(),
    bbUpper: bb?.upper || missing(), bbMiddle: bb?.middle || missing(), bbLower: bb?.lower || missing(),
    obv: hasVolume ? local.calcOBV(candles)?.values || missing() : missing(), stochRsiK: stoch?.k || missing(), stochRsiD: stoch?.d || missing() });
  // Chart VWAP follows the same daily UTC session, with no previous-day extension.
  let day, pv = 0, volume = 0, missingSessionVolume = false;
  series.vwap = candles.map(c => { const session = Math.floor(c.time / 86400000);
    if (day !== session) { day = session; pv = volume = 0; missingSessionVolume = false; }
    if (typeof c.volume !== 'number' || !Number.isFinite(c.volume) || c.volume < 0) missingSessionVolume = true;
    if (missingSessionVolume) return null;
    pv += (c.high + c.low + c.close) / 3 * c.volume; volume += c.volume;
    return volume > 0 ? pv / volume : null; });
  return series;
}

export function compareSeries(andros, native) {
  return Object.keys(andros).filter(k => native[k]).map(indicator => {
    const a = andros[indicator], b = native[indicator];
    const pairs = a.flatMap((v, i) => v != null && b[i] != null ? [[v, b[i]]] : []);
    const tolerance = indicator === 'obv' ? 1e-6 : 1e-8;
    const differences = pairs.map(([x, y]) => Math.abs(x - y));
    const maxAbsoluteDifference = differences.length ? Math.max(...differences) : null;
    const alignmentDifferent = a.findIndex(v => v != null) !== b.findIndex(v => v != null);
    return { indicator, samples: pairs.length, firstValidAndros: a.findIndex(v => v != null), firstValidTalib: b.findIndex(v => v != null),
      lastAndros: a.at(-1), lastTalib: b.at(-1), maxAbsoluteDifference, tolerance,
      status: !pairs.length ? 'INSUFFICIENT_DATA' : alignmentDifferent ? 'REVIEW_ALIGNMENT' : maxAbsoluteDifference <= tolerance ? 'MATCH' : 'REVIEW_CONVENTION',
      convention: indicator === 'obv' ? 'Andros zero seed; TA-Lib first volume seed' : indicator.startsWith('macd') ? 'Independent EMA seeds versus TA-Lib aligned MACD seed' :
        indicator.startsWith('stochRsi') || indicator === 'rsi' ? 'Flat-series policy and valid-index masking require comparison' : 'Same nominal parameters; differences are not automatically defects' };
  });
}

export async function prepareAnalysisIndicators({ symbol, exchange, market, closedByTimeframe, asOf, requiredTimeframes = null, config = getQuantConfig(), client = quantClient }) {
  const entries = [], errors = [];
  for (const [timeframe, candles] of Object.entries(closedByTimeframe)) {
    if (!candles?.length) continue;
    try {
      const envelope = buildSnapshot({ source: `${exchange}:ohlcv`, exchange, market, symbol, timeframe, asOf, candles });
      const snapshot = decodeSnapshot(envelope);
      let andros = legacySeriesCache.get(envelope.snapshotId);
      if (!andros) {
        andros = localSeries(snapshot.candles);
        legacySeriesCache.set(envelope.snapshotId, andros);
        while (legacySeriesCache.size > 32) legacySeriesCache.delete(legacySeriesCache.keys().next().value);
      }
      const native = config.provider === 'andros' ? null : await client.calculate(envelope, config);
      entries.push({ envelope, candles: snapshot.candles, result: native,
        chart: { version: 1, snapshotId: envelope.snapshotId, symbol, exchange, market, timeframe,
          source: snapshot.source, asOf, lastClosedAt: snapshot.candles.at(-1).time + (await import('../analysis/candleIntegrity.js')).CANDLE_TIMEFRAME_MS[timeframe],
          provider: config.provider === 'talib' ? 'talib' : 'andros', engineVersion: config.provider === 'talib' ? native.engineVersion : 'andros-classic-v1',
          parameters: snapshot.parameters, candles: snapshot.candles, series: structuredClone(config.provider === 'talib' ? native.series : andros),
          confirmed: true, stabilityValidated: false,
          units: { price: 'QUOTE_PER_BASE', volume: 'EXCHANGE_OHLCV_NATIVE_NOT_ASSUMED_USD', time: 'UTC_EPOCH_MS' } },
        comparison: native ? compareSeries(andros, native.series) : [] });
    } catch (error) {
      errors.push({ timeframe, reason: error?.name === 'AbortError' ? 'QUANT_TIMEOUT' : 'QUANT_UNAVAILABLE_OR_INVALID_SNAPSHOT' });
      if (config.provider === 'talib' && (!requiredTimeframes || requiredTimeframes.includes(timeframe))) throw new Error('TALIB_REQUIRED_SNAPSHOT_UNAVAILABLE');
    }
  }
  return { entries, errors, provider: config.provider,
    run: fn => config.provider === 'talib' ? withNativeIndicators(entries, fn) : fn() };
}
