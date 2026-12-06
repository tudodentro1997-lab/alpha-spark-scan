import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();
export const withNativeIndicators = (entries, fn) => storage.run(entries, fn);

// Only an identical prefix can share a recurrence seed. A tail slice cannot.
function lookup(input) {
  const entries = storage.getStore();
  if (!entries) return undefined;
  if (!Array.isArray(input) || input.length === 0) return { series: {}, length: 0 };
  const candles = typeof input[0] === 'object';
  for (const entry of entries) {
    if (input.length > entry.candles.length) continue;
    if (input.every((value, i) => candles
      ? ['open', 'high', 'low', 'close', 'volume'].every(k => value[k] === entry.candles[i][k])
      : value === entry.candles[i].close)) return { series: entry.result.series, length: input.length };
  }
  throw new Error('TALIB_SNAPSHOT_NOT_PREPARED');
}

export function nativeIndicator(kind, input, period = 14, arrays = false, options = {}) {
  const match = lookup(input);
  if (match === undefined) return undefined;
  if (['rsi', 'atr', 'adx'].includes(kind) && period !== 14) throw new Error(`TALIB_PARAMETERS_NOT_PREPARED:${kind}`);
  const n = match.length;
  if (!n) return { value: null };
  const series = key => { if (!match.series[key]) throw new Error(`TALIB_PARAMETERS_NOT_PREPARED:${kind}`); return match.series[key].slice(0, n); };
  const last = key => series(key).at(-1);
  let value;
  switch (kind) {
    case 'ema': case 'sma': value = n < period ? null : series(`${kind}${period}`); break;
    case 'rsi': value = arrays ? series('rsi') : last('rsi'); break;
    case 'atr': value = arrays ? series('atr') : last('atr'); break;
    case 'macd': value = arrays ? { macd: series('macd'), signal: series('macdSignal'), histogram: series('macdHistogram') }
      : last('macd') == null ? null : { macd: last('macd'), signal: last('macdSignal'), histogram: last('macdHistogram') }; break;
    case 'adx': {
      const values = series('adx'); const adx = values.at(-1);
      value = adx == null ? null : { value: adx, prevValue: values.at(-2) ?? adx,
        interpretation: adx > 40 ? 'Tendência forte' : adx > 20 ? 'Tendência' : 'Lateral',
        ...(options.returnSeries ? { firstValidIndex: 27, series: values, intermediate: [], intermediateSource: 'NOT_EXPOSED_BY_TALIB' } : {}) };
      break;
    }
    case 'obv': {
      if (n < 10) { value = null; break; }
      const values = series('obv'); const recent = values.slice(-10); const slope = (recent.at(-1) - recent[0]) / recent.length;
      const avg = input.slice(-10).reduce((s, c) => s + c.volume, 0) / 10;
      value = { values, slope, trend: Math.abs(slope) > avg * 0.005 ? slope > 0 ? 'Crescente' : 'Decrescente' : 'Estável' }; break;
    }
    case 'bb': {
      if (period !== 20) throw new Error('TALIB_PARAMETERS_NOT_PREPARED:bb');
      const upper = last('bbUpper'), middle = last('bbMiddle'), lower = last('bbLower');
      if (middle == null) { value = null; break; }
      const close = input.at(-1), std = (upper - middle) / 2, isNearMiddle = Math.abs(close - middle) <= middle * 0.001;
      const position = close > upper ? 'Acima da banda superior' : close > middle + std ? 'Banda média → superior' : close < lower ? 'Abaixo da banda inferior' : close < middle - std ? 'Banda média → inferior' : isNearMiddle ? 'Próximo à banda média — indecisão' : 'Banda média';
      value = arrays ? { upper: series('bbUpper'), middle: series('bbMiddle'), lower: series('bbLower') }
        : { upper, middle, lower, position, isNearMiddle, bandwidth: (upper - lower) / middle * 100 }; break;
    }
    case 'stochRsi':
      if (period !== 14 || options.kSmooth !== 3 || options.dSmooth !== 3) throw new Error('TALIB_PARAMETERS_NOT_PREPARED:stochRsi');
      value = arrays ? { k: series('stochRsiK'), d: series('stochRsiD') } : { k: last('stochRsiK'), d: last('stochRsiD') }; break;
    default: throw new Error('UNKNOWN_NATIVE_INDICATOR');
  }
  return { value };
}
