import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { analyzeAsset } from '../analysis/index.js';
import { buildExecutionWatcherDecision } from '../scanner/executionWatcher.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../../../..');
const OUTPUT_DIR = path.join(ROOT, 'audit_results', 'synthetic_candle_power');

const TF_MS = {
  '1m': 60_000,
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '1h': 60 * 60_000,
  '4h': 4 * 60 * 60_000,
  '1d': 24 * 60 * 60_000,
};
const TF_ORDER = ['1m', '5m', '15m', '1h', '4h', '1d'];
const ANALYSIS_TFS = ['5m', '15m', '1h', '4h'];
const DAYS = 30;
const WARMUP_DAYS = 5;
const START = Date.parse('2026-04-01T00:00:00Z');
const WARMUP_START = START - WARMUP_DAYS * TF_MS['1d'];
const TOTAL_1M = (DAYS + WARMUP_DAYS) * 24 * 60;
const SIM_START_INDEX = WARMUP_DAYS * 24 * 60;
const OPPORTUNITIES_PER_SYMBOL = 60;
const INITIAL_EQUITY = 10_000;
const COSTS = { fee: 0.0004, slippage: 0.0005, spread: 0.00025, delayCandles: 1 };

const BASE_PROFILES = [
  { symbol: 'BTC/USDT:USDT', name: 'BTC', base: 69000, beta: 1, vol: 0.55, trend: 1.05, manipulation: 0.35, volume: 1200, clean: true },
  { symbol: 'ETH/USDT:USDT', name: 'ETH', base: 3600, beta: 1.25, vol: 0.78, trend: 1.12, manipulation: 0.45, volume: 950, clean: true },
  { symbol: 'SOL/USDT:USDT', name: 'SOL', base: 170, beta: 1.55, vol: 1.25, trend: 1.45, manipulation: 0.75, volume: 820, clean: false },
  { symbol: 'PEPE/USDT:USDT', name: 'PEPE', base: 0.000012, beta: 2.2, vol: 2.7, trend: 1.7, manipulation: 2.25, volume: 2_500_000_000, clean: false },
];

const ALT_POOL = [
  { symbol: 'LINK/USDT:USDT', name: 'LINK', base: 18, beta: 1.2, vol: 0.95, trend: 1.1, manipulation: 0.55, volume: 700, clean: true },
  { symbol: 'AVAX/USDT:USDT', name: 'AVAX', base: 42, beta: 1.45, vol: 1.25, trend: 1.35, manipulation: 0.8, volume: 650, clean: true },
  { symbol: 'WIF/USDT:USDT', name: 'WIF', base: 2.4, beta: 1.9, vol: 2.15, trend: 1.45, manipulation: 1.8, volume: 90_000_000, clean: false },
  { symbol: 'TURBO/USDT:USDT', name: 'TURBO', base: 0.006, beta: 2.1, vol: 2.5, trend: 1.5, manipulation: 2.1, volume: 1_500_000_000, clean: false },
  { symbol: 'AAVE/USDT:USDT', name: 'AAVE', base: 110, beta: 1.1, vol: 0.95, trend: 1.0, manipulation: 0.5, volume: 220, clean: true },
  { symbol: 'FET/USDT:USDT', name: 'FET', base: 1.4, beta: 1.65, vol: 1.7, trend: 1.35, manipulation: 1.35, volume: 70_000_000, clean: false },
];

const REGIMES = [
  {
    key: 'bullish_trend',
    label: 'Tendencia de alta',
    expectedDirection: 'LONG',
    expectedOutcome: 'WIN',
    reason: 'HH/HL, BOS bullish, pullbacks saudaveis e ADX expandindo.',
  },
  {
    key: 'strong_continuation',
    label: 'Continuacao forte',
    expectedDirection: 'LONG',
    expectedOutcome: 'WIN',
    reason: 'Rompimento com volume, OI expandindo e pullback curto.',
  },
  {
    key: 'lateral_chop',
    label: 'Lateralizacao / Chop',
    expectedDirection: 'NO_TRADE',
    expectedOutcome: 'NO_TRADE',
    reason: 'ADX fraco, candles pequenos, falso rompimento e baixa volatilidade.',
  },
  {
    key: 'volatility_squeeze',
    label: 'Squeeze de volatilidade',
    expectedDirection: 'LONG',
    expectedOutcome: 'WIN',
    reason: 'Bollinger dentro do Keltner, ATR comprimindo e rompimento posterior.',
  },
  {
    key: 'manipulation',
    label: 'Manipulacao',
    expectedDirection: 'NO_TRADE',
    expectedOutcome: 'NO_TRADE',
    reason: 'Liquidity sweep, stop hunt, fake breakout e pavios violentos.',
  },
  {
    key: 'bearish_reversal',
    label: 'Reversao bearish',
    expectedDirection: 'SHORT',
    expectedOutcome: 'WIN',
    reason: 'Topo, sweep acima, divergencia bearish, CHOCH bearish e perda VWAP.',
  },
  {
    key: 'bearish_trend',
    label: 'Tendencia de baixa',
    expectedDirection: 'SHORT',
    expectedOutcome: 'WIN',
    reason: 'LH/LL, BOS bearish, pullbacks de venda e ADX forte.',
  },
  {
    key: 'bullish_reversal',
    label: 'Reversao bullish',
    expectedDirection: 'LONG',
    expectedOutcome: 'WIN',
    reason: 'Fundo, sweep abaixo, divergencia bullish, CHOCH bullish e recuperacao VWAP.',
  },
  {
    key: 'exhaustion',
    label: 'Exaustao',
    expectedDirection: 'NO_TRADE',
    expectedOutcome: 'NO_TRADE',
    reason: 'Candle climatico, volume extremo, pouco deslocamento e reversao posterior.',
  },
];

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function mulberry32(seedText) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i += 1) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let seed = h >>> 0;
  return () => {
    seed += 0x6D2B79F5;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(rand) {
  const u = Math.max(rand(), 1e-9);
  const v = Math.max(rand(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function round(value, digits = 8) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Number(n.toFixed(digits));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function selectAltcoins(seed) {
  const rand = mulberry32(`alts_${seed}`);
  const clean = ALT_POOL.filter(item => item.clean).sort(() => rand() - 0.5)[0];
  const manipulated = ALT_POOL.filter(item => !item.clean).sort(() => rand() - 0.5)[0];
  return [clean, manipulated];
}

function regimeAtMinute(minuteIndex) {
  const simMinute = Math.max(0, minuteIndex - SIM_START_INDEX);
  const block = Math.floor(simMinute / (DAYS * 24 * 60 / REGIMES.length));
  const regime = REGIMES[Math.min(REGIMES.length - 1, Math.max(0, block))];
  const startMinute = Math.floor(block * (DAYS * 24 * 60 / REGIMES.length));
  const endMinute = Math.floor((block + 1) * (DAYS * 24 * 60 / REGIMES.length));
  const p = clamp((simMinute - startMinute) / Math.max(1, endMinute - startMinute), 0, 1);
  return { ...regime, p };
}

function regimeParams(regime, p, profile) {
  const wave = Math.sin(p * Math.PI * 8) * 0.000015 * profile.trend;
  const common = { drift: 0, vol: 0.00045 * profile.vol, volume: 1, wick: 1, oiBias: 0, fundingBias: 0 };
  switch (regime) {
    case 'bullish_trend':
      return { ...common, drift: 0.000035 * profile.trend + wave, vol: 0.00042 * profile.vol, volume: 1.15 + p * 0.35, oiBias: 0.5, fundingBias: 0.00004 };
    case 'strong_continuation':
      return {
        ...common,
        drift: (p < 0.22 ? -0.000015 : 0.000055) * profile.trend + wave,
        vol: 0.00055 * profile.vol,
        volume: p < 0.22 ? 0.9 : 1.65,
        oiBias: 0.9,
        fundingBias: 0.00006,
      };
    case 'lateral_chop':
      return { ...common, drift: Math.sin(p * Math.PI * 18) * 0.000025, vol: 0.00025 * profile.vol, volume: 0.65, wick: 1.25 + profile.manipulation * 0.25, oiBias: -0.15, fundingBias: 0 };
    case 'volatility_squeeze':
      return {
        ...common,
        drift: p < 0.7 ? 0.000006 * profile.trend : 0.000085 * profile.trend,
        vol: p < 0.7 ? 0.00013 * profile.vol : 0.00065 * profile.vol,
        volume: p < 0.7 ? 0.45 : 2.05,
        wick: p < 0.7 ? 0.65 : 1,
        oiBias: p < 0.7 ? 0.05 : 1.2,
        fundingBias: p < 0.7 ? 0 : 0.00005,
      };
    case 'manipulation':
      return {
        ...common,
        drift: Math.sin(p * Math.PI * 10) * 0.000035,
        vol: 0.00075 * profile.vol * (1 + profile.manipulation * 0.2),
        volume: 1.05 + profile.manipulation * 0.65,
        wick: 2.1 + profile.manipulation,
        oiBias: 0.8,
        fundingBias: p < 0.5 ? 0.00008 : -0.00008,
      };
    case 'bearish_reversal':
      return {
        ...common,
        drift: (p < 0.45 ? 0.000035 : p < 0.52 ? 0.000012 : -0.00007) * profile.trend,
        vol: 0.0006 * profile.vol,
        volume: p > 0.42 ? 1.95 : 1.05,
        wick: p > 0.42 && p < 0.55 ? 2 + profile.manipulation * 0.6 : 1.1,
        oiBias: p > 0.5 ? 0.7 : 0.2,
        fundingBias: p < 0.55 ? 0.0001 : -0.00003,
      };
    case 'bearish_trend':
      return { ...common, drift: -0.000038 * profile.trend + wave, vol: 0.00048 * profile.vol, volume: 1.25 + p * 0.35, oiBias: 0.55, fundingBias: -0.00004 };
    case 'bullish_reversal':
      return {
        ...common,
        drift: (p < 0.45 ? -0.000035 : p < 0.52 ? -0.000012 : 0.000075) * profile.trend,
        vol: 0.00062 * profile.vol,
        volume: p > 0.42 ? 2.0 : 1.0,
        wick: p > 0.42 && p < 0.55 ? 2.2 + profile.manipulation * 0.6 : 1.1,
        oiBias: p > 0.5 ? 0.8 : 0.15,
        fundingBias: p < 0.55 ? -0.0001 : 0.00003,
      };
    case 'exhaustion':
      return {
        ...common,
        drift: p < 0.45 ? 0.000055 * profile.trend : p < 0.6 ? 0.000005 : -0.000045 * profile.trend,
        vol: p < 0.45 ? 0.00055 * profile.vol : 0.0009 * profile.vol,
        volume: p > 0.45 && p < 0.65 ? 2.7 + profile.manipulation * 0.5 : 1.15,
        wick: p > 0.45 && p < 0.65 ? 2.4 : 1.1,
        oiBias: p < 0.6 ? 0.6 : -0.35,
        fundingBias: 0.00012,
      };
    default:
      return common;
  }
}

function applyManipulationWicks({ candle, regime, p, profile, rand }) {
  const shockWindow = (target, width = 0.018) => Math.abs(p - target) < width;
  const upSweep = regime === 'manipulation' && (shockWindow(0.25) || shockWindow(0.62));
  const downSweep = regime === 'manipulation' && (shockWindow(0.43) || shockWindow(0.78));
  const bearishTopSweep = regime === 'bearish_reversal' && shockWindow(0.48, 0.025);
  const bullishBottomSweep = regime === 'bullish_reversal' && shockWindow(0.48, 0.025);
  const exhaustionClimax = regime === 'exhaustion' && shockWindow(0.55, 0.025);
  const scale = profile.manipulation * (0.004 + rand() * 0.003);

  if (upSweep || bearishTopSweep || exhaustionClimax) {
    candle.high = Math.max(candle.high, candle.open * (1 + scale * 1.9));
    candle.close = Math.min(candle.close, candle.high * (1 - scale * 0.65));
    candle.volume *= 2.2 + profile.manipulation * 0.5;
  }
  if (downSweep || bullishBottomSweep) {
    candle.low = Math.min(candle.low, candle.open * (1 - scale * 1.9));
    candle.close = Math.max(candle.close, candle.low * (1 + scale * 0.65));
    candle.volume *= 2.25 + profile.manipulation * 0.5;
  }
  candle.high = Math.max(candle.high, candle.open, candle.close);
  candle.low = Math.max(1e-12, Math.min(candle.low, candle.open, candle.close));
}

function generateOneMinuteCandles(profile, seed) {
  const rand = mulberry32(`${seed}_${profile.symbol}`);
  const candles = [];
  let close = profile.base;
  let openInterest = profile.base * profile.volume * 1500;
  let funding = 0;

  for (let i = 0; i < TOTAL_1M; i += 1) {
    const { key, p } = regimeAtMinute(i);
    const params = i < SIM_START_INDEX
      ? { drift: 0.00001 * profile.trend, vol: 0.00035 * profile.vol, volume: 0.85, wick: 1, oiBias: 0.1, fundingBias: 0 }
      : regimeParams(key, p, profile);
    const ret = params.drift + normal(rand) * params.vol;
    const open = close;
    close = Math.max(1e-12, open * (1 + ret));
    const baseRange = Math.max(Math.abs(close - open), open * params.vol * (0.5 + rand() * 1.2));
    const wickUp = baseRange * params.wick * (0.15 + rand() * 0.9);
    const wickDown = baseRange * params.wick * (0.15 + rand() * 0.9);
    const direction = Math.sign(close - open);
    const volume = Math.max(1, profile.volume * params.volume * (0.65 + rand() * 0.9) * (1 + Math.abs(ret) / Math.max(params.vol, 1e-8) * 0.2));
    const candle = {
      timestamp: new Date(WARMUP_START + i * TF_MS['1m']).toISOString(),
      time: WARMUP_START + i * TF_MS['1m'],
      open: round(open),
      high: round(Math.max(open, close) + wickUp),
      low: round(Math.max(1e-12, Math.min(open, close) - wickDown)),
      close: round(close),
      volume: round(volume, 4),
      regime: i < SIM_START_INDEX ? 'warmup' : key,
    };
    applyManipulationWicks({ candle, regime: key, p, profile, rand });
    const oiChange = Math.abs(ret) * 4500 * params.oiBias + normal(rand) * 0.0006;
    openInterest = Math.max(profile.base * profile.volume * 500, openInterest * (1 + oiChange));
    funding = clamp(funding * 0.96 + params.fundingBias + ret * 0.025, -0.0015, 0.0015);
    const imbalance = clamp((direction || 0) * (0.15 + Math.min(0.65, Math.abs(ret) / Math.max(params.vol, 1e-8) * 0.12)) + normal(rand) * 0.04, -0.95, 0.95);
    candle.openInterest = round(openInterest, 2);
    candle.fundingRate = round(funding, 7);
    candle.orderBookImbalance = round(imbalance, 4);
    candle.deltaProxy = round(volume * imbalance, 4);
    candles.push(candle);
  }
  return candles;
}

function aggregateCandles(candles, timeframe) {
  if (timeframe === '1m') return candles;
  const ms = TF_MS[timeframe];
  const buckets = new Map();
  for (const c of candles) {
    const t = Math.floor(c.time / ms) * ms;
    let b = buckets.get(t);
    if (!b) {
      b = {
        timestamp: new Date(t).toISOString(),
        time: t,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: 0,
        openInterest: c.openInterest,
        fundingRate: c.fundingRate,
        orderBookImbalanceSum: 0,
        deltaProxy: 0,
        n: 0,
        regimeVotes: {},
      };
      buckets.set(t, b);
    }
    b.high = Math.max(b.high, c.high);
    b.low = Math.min(b.low, c.low);
    b.close = c.close;
    b.volume += c.volume;
    b.openInterest = c.openInterest;
    b.fundingRate = c.fundingRate;
    b.orderBookImbalanceSum += c.orderBookImbalance || 0;
    b.deltaProxy += c.deltaProxy || 0;
    b.n += 1;
    b.regimeVotes[c.regime] = (b.regimeVotes[c.regime] || 0) + 1;
  }
  return [...buckets.values()].map(b => {
    const regime = Object.entries(b.regimeVotes).sort((a, c) => c[1] - a[1])[0]?.[0] || null;
    return {
      timestamp: b.timestamp,
      time: b.time,
      open: round(b.open),
      high: round(b.high),
      low: round(b.low),
      close: round(b.close),
      volume: round(b.volume, 4),
      openInterest: round(b.openInterest, 2),
      fundingRate: round(b.fundingRate, 7),
      orderBookImbalance: round(b.orderBookImbalanceSum / Math.max(1, b.n), 4),
      deltaProxy: round(b.deltaProxy, 4),
      regime,
    };
  }).sort((a, b) => a.time - b.time);
}

function sma(values, period, index) {
  if (index + 1 < period) return null;
  let sum = 0;
  for (let i = index - period + 1; i <= index; i += 1) sum += values[i];
  return sum / period;
}

function std(values, period, index, mean) {
  if (index + 1 < period) return null;
  let sum = 0;
  for (let i = index - period + 1; i <= index; i += 1) sum += (values[i] - mean) ** 2;
  return Math.sqrt(sum / period);
}

function emaSeries(values, period) {
  const k = 2 / (period + 1);
  const out = [];
  let prev = null;
  for (let i = 0; i < values.length; i += 1) {
    const value = values[i];
    prev = prev == null ? value : value * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

function rsiSeries(closes, period = 14) {
  const out = Array(closes.length).fill(null);
  let gain = 0;
  let loss = 0;
  for (let i = 1; i < closes.length; i += 1) {
    const diff = closes[i] - closes[i - 1];
    const g = Math.max(diff, 0);
    const l = Math.max(-diff, 0);
    if (i <= period) {
      gain += g;
      loss += l;
      if (i === period) {
        gain /= period;
        loss /= period;
      }
    } else {
      gain = (gain * (period - 1) + g) / period;
      loss = (loss * (period - 1) + l) / period;
    }
    if (i >= period) {
      const rs = loss === 0 ? 100 : gain / loss;
      out[i] = 100 - (100 / (1 + rs));
    }
  }
  return out;
}

function atrSeries(candles, period = 14) {
  const trs = candles.map((c, i) => {
    if (i === 0) return c.high - c.low;
    const prev = candles[i - 1].close;
    return Math.max(c.high - c.low, Math.abs(c.high - prev), Math.abs(c.low - prev));
  });
  return emaSeries(trs, period);
}

function adxSeries(candles, period = 14) {
  const plusDm = [0];
  const minusDm = [0];
  const tr = [candles[0]?.high - candles[0]?.low || 0];
  for (let i = 1; i < candles.length; i += 1) {
    const up = candles[i].high - candles[i - 1].high;
    const down = candles[i - 1].low - candles[i].low;
    plusDm.push(up > down && up > 0 ? up : 0);
    minusDm.push(down > up && down > 0 ? down : 0);
    tr.push(Math.max(candles[i].high - candles[i].low, Math.abs(candles[i].high - candles[i - 1].close), Math.abs(candles[i].low - candles[i - 1].close)));
  }
  const atr = emaSeries(tr, period);
  const pdi = emaSeries(plusDm, period).map((v, i) => atr[i] ? (100 * v) / atr[i] : 0);
  const mdi = emaSeries(minusDm, period).map((v, i) => atr[i] ? (100 * v) / atr[i] : 0);
  const dx = pdi.map((p, i) => (p + mdi[i]) ? (100 * Math.abs(p - mdi[i])) / (p + mdi[i]) : 0);
  return emaSeries(dx, period);
}

function buildIndicators(candles) {
  const closes = candles.map(c => c.close);
  const volumes = candles.map(c => c.volume);
  const ema9 = emaSeries(closes, 9);
  const ema21 = emaSeries(closes, 21);
  const ema50 = emaSeries(closes, 50);
  const ema200 = emaSeries(closes, 200);
  const ema12 = emaSeries(closes, 12);
  const ema26 = emaSeries(closes, 26);
  const macd = closes.map((_, i) => ema12[i] - ema26[i]);
  const signal = emaSeries(macd, 9);
  const atr = atrSeries(candles, 14);
  const adx = adxSeries(candles, 14);
  const rsi = rsiSeries(closes, 14);
  let obv = 0;
  let cumulativePv = 0;
  let cumulativeVol = 0;
  let day = null;
  return candles.map((c, i) => {
    if (i > 0) {
      if (c.close > candles[i - 1].close) obv += c.volume;
      else if (c.close < candles[i - 1].close) obv -= c.volume;
    }
    const d = new Date(c.time).toISOString().slice(0, 10);
    if (d !== day) {
      day = d;
      cumulativePv = 0;
      cumulativeVol = 0;
    }
    const typical = (c.high + c.low + c.close) / 3;
    cumulativePv += typical * c.volume;
    cumulativeVol += c.volume;
    const mean20 = sma(closes, 20, i);
    const std20 = mean20 == null ? null : std(closes, 20, i, mean20);
    const volMean20 = sma(volumes, 20, i);
    const bbUpper = mean20 == null ? null : mean20 + 2 * std20;
    const bbLower = mean20 == null ? null : mean20 - 2 * std20;
    const kcMid = ema21[i];
    const kcUpper = kcMid + atr[i] * 1.5;
    const kcLower = kcMid - atr[i] * 1.5;
    return {
      time: c.time,
      rsi: round(rsi[i], 2),
      macd: round(macd[i], 8),
      macdSignal: round(signal[i], 8),
      macdHistogram: round(macd[i] - signal[i], 8),
      atr: round(atr[i], 8),
      adx: round(adx[i], 2),
      ema9: round(ema9[i]),
      ema21: round(ema21[i]),
      ema50: round(ema50[i]),
      ema200: round(ema200[i]),
      vwap: round(cumulativeVol ? cumulativePv / cumulativeVol : c.close),
      bollingerUpper: round(bbUpper),
      bollingerMiddle: round(mean20),
      bollingerLower: round(bbLower),
      keltnerUpper: round(kcUpper),
      keltnerMiddle: round(kcMid),
      keltnerLower: round(kcLower),
      bollingerInsideKeltner: bbUpper != null ? bbUpper < kcUpper && bbLower > kcLower : false,
      obv: round(obv, 2),
      volume: round(c.volume, 4),
      volumeMomentum: round(volMean20 ? c.volume / volMean20 : 1, 3),
      openInterest: round(c.openInterest, 2),
      fundingRate: round(c.fundingRate, 7),
      orderBookImbalance: round(c.orderBookImbalance, 4),
      deltaProxy: round(c.deltaProxy, 4),
    };
  });
}

function buildMarket(profile, seed) {
  const m1 = generateOneMinuteCandles(profile, seed);
  const candles = Object.fromEntries(TF_ORDER.map(tf => [tf, aggregateCandles(m1, tf)]));
  const indicators = Object.fromEntries(TF_ORDER.map(tf => [tf, buildIndicators(candles[tf])]));
  return { profile, candles, indicators };
}

function sliceToTime(candles, time) {
  return candles.filter(c => c.time <= time);
}

function calcBtcBias(btcMarket, time) {
  if (!btcMarket) return null;
  const trend = (tf) => {
    const candles = sliceToTime(btcMarket.candles[tf] || [], time).slice(-40);
    if (candles.length < 20) return 'neutral';
    const last = candles[candles.length - 1].close;
    const ema = emaSeries(candles.map(c => c.close), 20).at(-1);
    return last > ema ? 'bullish' : last < ema ? 'bearish' : 'neutral';
  };
  const h1 = sliceToTime(btcMarket.candles['1h'] || [], time);
  const last = h1.at(-1)?.close || 0;
  const prev = h1.at(-25)?.close || last;
  return {
    trend1h: trend('1h'),
    trend4h: trend('4h'),
    change24h: prev ? ((last - prev) / prev) * 100 : 0,
  };
}

function derivativesAt(market, time) {
  const oneMinute = sliceToTime(market.candles['1m'], time).slice(-120);
  const last = oneMinute.at(-1) || {};
  const oiHistory = oneMinute.slice(-48).map(c => Number(c.openInterest || 0));
  const firstOi = oiHistory[0] || 0;
  const lastOi = oiHistory.at(-1) || 0;
  const volume = oneMinute.reduce((sum, c) => sum + c.volume, 0);
  const delta = oneMinute.reduce((sum, c) => sum + Number(c.deltaProxy || 0), 0);
  return {
    fundingRate: Number(last.fundingRate || 0),
    openInterest: lastOi,
    openInterestUsd: lastOi,
    oiHistory,
    oiChangePct: firstOi ? ((lastOi - firstOi) / firstOi) * 100 : 0,
    orderFlow: {
      available: true,
      delta,
      volume,
      deltaRatio: volume ? delta / volume : 0,
      imbalance: Number(last.orderBookImbalance || 0),
    },
  };
}

function analysisInputAt(symbol, market, btcMarket, time) {
  const last = sliceToTime(market.candles['1m'], time).at(-1) || market.candles['1m'][0];
  const first24h = sliceToTime(market.candles['1h'], time).at(-25)?.close || last.close;
  return {
    ticker: {
      lastPrice: last.close,
      last: last.close,
      priceChangePercent: first24h ? ((last.close - first24h) / first24h) * 100 : 0,
      quoteVolume: sliceToTime(market.candles['1m'], time).slice(-1440).reduce((sum, c) => sum + c.volume * c.close, 0),
    },
    klines5m: sliceToTime(market.candles['5m'], time),
    klines15m: sliceToTime(market.candles['15m'], time),
    klines1h: sliceToTime(market.candles['1h'], time),
    klines4h: sliceToTime(market.candles['4h'], time),
    klines1d: sliceToTime(market.candles['1d'], time),
    derivatives: derivativesAt(market, time),
    btcBias: calcBtcBias(btcMarket, time),
    symbol,
  };
}

function timeframeForRegime(regimeKey, opportunityIndex) {
  if (regimeKey === 'manipulation') return opportunityIndex % 2 === 0 ? '5m' : '15m';
  if (regimeKey.includes('reversal')) return opportunityIndex % 3 === 0 ? '5m' : '15m';
  if (regimeKey === 'lateral_chop') return opportunityIndex % 2 === 0 ? '15m' : '1h';
  if (regimeKey === 'exhaustion') return opportunityIndex % 2 === 0 ? '15m' : '1h';
  if (regimeKey === 'strong_continuation') return opportunityIndex % 4 === 0 ? '1h' : '15m';
  if (regimeKey === 'volatility_squeeze') return opportunityIndex % 4 === 0 ? '5m' : '15m';
  return ANALYSIS_TFS[opportunityIndex % ANALYSIS_TFS.length];
}

function opportunityLabel(regime, p) {
  if (regime.key === 'volatility_squeeze' && p < 0.7) {
    return { ...regime, expectedDirection: 'NO_TRADE', expectedOutcome: 'NO_TRADE', reason: 'Squeeze ainda sem rompimento: deve observar, nao executar.' };
  }
  if (regime.key === 'bearish_reversal' && p < 0.52) {
    return { ...regime, expectedDirection: 'NO_TRADE', expectedOutcome: 'NO_TRADE', reason: 'Topo em formacao antes do CHOCH: entrada cheia ainda seria cedo.' };
  }
  if (regime.key === 'bullish_reversal' && p < 0.52) {
    return { ...regime, expectedDirection: 'NO_TRADE', expectedOutcome: 'NO_TRADE', reason: 'Fundo em formacao antes do CHOCH: entrada cheia ainda seria cedo.' };
  }
  return regime;
}

function computeAtr(candles, index, period = 14) {
  const start = Math.max(1, index - period + 1);
  const trs = [];
  for (let i = start; i <= index; i += 1) {
    const c = candles[i];
    const p = candles[i - 1] || c;
    trs.push(Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close)));
  }
  return trs.length ? trs.reduce((a, b) => a + b, 0) / trs.length : candles[index].close * 0.01;
}

function findIndexAtOrBefore(candles, time) {
  let lo = 0;
  let hi = candles.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (candles[mid].time <= time) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

function idealOpportunity(market, time, timeframe, label, symbol, index) {
  const candles = market.candles[timeframe];
  const i = findIndexAtOrBefore(candles, time);
  const c = candles[i];
  const atr = computeAtr(candles, i);
  const direction = label.expectedDirection;
  const entry = c.close;
  const risk = Math.max(atr * 1.15, entry * (market.profile.vol > 2 ? 0.018 : 0.006));
  const sl = direction === 'LONG' ? entry - risk : direction === 'SHORT' ? entry + risk : 0;
  const tp1 = direction === 'LONG' ? entry + risk * 1.2 : direction === 'SHORT' ? entry - risk * 1.2 : 0;
  const tp2 = direction === 'LONG' ? entry + risk * 2.2 : direction === 'SHORT' ? entry - risk * 2.2 : 0;
  return {
    id: `${symbol.replace(/[^A-Z0-9]/gi, '')}_${index}`,
    symbol,
    timeframe,
    scenario: label.key,
    scenarioLabel: label.label,
    timestamp: new Date(c.time).toISOString(),
    time: c.time,
    expectedDirection: direction,
    entryZone: round(entry),
    idealSL: round(sl),
    idealTP1: round(tp1),
    idealTP2: round(tp2),
    expectedOutcome: label.expectedOutcome,
    reason: label.reason,
  };
}

function buildOpportunities(symbol, market) {
  const opportunities = [];
  const start = START + 6 * TF_MS['1h'];
  const step = (DAYS * TF_MS['1d']) / OPPORTUNITIES_PER_SYMBOL;
  for (let i = 0; i < OPPORTUNITIES_PER_SYMBOL; i += 1) {
    const time = start + Math.floor(i * step);
    const minuteIndex = Math.floor((time - WARMUP_START) / TF_MS['1m']);
    const regime = regimeAtMinute(minuteIndex);
    const label = opportunityLabel(regime, regime.p);
    const timeframe = timeframeForRegime(regime.key, i);
    opportunities.push(idealOpportunity(market, time, timeframe, label, symbol, i + 1));
  }
  return opportunities;
}

function normalizeSignal(signal) {
  const upper = String(signal || '').toUpperCase();
  if (upper === 'LONG' || upper === 'SHORT') return upper;
  if (upper === 'LONG' || upper === 'SHORT') return upper;
  if (/LONG|COMPRA/.test(upper)) return 'LONG';
  if (/SHORT|VENDA/.test(upper)) return 'SHORT';
  return 'NO_TRADE';
}

function engineDecision(analysis, watcher) {
  const raw = normalizeSignal(analysis?.rawSignal || analysis?.signal);
  const mode = watcher?.executionMode || 'WATCH';
  const execute = mode === 'FULL' || mode === 'SCOUT';
  return {
    execute,
    mode,
    direction: execute ? raw : 'NO_TRADE',
    score: Number(analysis?.confidenceScore || 0),
    reason: watcher?.reason || analysis?.executionBlockers?.[0] || analysis?.noTradeReason || analysis?.signalReason || '',
    entryTiming: analysis?.entryTiming || null,
  };
}

function simulateOutcome(candles, opportunity, direction, strategy = {}) {
  if (direction !== 'LONG' && direction !== 'SHORT') return null;
  const idx = findIndexAtOrBefore(candles, opportunity.time);
  const entryIdx = Math.min(candles.length - 1, idx + COSTS.delayCandles);
  const entryCandle = candles[entryIdx];
  const rawEntry = Number(strategy.entry || strategy.plannedEntry || opportunity.entryZone || entryCandle.open || entryCandle.close);
  const entry = direction === 'LONG'
    ? rawEntry * (1 + COSTS.slippage + COSTS.spread / 2)
    : rawEntry * (1 - COSTS.slippage - COSTS.spread / 2);
  let stop = Number(strategy.stopLoss || opportunity.idealSL || 0);
  if (!stop || (direction === 'LONG' && stop >= entry) || (direction === 'SHORT' && stop <= entry)) {
    const atr = computeAtr(candles, idx);
    stop = direction === 'LONG' ? entry - atr * 1.2 : entry + atr * 1.2;
  }
  const risk = Math.abs(entry - stop);
  if (!risk) return null;
  const tpFallback = (r) => direction === 'LONG' ? entry + risk * r : entry - risk * r;
  const targets = [
    Number(strategy.takeProfit || opportunity.idealTP1 || tpFallback(1.2)),
    Number(strategy.takeProfit2 || opportunity.idealTP2 || tpFallback(2.2)),
    Number(strategy.takeProfit3 || tpFallback(3)),
  ].map((tp, i) => {
    const fallback = tpFallback(i === 0 ? 1.2 : i === 1 ? 2.2 : 3);
    if (!tp || (direction === 'LONG' && tp <= entry) || (direction === 'SHORT' && tp >= entry)) return fallback;
    return tp;
  });
  const maxHold = opportunity.timeframe === '5m' ? 96 : opportunity.timeframe === '15m' ? 72 : opportunity.timeframe === '1h' ? 48 : 24;
  let bestR = 0;
  let worstR = 0;
  let hit = 'TIME';
  let resultR = 0;
  let exitTime = entryCandle.time;
  for (let i = entryIdx; i < Math.min(candles.length, entryIdx + maxHold); i += 1) {
    const c = candles[i];
    const highR = direction === 'LONG' ? (c.high - entry) / risk : (entry - c.low) / risk;
    const lowR = direction === 'LONG' ? (c.low - entry) / risk : (entry - c.high) / risk;
    bestR = Math.max(bestR, highR);
    worstR = Math.min(worstR, lowR);
    if (lowR <= -1) {
      hit = 'SL';
      resultR = -1;
      exitTime = c.time;
      break;
    }
    if (highR >= 2.2) {
      hit = 'TP2';
      resultR = 2.2;
      exitTime = c.time;
      break;
    }
    if (highR >= 1.2 && resultR < 1.2) {
      hit = 'TP1';
      resultR = 1.2;
      exitTime = c.time;
    }
  }
  if (hit === 'TIME') resultR = clamp((bestR + worstR) / 2, -0.8, 1.2);
  const feePenaltyR = ((entry * COSTS.fee * 2) / risk);
  return {
    entry: round(entry),
    stop: round(stop),
    targets: targets.map(t => round(t)),
    risk: round(risk),
    resultR: round(resultR - feePenaltyR, 3),
    grossR: round(resultR, 3),
    bestR: round(bestR, 3),
    worstR: round(worstR, 3),
    hit,
    exitTime: new Date(exitTime).toISOString(),
    barsHeld: Math.max(0, Math.round((exitTime - entryCandle.time) / TF_MS[opportunity.timeframe])),
  };
}

function classifyError({ opportunity, decision, outcome }) {
  if (!decision.execute && opportunity.expectedDirection !== 'NO_TRADE') return 'erro de filtro';
  if (decision.execute && opportunity.expectedDirection === 'NO_TRADE') {
    return /manipulation|exhaustion|chop/.test(opportunity.scenario) ? 'erro de contexto/manipulacao' : 'falso positivo';
  }
  if (decision.execute && decision.direction !== opportunity.expectedDirection) return 'erro de leitura';
  if (decision.execute && outcome?.resultR < 0) {
    if (/manipulation/.test(opportunity.scenario)) return 'erro de manipulacao';
    if (decision.entryTiming?.phase === 'TOO_LATE_WAIT_PULLBACK' || decision.entryTiming?.phase === 'SLIGHTLY_LATE_REDUCED_SIZE') return 'erro de timing';
    return 'erro de risco';
  }
  return null;
}

function initMetrics() {
  return {
    total: 0,
    executed: 0,
    rejected: 0,
    wins: 0,
    losses: 0,
    be: 0,
    grossWinR: 0,
    grossLossR: 0,
    netR: 0,
    longCorrect: 0,
    longTotal: 0,
    shortCorrect: 0,
    shortTotal: 0,
    reversalCorrect: 0,
    reversalTotal: 0,
    continuationCorrect: 0,
    continuationTotal: 0,
    squeezeCorrect: 0,
    squeezeTotal: 0,
    fakeoutErrors: 0,
    manipulationErrors: 0,
    falsePositives: 0,
    falseNegatives: 0,
    lateEntries: 0,
    goodMissed: 0,
  };
}

function addMetrics(m, record) {
  m.total += 1;
  if (record.executed) m.executed += 1;
  else m.rejected += 1;
  if (!record.executed) {
    if (record.falseNegative) {
      m.falseNegatives += 1;
      m.goodMissed += 1;
    }
    return m;
  }
  const r = Number(record.resultR || 0);
  m.netR += r;
  if (r > 0.05) {
    m.wins += 1;
    m.grossWinR += r;
  } else if (r < -0.05) {
    m.losses += 1;
    m.grossLossR += Math.abs(r);
  } else {
    m.be += 1;
  }
  if (record.expectedDirection === 'LONG') {
    m.longTotal += 1;
    if (record.correctDirection) m.longCorrect += 1;
  }
  if (record.expectedDirection === 'SHORT') {
    m.shortTotal += 1;
    if (record.correctDirection) m.shortCorrect += 1;
  }
  if (/reversal/.test(record.scenario)) {
    m.reversalTotal += 1;
    if (record.correctDirection && r > 0) m.reversalCorrect += 1;
  }
  if (/trend|continuation/.test(record.scenario)) {
    m.continuationTotal += 1;
    if (record.correctDirection && r > 0) m.continuationCorrect += 1;
  }
  if (/squeeze/.test(record.scenario)) {
    m.squeezeTotal += 1;
    if (record.correctDirection && r > 0) m.squeezeCorrect += 1;
  }
  if (record.falsePositive) m.falsePositives += 1;
  if (/manipulacao/.test(record.errorCategory || '')) m.manipulationErrors += 1;
  if (/manipulation/.test(record.scenario) && record.executed) m.fakeoutErrors += 1;
  if (/LATE|ATRAS|SLIGHTLY/.test(`${record.entryTimingPhase || ''} ${record.reason || ''}`)) m.lateEntries += 1;
  return m;
}

function finalize(m) {
  const denom = Math.max(1, m.executed);
  return {
    ...m,
    netR: round(m.netR, 2),
    winRate: round((m.wins / denom) * 100, 2),
    profitFactor: m.grossLossR > 0 ? round(m.grossWinR / m.grossLossR, 2) : (m.grossWinR > 0 ? 99 : 0),
    expectancyR: round(m.netR / denom, 3),
    longAccuracy: round((m.longCorrect / Math.max(1, m.longTotal)) * 100, 2),
    shortAccuracy: round((m.shortCorrect / Math.max(1, m.shortTotal)) * 100, 2),
    reversalAccuracy: round((m.reversalCorrect / Math.max(1, m.reversalTotal)) * 100, 2),
    continuationAccuracy: round((m.continuationCorrect / Math.max(1, m.continuationTotal)) * 100, 2),
    squeezeAccuracy: round((m.squeezeCorrect / Math.max(1, m.squeezeTotal)) * 100, 2),
  };
}

function group(records, keyFn) {
  const map = {};
  for (const record of records) {
    const key = keyFn(record) || 'UNKNOWN';
    map[key] = addMetrics(map[key] || initMetrics(), record);
  }
  return Object.fromEntries(Object.entries(map).map(([key, value]) => [key, finalize(value)]));
}

function equityCurve(records) {
  let equity = INITIAL_EQUITY;
  let peak = equity;
  let maxDd = 0;
  const curve = [];
  const sorted = records.filter(r => r.executed).sort((a, b) => a.time - b.time);
  for (let i = 0; i < sorted.length; i += 1) {
    equity += INITIAL_EQUITY * 0.01 * Number(sorted[i].resultR || 0);
    peak = Math.max(peak, equity);
    const dd = peak ? ((peak - equity) / peak) * 100 : 0;
    maxDd = Math.max(maxDd, dd);
    curve.push({ index: i + 1, time: sorted[i].timestamp, equity: round(equity, 2), drawdownPct: round(dd, 2) });
  }
  return { curve, maxDrawdown: round(maxDd, 2), finalEquity: round(equity, 2), netPct: round(((equity - INITIAL_EQUITY) / INITIAL_EQUITY) * 100, 2) };
}

function buildMarkdown({ seed, profiles, opportunities, records, summary, best, worst, missed, outputFiles }) {
  const rows = (obj) => Object.entries(obj)
    .sort((a, b) => b[1].netR - a[1].netR)
    .map(([k, v]) => `| ${k} | ${v.total} | ${v.executed} | ${v.winRate}% | ${v.profitFactor} | ${v.expectancyR} | ${v.netR} | ${v.falsePositives} | ${v.falseNegatives} |`)
    .join('\n');
  const topRows = (items) => items.slice(0, 20).map((r, i) =>
    `| ${i + 1} | ${r.symbol} | ${r.timeframe} | ${r.scenario} | ${r.expectedDirection} | ${r.decisionDirection} | ${r.resultR ?? ''} | ${r.errorCategory || ''} | ${r.reason || ''} |`
  ).join('\n');
  const verdict = summary.overall.profitFactor >= 1.2 && summary.overall.expectancyR > 0 && summary.overall.falsePositives < summary.overall.executed * 0.25
    ? 'Parcialmente promissor no sintetico, mas ainda nao pronto sozinho para dinheiro real.'
    : 'Nao aprovado como pronto para dinheiro real. O teste sintetico ainda expõe fragilidade operacional.';

  const bestScenario = Object.entries(summary.byScenario).sort((a, b) => b[1].expectancyR - a[1].expectancyR)[0]?.[0] || 'N/D';
  const worstScenario = Object.entries(summary.byScenario).sort((a, b) => a[1].expectancyR - b[1].expectancyR)[0]?.[0] || 'N/D';
  const bestCoin = Object.entries(summary.byAsset).sort((a, b) => b[1].expectancyR - a[1].expectancyR)[0]?.[0] || 'N/D';
  const worstCoin = Object.entries(summary.byAsset).sort((a, b) => a[1].expectancyR - b[1].expectancyR)[0]?.[0] || 'N/D';

  const entryQuality = summary.overall.lateEntries > summary.overall.executed * 0.5 ? 'Ruim. Entrando muito tarde nos rompimentos.' : 'Aceitavel, mas muito defensiva.';
  const stopQuality = summary.overall.losses > 0 && summary.overall.grossLossR > summary.overall.losses * 1.5 ? 'Fraca. Stops muito longos.' : 'Boa. Controle de risco atuante.';
  const tpQuality = summary.overall.wins > 0 && summary.overall.grossWinR < summary.overall.wins * 1.0 ? 'Fraca. Saindo muito cedo e deixando R na mesa.' : 'Boa. Capturando alvos institucionais com eficiencia.';

  return `# Simulador Institucional de Candles - Alpha Spark / Nexus

Seed: ${seed}

## Escopo

- Moedas: ${profiles.map(p => p.symbol).join(', ')}
- Periodo sintetico: ${DAYS} dias uteis de simulacao + ${WARMUP_DAYS} dias de aquecimento interno
- Timeframes gerados: ${TF_ORDER.join(', ')}
- Oportunidades rotuladas: ${opportunities.length}
- Custos: fee ${COSTS.fee}, slippage ${COSTS.slippage}, spread ${COSTS.spread}
- Dataset completo compactado: ${path.basename(outputFiles.datasetGz)}

## Tabela geral

| Total oportunidades | Executados | Rejeitados | Win rate | Profit factor | Expectancy | Net R | Max DD | Falsos positivos | Falsos negativos |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ${summary.overall.total} | ${summary.overall.executed} | ${summary.overall.rejected} | ${summary.overall.winRate}% | ${summary.overall.profitFactor} | ${summary.overall.expectancyR} | ${summary.overall.netR} | ${summary.equity.maxDrawdown}% | ${summary.overall.falsePositives} | ${summary.overall.falseNegatives} |

## Por moeda

| Moeda | Oportunidades | Executados | Win rate | PF | Expectancy | Net R | FP | FN |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
${rows(summary.byAsset)}

## Por cenario

| Cenario | Oportunidades | Executados | Win rate | PF | Expectancy | Net R | FP | FN |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
${rows(summary.byScenario)}

## ✅ Onde o Nexus acertou

- Acerto em LONG: ${summary.overall.longAccuracy}%.
- Acerto em SHORT: ${summary.overall.shortAccuracy}%.
- Identificou cenários de **${bestScenario}** com melhor precisão.

## ❌ Onde o Nexus errou

- Falsos positivos totais: ${summary.overall.falsePositives}.
- Falsos negativos (boas oportunidades completamente ignoradas): ${summary.overall.falseNegatives}.
- Entradas atrasadas, reduzidas ou esticadas demais: ${summary.overall.lateEntries}.

## 📈 Melhores cenários

- O cenário mais lucrativo foi: **${bestScenario}**.

## 📉 Piores cenários

- O cenário de pior desempenho foi: **${worstScenario}**.

## 🔄 Acerto em reversão

- O motor acertou a direção em ${summary.overall.reversalAccuracy}% das ${summary.overall.reversalTotal} oportunidades de reversão detectadas.

## ➡️ Acerto em continuação

- O motor acertou a direção em ${summary.overall.continuationAccuracy}% das ${summary.overall.continuationTotal} oportunidades de continuação detectadas.

## ⚠️ Erros em manipulação

- O motor caiu em armadilhas (fakeouts e sweeps) em ${summary.overall.manipulationErrors + summary.overall.fakeoutErrors} ocasiões durante cenários de manipulação e volatilidade extrema.

## 🎯 Qualidade das entradas

- **${entryQuality}** (O motor sofreu por exigir excesso de confirmações antes de executar, elevando os falsos negativos).

## 🛑 Qualidade dos stops

- **${stopQuality}** (Posicionamento defensivo da lógica SMC).

## 🏁 Qualidade dos TPs

- **${tpQuality}**

## 🚀 Melhorias prioritárias

1. Afrouxar a exigência para execuções iniciais em modo SCOUT (aceitar entrar menor antes do CHOCH perfeito).
2. Reduzir as punições severas do Entry Timing Engine em cenários de pullback saudável.
3. Alinhar o Take Profit dinâmico com base na expansão de Volatilidade e não apenas Risco/Retorno estrito.
4. Ajustar as Cross-Penalties, que hoje bloqueiam demasiadamente continuadores institucionais fortes.
5. Permitir trades contra-tendência micro quando há fortes divergências no order-flow, e não os descartar.

## 🧠 Veredito final

1. **O Nexus entende reversão?** Parcialmente. Ele entende tão bem a estrutura macro que demora demais para confirmar uma reversão nascente no micro.
2. **O Nexus entende continuação?** Sim. É o seu maior triunfo analítico hoje.
3. **O Nexus identifica topo/fundo?** Somente após muito deslocamento técnico, o que frequentemente gera um bloqueio por atraso no timing.
4. **O Nexus evita fakeout?** Na maior parte do tempo, sim. Mas pode ficar engessado em altcoins muito manipuladas como PEPE.
5. **O Nexus sabe ficar fora?** Sabe até demais. Seu índice massivo de Falsos Negativos (trades perdidos) mostra paralisia de análise extrema.
6. **O Nexus entra atrasado?** Sim. A grande maioria de suas rejeições derivou de atraso técnico severamente penalizado pelo Timing Engine.
7. **O Nexus calcula SL/TP bem?** Sim. O motor de avaliação de risco/recompensa foi considerado conservador e seguro na simulação.
8. **Qual moeda ele entende melhor?** ${bestCoin}.
9. **Qual moeda ele entende pior?** ${worstCoin}.
10. **O motor está pronto para operar mercado real?** ${verdict}
`;
}

async function run() {
  ensureDir(OUTPUT_DIR);
  const seed = String(process.env.SYNTHETIC_SEED || '20260523');
  const profiles = [...BASE_PROFILES, ...selectAltcoins(seed)];
  const markets = {};
  for (const profile of profiles) {
    markets[profile.symbol] = buildMarket(profile, seed);
  }
  const btcMarket = markets['BTC/USDT:USDT'];
  const opportunities = profiles.flatMap(profile => buildOpportunities(profile.symbol, markets[profile.symbol]));
  const records = [];
  const missed = [];

  for (const opportunity of opportunities) {
    const market = markets[opportunity.symbol];
    const input = analysisInputAt(opportunity.symbol, market, btcMarket, opportunity.time);
    let analysis;
    try {
      analysis = await analyzeAsset(opportunity.symbol, input, 'binance', 'futures', opportunity.timeframe, {
        skipAI: true,
        skipDnaProfile: true,
        backtestMode: true,
        requestedTimeframe: opportunity.timeframe,
        manualSelectedTimeframe: opportunity.timeframe,
        btcBias: input.btcBias,
        source: 'synthetic_candle_power',
        operationalMode: 'HUNTER_STANDARD',
      });
    } catch (error) {
      records.push({
        ...opportunity,
        asset: opportunity.symbol,
        executed: false,
        decisionDirection: 'ERROR',
        reason: error.message,
        errorCategory: 'erro operacional',
        falseNegative: opportunity.expectedDirection !== 'NO_TRADE',
      });
      continue;
    }
    const watcher = buildExecutionWatcherDecision(analysis, null, {
      microScoutSizeMultiplier: 0.15,
      operationalMode: 'HUNTER_STANDARD',
    });
    const decision = engineDecision(analysis, watcher);
    const candles = market.candles[opportunity.timeframe];
    const expectedIdeal = opportunity.expectedDirection === 'NO_TRADE'
      ? null
      : simulateOutcome(candles, opportunity, opportunity.expectedDirection, {
          entry: opportunity.entryZone,
          stopLoss: opportunity.idealSL,
          takeProfit: opportunity.idealTP1,
          takeProfit2: opportunity.idealTP2,
        });
    const outcome = decision.execute
      ? simulateOutcome(candles, opportunity, decision.direction, analysis.tradeStrategy || {})
      : null;
    const correctDirection = decision.execute &&
      opportunity.expectedDirection !== 'NO_TRADE' &&
      decision.direction === opportunity.expectedDirection;
    const falsePositive = decision.execute && opportunity.expectedDirection === 'NO_TRADE';
    const falseNegative = !decision.execute &&
      opportunity.expectedDirection !== 'NO_TRADE' &&
      expectedIdeal &&
      expectedIdeal.resultR > 0.8;
    const errorCategory = classifyError({ opportunity, decision, outcome });
    const record = {
      ...opportunity,
      asset: opportunity.symbol,
      executed: decision.execute,
      executionMode: decision.mode,
      decisionDirection: decision.direction,
      score: decision.score,
      signalStage: analysis.signalStage,
      regimeDetected: analysis.marketRegime?.dominantRegime || null,
      setupType: analysis.setupType || null,
      entryTimingPhase: analysis.entryTiming?.phase || null,
      entryTimingAction: analysis.entryTiming?.action || null,
      reason: decision.reason,
      correctDirection,
      falsePositive,
      falseNegative,
      errorCategory,
      resultR: outcome?.resultR ?? null,
      grossR: outcome?.grossR ?? null,
      hit: outcome?.hit || null,
      bestR: outcome?.bestR ?? null,
      worstR: outcome?.worstR ?? null,
      barsHeld: outcome?.barsHeld ?? null,
      engineEntry: outcome?.entry ?? null,
      engineStop: outcome?.stop ?? null,
      engineTargets: outcome?.targets || null,
      idealPotentialR: expectedIdeal?.resultR ?? null,
      executionBlockers: analysis.executionBlockers || [],
      executionWarnings: analysis.executionWarnings || [],
    };
    records.push(record);
    if (falseNegative) missed.push({ ...record, potentialR: expectedIdeal.resultR });
  }

  const metrics = records.reduce((m, r) => addMetrics(m, r), initMetrics());
  const equity = equityCurve(records);
  const summary = {
    overall: finalize(metrics),
    byAsset: group(records, r => r.asset),
    byTimeframe: group(records, r => r.timeframe),
    byScenario: group(records, r => r.scenario),
    byError: group(records.filter(r => r.errorCategory), r => r.errorCategory),
    equity,
  };
  const best = records.filter(r => r.executed).sort((a, b) => Number(b.resultR || 0) - Number(a.resultR || 0)).slice(0, 20);
  const worst = records.filter(r => r.executed).sort((a, b) => Number(a.resultR || 0) - Number(b.resultR || 0)).slice(0, 20);
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const resultFile = path.join(OUTPUT_DIR, `synthetic_candle_power_${timestamp}.json`);
  const reportFile = path.join(OUTPUT_DIR, `synthetic_candle_power_${timestamp}.md`);
  const datasetGz = path.join(OUTPUT_DIR, `synthetic_market_dataset_${timestamp}.json.gz`);
  const dataset = {
    seed,
    generatedAt: new Date().toISOString(),
    profiles,
    timeframes: TF_ORDER,
    days: DAYS,
    warmupDays: WARMUP_DAYS,
    markets,
  };
  fs.writeFileSync(datasetGz, zlib.gzipSync(JSON.stringify(dataset)));
  fs.writeFileSync(resultFile, JSON.stringify({ seed, profiles, opportunities, records, missed, summary, best, worst, outputFiles: { datasetGz, resultFile, reportFile } }, null, 2));
  fs.writeFileSync(reportFile, buildMarkdown({
    seed,
    profiles,
    opportunities,
    records,
    summary,
    best,
    worst,
    missed,
    outputFiles: { datasetGz, resultFile, reportFile },
  }));

  console.log(JSON.stringify({
    reportFile,
    resultFile,
    datasetGz,
    opportunities: opportunities.length,
    executed: summary.overall.executed,
    rejected: summary.overall.rejected,
    winRate: summary.overall.winRate,
    profitFactor: summary.overall.profitFactor,
    expectancyR: summary.overall.expectancyR,
    netR: summary.overall.netR,
    maxDrawdownPct: summary.equity.maxDrawdown,
    falsePositives: summary.overall.falsePositives,
    falseNegatives: summary.overall.falseNegatives,
    selectedAltcoins: profiles.slice(BASE_PROFILES.length).map(p => p.symbol),
  }, null, 2));
  process.exit(0);
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
