import { AUDIT_REGIMES } from './auditTaxonomy.js';

const TF_MINUTES = Object.freeze({ '5m': 5, '15m': 15, '1h': 60, '4h': 240, '1d': 1440 });

function mulberry32(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  const u = Math.max(random(), 1e-12);
  const v = Math.max(random(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function regimeParameters(regime) {
  const base = {
    drift: 0,
    volatility: 0.0018,
    volumeMultiplier: 1,
    meanReversion: 0,
    squeeze: false,
    shock: null,
    retest: null,
    sweep: null,
    label: regime
  };
  const profiles = {
    STRONG_UPTREND: { drift: 0.0011, volatility: 0.0022, volumeMultiplier: 1.35 },
    STRONG_DOWNTREND: { drift: -0.0011, volatility: 0.0022, volumeMultiplier: 1.35 },
    TREND_CONTINUATION: { drift: 0.00065, volatility: 0.0018, volumeMultiplier: 1.2, retest: 'healthy' },
    TOP_REVERSAL: { drift: 0.0007, volatility: 0.0022, volumeMultiplier: 1.25, shock: 'top_reversal' },
    BOTTOM_REVERSAL: { drift: -0.0007, volatility: 0.0022, volumeMultiplier: 1.25, shock: 'bottom_reversal' },
    CLEAN_RANGE: { drift: 0, volatility: 0.0011, volumeMultiplier: 0.85, meanReversion: 0.16 },
    DIRTY_CHOP: { drift: 0, volatility: 0.0032, volumeMultiplier: 0.95, meanReversion: 0.28 },
    TRUE_BREAKOUT: { drift: 0, volatility: 0.0011, volumeMultiplier: 1, squeeze: true, shock: 'breakout' },
    BULL_TRAP: { drift: 0, volatility: 0.0015, volumeMultiplier: 1.15, shock: 'bull_trap' },
    BEAR_TRAP: { drift: 0, volatility: 0.0015, volumeMultiplier: 1.15, shock: 'bear_trap' },
    SQUEEZE: { drift: 0, volatility: 0.00075, volumeMultiplier: 0.7, squeeze: true, shock: 'late_expansion' },
    PUMP: { drift: 0.00025, volatility: 0.003, volumeMultiplier: 1.6, shock: 'pump' },
    DUMP: { drift: -0.00025, volatility: 0.003, volumeMultiplier: 1.6, shock: 'dump' },
    WEAK_MOVE_LOW_VOLUME: { drift: 0.00035, volatility: 0.0011, volumeMultiplier: 0.45 },
    STRONG_MOVE_HIGH_VOLUME: { drift: 0.0008, volatility: 0.002, volumeMultiplier: 1.8 },
    PERFECT_RETEST: { drift: 0.00055, volatility: 0.0016, volumeMultiplier: 1.25, shock: 'breakout', retest: 'perfect' },
    FAILED_RETEST: { drift: 0.00045, volatility: 0.002, volumeMultiplier: 1.15, shock: 'breakout', retest: 'failed' },
    INSTITUTIONAL_ABSORPTION: { drift: -0.0002, volatility: 0.0022, volumeMultiplier: 1.8, shock: 'absorption' },
    TREND_EXHAUSTION: { drift: 0.00075, volatility: 0.0024, volumeMultiplier: 1.3, shock: 'exhaustion' },
    LIQUIDITY_SWEEP_REVERSAL: { drift: -0.00025, volatility: 0.002, volumeMultiplier: 1.45, sweep: 'down_then_reverse' }
  };
  return { ...base, ...(profiles[regime] || {}) };
}

function phaseEffect(profile, progress) {
  let drift = profile.drift;
  let volatility = profile.volatility;
  let volume = profile.volumeMultiplier;
  let forcedReturn = 0;
  let wickBias = 0;

  if (profile.squeeze && progress < 0.65) {
    volatility *= 0.35;
    volume *= 0.55;
  }

  switch (profile.shock) {
    case 'breakout':
      if (progress >= 0.65 && progress < 0.72) {
        forcedReturn += 0.008;
        volatility *= 1.8;
        volume *= 2.4;
      } else if (progress >= 0.72) drift = Math.max(drift, 0.00075);
      break;
    case 'late_expansion':
      if (progress >= 0.82) {
        forcedReturn += 0.006;
        volatility *= 2.2;
        volume *= 2.8;
      }
      break;
    case 'bull_trap':
      if (progress >= 0.58 && progress < 0.64) {
        forcedReturn += 0.009;
        volume *= 2.1;
      } else if (progress >= 0.64) {
        drift = -0.00125;
        forcedReturn -= 0.002;
        wickBias = 1;
      }
      break;
    case 'bear_trap':
      if (progress >= 0.58 && progress < 0.64) {
        forcedReturn -= 0.009;
        volume *= 2.1;
      } else if (progress >= 0.64) {
        drift = 0.00125;
        forcedReturn += 0.002;
        wickBias = -1;
      }
      break;
    case 'pump':
      if (progress >= 0.55 && progress < 0.7) {
        forcedReturn += 0.012;
        volume *= 3;
      }
      break;
    case 'dump':
      if (progress >= 0.55 && progress < 0.7) {
        forcedReturn -= 0.012;
        volume *= 3;
      }
      break;
    case 'top_reversal':
      drift = progress < 0.55 ? Math.abs(profile.drift) : -Math.abs(profile.drift) * 1.45;
      if (progress >= 0.52 && progress < 0.6) wickBias = 1;
      break;
    case 'bottom_reversal':
      drift = progress < 0.55 ? -Math.abs(profile.drift) : Math.abs(profile.drift) * 1.45;
      if (progress >= 0.52 && progress < 0.6) wickBias = -1;
      break;
    case 'absorption':
      if (progress >= 0.45 && progress < 0.68) {
        drift = -0.0001;
        volume *= 2.8;
        wickBias = -1;
      } else if (progress >= 0.68) drift = 0.001;
      break;
    case 'exhaustion':
      if (progress > 0.65) {
        drift *= Math.max(0.05, 1 - (progress - 0.65) * 3);
        volatility *= 1.6;
        volume *= 0.75;
        wickBias = 1;
      }
      break;
    default:
      break;
  }

  if (profile.retest === 'perfect' && progress >= 0.72 && progress < 0.79) {
    forcedReturn -= 0.0035;
    drift = -0.0004;
    volume *= 0.65;
  } else if (profile.retest === 'perfect' && progress >= 0.79) {
    drift = 0.001;
    volume *= 1.5;
  }
  if (profile.retest === 'failed' && progress >= 0.72) {
    drift = -0.001;
    forcedReturn -= 0.0015;
    volume *= 1.6;
  }
  if (profile.sweep === 'down_then_reverse' && progress >= 0.55 && progress < 0.6) {
    forcedReturn -= 0.012;
    wickBias = -1;
    volume *= 2.5;
  } else if (profile.sweep === 'down_then_reverse' && progress >= 0.6) {
    drift = 0.00125;
  }

  return { drift, volatility, volume, forcedReturn, wickBias };
}

export function generateSyntheticRegimeScenario({
  regime,
  seed = 1,
  startTime = Date.UTC(2026, 0, 1),
  candles = 9000,
  basePrice = 100,
  baseVolume = 1000
} = {}) {
  if (!AUDIT_REGIMES.includes(regime)) throw new Error(`SYNTHETIC_REGIME_INVALID:${regime}`);
  if (!Number.isInteger(candles) || candles < 600) throw new Error('SYNTHETIC_CANDLE_COUNT_TOO_SMALL');
  const random = mulberry32(Number(seed) || 1);
  const profile = regimeParameters(regime);
  const output = [];
  let close = Number(basePrice) || 100;
  const anchor = close;

  for (let index = 0; index < candles; index += 1) {
    const progress = index / Math.max(candles - 1, 1);
    const phase = phaseEffect(profile, progress);
    const meanReversion = profile.meanReversion > 0
      ? ((anchor - close) / Math.max(anchor, 1)) * profile.meanReversion
      : 0;
    const randomReturn = gaussian(random) * phase.volatility;
    const returnPct = clamp(phase.drift + meanReversion + randomReturn + phase.forcedReturn, -0.18, 0.18);
    const open = close;
    close = Math.max(0.0000001, open * (1 + returnPct));
    const body = Math.abs(close - open);
    const naturalRange = Math.max(open * phase.volatility * (0.7 + random()), body * 1.05, open * 0.00015);
    let high = Math.max(open, close) + naturalRange * (0.35 + random() * 0.65);
    let low = Math.min(open, close) - naturalRange * (0.35 + random() * 0.65);
    if (phase.wickBias > 0) high += naturalRange * 2.5;
    if (phase.wickBias < 0) low -= naturalRange * 2.5;
    low = Math.max(0.00000001, low);
    const volumeNoise = 0.75 + random() * 0.55;
    const volume = Math.max(1, baseVolume * phase.volume * volumeNoise * (1 + Math.min(5, Math.abs(returnPct) / Math.max(profile.volatility, 1e-6))));
    output.push({
      time: startTime + index * 5 * 60 * 1000,
      open,
      high,
      low,
      close,
      volume,
      synthetic: true,
      regime,
      seed
    });
  }

  return {
    schema: 'andros-synthetic-regime-v1',
    regime,
    seed,
    timeframe: '5m',
    candles: output,
    groundTruth: {
      regime,
      expectedDirection: ['STRONG_UPTREND', 'TRUE_BREAKOUT', 'PUMP', 'STRONG_MOVE_HIGH_VOLUME', 'PERFECT_RETEST', 'BOTTOM_REVERSAL', 'LIQUIDITY_SWEEP_REVERSAL'].includes(regime)
        ? 'LONG'
        : ['STRONG_DOWNTREND', 'DUMP', 'TOP_REVERSAL', 'FAILED_RETEST'].includes(regime)
          ? 'SHORT'
          : 'CONTEXT_DEPENDENT',
      shouldTrade: !['CLEAN_RANGE', 'DIRTY_CHOP', 'WEAK_MOVE_LOW_VOLUME'].includes(regime),
      trap: ['BULL_TRAP', 'BEAR_TRAP'].includes(regime),
      requiresRetest: ['TRUE_BREAKOUT', 'PERFECT_RETEST', 'FAILED_RETEST'].includes(regime)
    }
  };
}

export function aggregateCandles(candles = [], targetTimeframe = '15m') {
  const targetMinutes = TF_MINUTES[targetTimeframe];
  if (!targetMinutes || targetMinutes < 5 || targetMinutes % 5 !== 0) {
    throw new Error(`AGGREGATION_TIMEFRAME_INVALID:${targetTimeframe}`);
  }
  const bucketMs = targetMinutes * 60 * 1000;
  const buckets = new Map();
  for (const candle of candles) {
    const timestamp = Number(candle.time ?? candle.timestamp ?? candle.openTime);
    if (!Number.isFinite(timestamp)) continue;
    const key = Math.floor(timestamp / bucketMs) * bucketMs;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(candle);
  }
  return [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([time, rows]) => ({
    time,
    open: Number(rows[0].open),
    high: Math.max(...rows.map(row => Number(row.high))),
    low: Math.min(...rows.map(row => Number(row.low))),
    close: Number(rows[rows.length - 1].close),
    volume: rows.reduce((sum, row) => sum + Number(row.volume || 0), 0),
    synthetic: true,
    regime: rows[rows.length - 1].regime,
    seed: rows[rows.length - 1].seed
  }));
}

export function buildSyntheticMultiTimeframeInput(scenario) {
  const candles5m = scenario?.candles || [];
  const last = candles5m[candles5m.length - 1];
  return {
    ticker: {
      lastPrice: Number(last?.close || 0),
      priceChangePercent: candles5m.length > 1
        ? ((Number(last.close) - Number(candles5m[0].close)) / Number(candles5m[0].close)) * 100
        : 0,
      quoteVolume: candles5m.slice(-288).reduce((sum, candle) => sum + Number(candle.volume || 0) * Number(candle.close || 0), 0)
    },
    klines5m: candles5m,
    klines15m: aggregateCandles(candles5m, '15m'),
    klines1h: aggregateCandles(candles5m, '1h'),
    klines4h: aggregateCandles(candles5m, '4h'),
    klines1d: aggregateCandles(candles5m, '1d'),
    klines1w: [],
    derivatives: {
      available: false,
      source: 'DISABLED_FOR_SYNTHETIC_AUDIT',
      synthetic: false,
      fundingRate: null,
      openInterest: null,
      openInterestUsd: null,
      oiHistory: [],
      oiChangePct: null,
      orderFlow: { available: false, source: 'DISABLED_FOR_SYNTHETIC_AUDIT' }
    }
  };
}
