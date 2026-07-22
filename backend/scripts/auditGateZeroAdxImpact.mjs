import fs from 'node:fs';
import path from 'node:path';
import { calcADX } from '../src/services/analysis/indicators.js';
import { TF_MS, candleCloseTime } from '../src/backtest/noLookaheadValidator.js';

function parseArgs(argv) {
  const args = { cacheDir: null, output: null, startTime: null, endTime: null, threshold: 20 };
  for (const arg of argv) {
    if (arg.startsWith('--cache-dir=')) args.cacheDir = path.resolve(arg.slice('--cache-dir='.length));
    else if (arg.startsWith('--output=')) args.output = path.resolve(arg.slice('--output='.length));
    else if (arg.startsWith('--start-time=')) args.startTime = Number(arg.split('=')[1]);
    else if (arg.startsWith('--end-time=')) args.endTime = Number(arg.split('=')[1]);
    else if (arg.startsWith('--threshold=')) args.threshold = Number(arg.split('=')[1]);
  }
  if (!args.cacheDir || !args.output || !Number.isFinite(args.startTime) || !Number.isFinite(args.endTime)) {
    throw new Error('ADX_IMPACT_ARGUMENTS_REQUIRED');
  }
  return args;
}

function legacyAdx(klines, period = 14) {
  if (!Array.isArray(klines) || klines.length < period * 3) return null;
  const tr = [];
  const plus = [];
  const minus = [];
  for (let i = 1; i < klines.length; i += 1) {
    const current = klines[i];
    const previous = klines[i - 1];
    tr.push(Math.max(current.high - current.low, Math.abs(current.high - previous.close), Math.abs(current.low - previous.close)));
    const up = current.high - previous.high;
    const down = previous.low - current.low;
    plus.push(up > down && up > 0 ? up : 0);
    minus.push(down > up && down > 0 ? down : 0);
  }
  let smoothTr = tr.slice(0, period).reduce((sum, value) => sum + value, 0);
  let smoothPlus = plus.slice(0, period).reduce((sum, value) => sum + value, 0);
  let smoothMinus = minus.slice(0, period).reduce((sum, value) => sum + value, 0);
  const dx = [];
  for (let i = period; i < tr.length; i += 1) {
    if (i > period) {
      smoothTr = smoothTr - smoothTr / period + tr[i];
      smoothPlus = smoothPlus - smoothPlus / period + plus[i];
      smoothMinus = smoothMinus - smoothMinus / period + minus[i];
    }
    const plusDi = smoothTr > 0 ? smoothPlus / smoothTr * 100 : 0;
    const minusDi = smoothTr > 0 ? smoothMinus / smoothTr * 100 : 0;
    dx.push(plusDi + minusDi > 0 ? Math.abs(plusDi - minusDi) / (plusDi + minusDi) * 100 : 0);
  }
  if (dx.length < period) return null;
  let adx = dx.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  const values = [adx];
  for (let i = period; i < dx.length; i += 1) {
    adx = (adx * (period - 1) + dx[i]) / period;
    values.push(adx);
  }
  return { value: values.at(-1), prevValue: values.at(-2) ?? values.at(-1) };
}

function cacheEntries(cacheDir) {
  return fs.readdirSync(cacheDir)
    .filter(name => /_(15m|1h)_/.test(name) && name.endsWith('.json'))
    .map(name => {
      const match = name.match(/^spot_(.+?)_(15m|1h)_/);
      return match ? {
        symbol: match[1],
        timeframe: match[2],
        candles: JSON.parse(fs.readFileSync(path.join(cacheDir, name), 'utf8'))
      } : null;
    })
    .filter(Boolean);
}

const args = parseArgs(process.argv.slice(2));
const rows = [];
for (const entry of cacheEntries(args.cacheDir)) {
  const step = TF_MS[entry.timeframe];
  const limit = entry.timeframe === '1h' ? 149 : 49;
  for (let timestamp = Math.ceil(args.startTime / step) * step; timestamp <= args.endTime; timestamp += step) {
    const visible = entry.candles.filter(candle => candleCloseTime(candle, entry.timeframe) <= timestamp).slice(-limit);
    const legacy = legacyAdx(visible);
    const wilder = calcADX(visible);
    if (!legacy || !wilder) continue;
    rows.push({
      symbol: entry.symbol,
      timeframe: entry.timeframe,
      timestamp,
      legacy: legacy.value,
      wilderV2: wilder.value,
      legacyPrev: legacy.prevValue,
      wilderV2Prev: wilder.prevValue,
      absoluteDelta: Math.abs(legacy.value - wilder.value),
      thresholdFlip: (legacy.value >= args.threshold) !== (wilder.value >= args.threshold)
    });
  }
}

const byTimeframe = {};
for (const timeframe of ['15m', '1h']) {
  const selected = rows.filter(row => row.timeframe === timeframe);
  byTimeframe[timeframe] = {
    comparisons: selected.length,
    threshold: args.threshold,
    thresholdFlips: selected.filter(row => row.thresholdFlip).length,
    meanAbsoluteDelta: selected.length ? selected.reduce((sum, row) => sum + row.absoluteDelta, 0) / selected.length : null,
    maxAbsoluteDelta: selected.length ? Math.max(...selected.map(row => row.absoluteDelta)) : null
  };
}
const report = {
  schema: 'gate-zero-adx-impact-v1',
  legacyVersion: 'LEGACY_SKIPPED_FIRST_WILDER_UPDATE',
  correctedVersion: 'WILDER_V2',
  window: { startTime: args.startTime, endTime: args.endTime },
  byTimeframe,
  totalComparisons: rows.length,
  totalThresholdFlips: rows.filter(row => row.thresholdFlip).length,
  limitation: 'Mede alteracao do indicador e do threshold ADX 20; nao atribui sozinho a mudanca final de decisao do motor.'
};
fs.mkdirSync(path.dirname(args.output), { recursive: true });
fs.writeFileSync(args.output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
console.log(JSON.stringify(report, null, 2));

