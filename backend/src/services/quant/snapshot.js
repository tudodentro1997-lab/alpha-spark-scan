import { createHash } from 'node:crypto';
import { z } from 'zod';
import { CANDLE_TIMEFRAME_MS, getCandleOpenTime } from '../analysis/candleIntegrity.js';

const number = z.number().finite();
const Candle = z.object({ time: number.int().nonnegative(), open: number.positive(), high: number.positive(),
  low: number.positive(), close: number.positive(), volume: number.nonnegative().nullable(), closeTime: number.int().positive().optional() }).strict();
const period = number.int().min(2).max(500);
export const ChartSettings = z.object({
  ema9: z.object({ period }).strict().default({ period: 9 }), ema21: z.object({ period }).strict().default({ period: 21 }),
  ema50: z.object({ period }).strict().default({ period: 50 }), ema200: z.object({ period }).strict().default({ period: 200 }),
  rsi: z.object({ period }).strict().default({ period: 14 }),
  bb: z.object({ period, multiplier: number.min(.1).max(10) }).strict().default({ period: 20, multiplier: 2 }),
  macd: z.object({ fast: period, slow: period, signal: period }).strict().default({ fast: 12, slow: 26, signal: 9 })
}).strict().refine(s => s.macd.fast < s.macd.slow, 'MACD_FAST_MUST_BE_LESS_THAN_SLOW');
const Parameters = z.union([z.object({ profile: z.literal('andros-classic-v1') }).strict(),
  z.object({ profile: z.literal('chart-custom-v1'), settings: ChartSettings }).strict()]);
export const Snapshot = z.object({ source: z.string().min(1).max(80), exchange: z.string().min(1).max(80),
  market: z.enum(['spot', 'futures', 'forex', 'stock', 'commodity']), symbol: z.string().min(1).max(80),
  timeframe: z.enum(['1m', '3m', '5m', '15m', '30m', '1h', '4h', '1d', '1w']),
  asOf: number.positive(), parameters: Parameters,
  candles: z.array(Candle).min(1).max(5000) }).strict();

export function validateSnapshot(value) {
  const s = Snapshot.parse(value);
  const duration = CANDLE_TIMEFRAME_MS[s.timeframe];
  const traditional = !['spot', 'futures'].includes(s.market);
  s.candles.forEach((c, i) => {
    if (c.high < Math.max(c.open, c.close, c.low) || c.low > Math.min(c.open, c.close)) throw new Error('INVALID_OHLC');
    if (!traditional && c.volume === null) throw new Error('CRYPTO_VOLUME_REQUIRED');
    if (i && (c.time <= s.candles[i - 1].time || !traditional && c.time - s.candles[i - 1].time !== duration)) throw new Error('UNORDERED_DUPLICATE_OR_GAP');
    const close = traditional ? c.closeTime : c.time + duration;
    if (close == null || close <= c.time || close > s.asOf) throw new Error('OPEN_OR_FUTURE_CANDLE');
  });
  if (!traditional && s.asOf - s.candles.at(-1).time - duration > duration) throw new Error('STALE_AT_AS_OF');
  return s;
}

export function buildSnapshot({ candles, parameters = { profile: 'andros-classic-v1' }, ...identity }) {
  const value = validateSnapshot({ ...identity, parameters,
    candles: candles.map(c => ({ time: getCandleOpenTime(c), open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume,
      ...(!['spot', 'futures'].includes(identity.market) && c.closeTime != null ? { closeTime: c.closeTime } : {}) })) });
  // Indicator identity is the closed market snapshot, not the user's request
  // clock. Freshness was checked above against the actual decision instant.
  value.asOf = value.candles.at(-1).closeTime ?? value.candles.at(-1).time + CANDLE_TIMEFRAME_MS[value.timeframe];
  const payload = JSON.stringify(value);
  return { version: 1, snapshotId: createHash('sha256').update(payload).digest('hex'), payload };
}

export function decodeSnapshot(envelope) {
  if (envelope?.version !== 1 || typeof envelope.payload !== 'string' ||
      createHash('sha256').update(envelope.payload).digest('hex') !== envelope.snapshotId) throw new Error('SNAPSHOT_HASH_MISMATCH');
  return validateSnapshot(JSON.parse(envelope.payload));
}

const array = z.array(number.nullable()).max(5000);
export const NativeResult = z.object({ version: z.literal(1), snapshotId: z.string().regex(/^[a-f0-9]{64}$/),
  provider: z.literal('talib'), engineVersion: z.string().min(1).max(160), lastClosedAt: number,
  series: z.record(array), firstValid: z.record(number.int().nonnegative().nullable()),
  warmup: z.object({ policy: z.string(), stabilityValidated: z.boolean() }), conventions: z.record(z.string()) }).strict();

export function validateNativeResult(raw, envelope) {
  const result = NativeResult.parse(raw);
  const s = decodeSnapshot(envelope);
  if (result.snapshotId !== envelope.snapshotId || result.lastClosedAt !== (s.candles.at(-1).closeTime ?? s.candles.at(-1).time + CANDLE_TIMEFRAME_MS[s.timeframe])) throw new Error('RESPONSE_IDENTITY_MISMATCH');
  const required = ['rsi', 'macd', 'macdSignal', 'macdHistogram', 'adx', 'atr', 'obv', 'volumeSma20', 'bbUpper', 'bbMiddle', 'bbLower', 'stochK', 'stochD', 'stochRsiK', 'stochRsiD', 'vwap',
    ...[9, 12, 14, 21, 24, 26, 50, 100, 200].flatMap(p => [`ema${p}`, `sma${p}`])];
  for (const key of required) {
    const values = result.series[key];
    if (!values || values.length !== s.candles.length) throw new Error('RESPONSE_SERIES_MISMATCH');
    const index = values.findIndex(v => v !== null);
    if (result.firstValid[key] !== (index < 0 ? null : index)) throw new Error('RESPONSE_ALIGNMENT_MISMATCH');
  }
  return result;
}
