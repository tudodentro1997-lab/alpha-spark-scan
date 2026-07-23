const TF_MULTIPLIER = Object.freeze({ '5m': 1, '15m': 3, '1h': 12, '4h': 48 });

export const CONTROLLED_CHART_PATTERNS = Object.freeze([
  'HEAD_AND_SHOULDERS',
  'INVERSE_HEAD_AND_SHOULDERS',
  'DOUBLE_TOP',
  'DOUBLE_BOTTOM',
  'ASCENDING_TRIANGLE',
  'DESCENDING_TRIANGLE',
  'SYMMETRICAL_TRIANGLE',
  'RISING_WEDGE',
  'FALLING_WEDGE',
  'BULL_FLAG',
  'BEAR_FLAG',
  'RECTANGLE_BREAKOUT_UP',
  'RECTANGLE_BREAKOUT_DOWN',
  'ASCENDING_CHANNEL',
  'DESCENDING_CHANNEL',
  'CUP_AND_HANDLE',
  'ROUNDED_BOTTOM',
  'DIAMOND_TOP',
  'DIAMOND_BOTTOM',
  'TRUE_BREAKOUT_UP',
  'TRUE_BREAKOUT_DOWN',
  'FAKE_BREAKOUT_UP',
  'FAKE_BREAKOUT_DOWN'
]);

export const CONTROLLED_CANDLESTICKS = Object.freeze([
  'BULLISH_ENGULFING',
  'BEARISH_ENGULFING',
  'HAMMER',
  'SHOOTING_STAR',
  'DOJI',
  'MORNING_STAR',
  'EVENING_STAR',
  'BULLISH_MARUBOZU',
  'BEARISH_MARUBOZU',
  'BULLISH_PIN_BAR',
  'BEARISH_PIN_BAR',
  'INSIDE_BAR',
  'TWEEZER_TOP',
  'TWEEZER_BOTTOM',
  'THREE_WHITE_SOLDIERS',
  'THREE_BLACK_CROWS'
]);

export const PATTERN_ALIASES = Object.freeze({
  HEAD_AND_SHOULDERS: ['HEAD & SHOULDERS (OCO)', 'HEAD AND SHOULDERS', 'OCO'],
  INVERSE_HEAD_AND_SHOULDERS: ['INVERSE HEAD & SHOULDERS (OCOI)', 'INVERSE HEAD AND SHOULDERS', 'OCOI'],
  DOUBLE_TOP: ['DOUBLE TOP'],
  DOUBLE_BOTTOM: ['DOUBLE BOTTOM'],
  ASCENDING_TRIANGLE: ['ASCENDING TRIANGLE'],
  DESCENDING_TRIANGLE: ['DESCENDING TRIANGLE'],
  SYMMETRICAL_TRIANGLE: ['SYMMETRICAL TRIANGLE', 'SYMMETRIC TRIANGLE'],
  RISING_WEDGE: ['RISING WEDGE', 'CUNHA ASCENDENTE'],
  FALLING_WEDGE: ['FALLING WEDGE', 'CUNHA DESCENDENTE'],
  BULL_FLAG: ['BULL FLAG', 'BANDEIRA DE ALTA'],
  BEAR_FLAG: ['BEAR FLAG', 'BANDEIRA DE BAIXA'],
  RECTANGLE_BREAKOUT_UP: ['RECTANGLE BREAKOUT UP', 'BULLISH RECTANGLE'],
  RECTANGLE_BREAKOUT_DOWN: ['RECTANGLE BREAKOUT DOWN', 'BEARISH RECTANGLE'],
  ASCENDING_CHANNEL: ['ASCENDING CHANNEL', 'RISING CHANNEL', 'CANAL DE ALTA'],
  DESCENDING_CHANNEL: ['DESCENDING CHANNEL', 'FALLING CHANNEL', 'CANAL DE BAIXA'],
  CUP_AND_HANDLE: ['CUP AND HANDLE', 'XICARA E ALCA'],
  ROUNDED_BOTTOM: ['ROUNDED BOTTOM', 'FUNDO ARREDONDADO'],
  DIAMOND_TOP: ['DIAMOND TOP'],
  DIAMOND_BOTTOM: ['DIAMOND BOTTOM'],
  TRUE_BREAKOUT_UP: ['BREAKOUT UP', 'RECTANGLE BREAKOUT UP'],
  TRUE_BREAKOUT_DOWN: ['BREAKOUT DOWN', 'RECTANGLE BREAKOUT DOWN'],
  FAKE_BREAKOUT_UP: ['FAKE BREAKOUT', 'BULL TRAP'],
  FAKE_BREAKOUT_DOWN: ['FAKE BREAKOUT', 'BEAR TRAP']
});

export const CANDLESTICK_ALIASES = Object.freeze({
  BULLISH_ENGULFING: ['BULLISH ENGULFING', 'ENGOLFO DE ALTA'],
  BEARISH_ENGULFING: ['BEARISH ENGULFING', 'ENGOLFO DE BAIXA'],
  HAMMER: ['HAMMER', 'MARTELO'],
  SHOOTING_STAR: ['SHOOTING STAR'],
  DOJI: ['DOJI'],
  MORNING_STAR: ['MORNING STAR'],
  EVENING_STAR: ['EVENING STAR'],
  BULLISH_MARUBOZU: ['BULLISH MARUBOZU', 'MARUBOZU'],
  BEARISH_MARUBOZU: ['BEARISH MARUBOZU', 'MARUBOZU'],
  BULLISH_PIN_BAR: ['BULLISH PIN BAR', 'PIN BAR'],
  BEARISH_PIN_BAR: ['BEARISH PIN BAR', 'PIN BAR'],
  INSIDE_BAR: ['INSIDE BAR'],
  TWEEZER_TOP: ['TWEEZER TOP'],
  TWEEZER_BOTTOM: ['TWEEZER BOTTOM'],
  THREE_WHITE_SOLDIERS: ['THREE WHITE SOLDIERS'],
  THREE_BLACK_CROWS: ['THREE BLACK CROWS']
});

function seeded(seed) {
  let state = Number(seed) >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function interpolateAnchors(length, anchors, noise = 0, seed = 1) {
  const random = seeded(seed);
  const sorted = [...anchors].sort((a, b) => a[0] - b[0]);
  const closes = new Array(length).fill(sorted[0][1]);
  for (let segment = 0; segment < sorted.length - 1; segment += 1) {
    const [startIndex, startPrice] = sorted[segment];
    const [endIndex, endPrice] = sorted[segment + 1];
    for (let index = startIndex; index <= endIndex && index < length; index += 1) {
      const progress = (index - startIndex) / Math.max(1, endIndex - startIndex);
      const base = startPrice + (endPrice - startPrice) * progress;
      closes[index] = base * (1 + (random() - 0.5) * noise);
    }
  }
  for (let index = 1; index < length; index += 1) {
    if (!Number.isFinite(closes[index])) closes[index] = closes[index - 1];
  }
  return closes;
}

function oscillating(length, centerFn, amplitudeFn, cycles = 8, seed = 1) {
  const random = seeded(seed);
  return Array.from({ length }, (_, index) => {
    const phase = index / Math.max(1, length - 1);
    const center = centerFn(phase, index);
    const amplitude = amplitudeFn(phase, index);
    return center + Math.sin(phase * Math.PI * 2 * cycles) * amplitude + (random() - 0.5) * amplitude * 0.08;
  });
}

function candlesFromCloses(closes, { startTime = Date.UTC(2026, 0, 1), timeframeMinutes = 15, volumeBase = 1000, breakoutVolumeAt = null, seed = 1 } = {}) {
  const random = seeded(seed);
  return closes.map((close, index) => {
    const open = index === 0 ? close : closes[index - 1];
    const body = Math.abs(close - open);
    const range = Math.max(close * 0.0012, body * 1.4);
    const high = Math.max(open, close) + range * (0.35 + random() * 0.35);
    const low = Math.max(0.000001, Math.min(open, close) - range * (0.35 + random() * 0.35));
    const volumeMultiplier = breakoutVolumeAt != null && index >= breakoutVolumeAt ? 2.2 : 0.85 + random() * 0.3;
    return {
      time: startTime + index * timeframeMinutes * 60 * 1000,
      open,
      high,
      low,
      close,
      volume: volumeBase * volumeMultiplier,
      controlled: true
    };
  });
}

function chartCloses(pattern, length = 180, seed = 1) {
  const start = 100;
  const breakoutIndex = length - 12;
  switch (pattern) {
    case 'HEAD_AND_SHOULDERS':
      return interpolateAnchors(length, [[0, 90], [45, 100], [75, 110], [92, 102], [112, 118], [130, 102], [148, 110], [160, 102], [179, 94]], 0.002, seed);
    case 'INVERSE_HEAD_AND_SHOULDERS':
      return interpolateAnchors(length, [[0, 110], [45, 100], [75, 90], [92, 98], [112, 82], [130, 98], [148, 90], [160, 98], [179, 106]], 0.002, seed);
    case 'DOUBLE_TOP':
      return interpolateAnchors(length, [[0, 92], [65, 101], [95, 112], [118, 103], [145, 111.5], [160, 103], [179, 96]], 0.002, seed);
    case 'DOUBLE_BOTTOM':
      return interpolateAnchors(length, [[0, 108], [65, 99], [95, 88], [118, 97], [145, 88.5], [160, 97], [179, 104]], 0.002, seed);
    case 'ASCENDING_TRIANGLE': {
      const closes = oscillating(length, phase => 98 + phase * 9, phase => 7 * (1 - phase) + 0.8, 7, seed).map(value => Math.min(value, 110));
      for (let i = breakoutIndex; i < length; i += 1) closes[i] = 111 + (i - breakoutIndex) * 0.65;
      return closes;
    }
    case 'DESCENDING_TRIANGLE': {
      const closes = oscillating(length, phase => 102 - phase * 9, phase => 7 * (1 - phase) + 0.8, 7, seed).map(value => Math.max(value, 90));
      for (let i = breakoutIndex; i < length; i += 1) closes[i] = 89 - (i - breakoutIndex) * 0.65;
      return closes;
    }
    case 'SYMMETRICAL_TRIANGLE': {
      const closes = oscillating(length, () => 100, phase => 11 * (1 - phase) + 0.6, 8, seed);
      for (let i = breakoutIndex; i < length; i += 1) closes[i] = 101 + (i - breakoutIndex) * 0.7;
      return closes;
    }
    case 'RISING_WEDGE': {
      const closes = oscillating(length, phase => 90 + phase * 18, phase => 7 * (1 - phase) + 0.7, 7, seed);
      for (let i = breakoutIndex; i < length; i += 1) closes[i] = 105 - (i - breakoutIndex) * 0.9;
      return closes;
    }
    case 'FALLING_WEDGE': {
      const closes = oscillating(length, phase => 110 - phase * 18, phase => 7 * (1 - phase) + 0.7, 7, seed);
      for (let i = breakoutIndex; i < length; i += 1) closes[i] = 95 + (i - breakoutIndex) * 0.9;
      return closes;
    }
    case 'BULL_FLAG':
      return interpolateAnchors(length, [[0, 90], [85, 94], [108, 116], [155, 108], [166, 110], [179, 122]], 0.0025, seed);
    case 'BEAR_FLAG':
      return interpolateAnchors(length, [[0, 110], [85, 106], [108, 84], [155, 92], [166, 90], [179, 78]], 0.0025, seed);
    case 'RECTANGLE_BREAKOUT_UP': {
      const closes = oscillating(length, () => 100, () => 5, 10, seed);
      for (let i = breakoutIndex; i < length; i += 1) closes[i] = 106 + (i - breakoutIndex) * 0.5;
      return closes;
    }
    case 'RECTANGLE_BREAKOUT_DOWN': {
      const closes = oscillating(length, () => 100, () => 5, 10, seed);
      for (let i = breakoutIndex; i < length; i += 1) closes[i] = 94 - (i - breakoutIndex) * 0.5;
      return closes;
    }
    case 'ASCENDING_CHANNEL':
      return oscillating(length, phase => 88 + phase * 25, () => 3.5, 8, seed);
    case 'DESCENDING_CHANNEL':
      return oscillating(length, phase => 112 - phase * 25, () => 3.5, 8, seed);
    case 'CUP_AND_HANDLE': {
      const closes = Array.from({ length }, (_, index) => {
        const x = index / (length - 1);
        if (x < 0.78) {
          const u = (x / 0.78 - 0.5) * 2;
          return 112 - 20 * (1 - u * u);
        }
        if (x < 0.92) return 111 - Math.sin((x - 0.78) / 0.14 * Math.PI) * 5;
        return 112 + (x - 0.92) * 100;
      });
      return closes;
    }
    case 'ROUNDED_BOTTOM':
      return Array.from({ length }, (_, index) => {
        const x = index / (length - 1);
        return 112 - 24 * (1 - ((x - 0.5) * 2) ** 2);
      });
    case 'DIAMOND_TOP':
      return oscillating(length, phase => 100 + Math.sin(phase * Math.PI) * 8, phase => phase < 0.5 ? phase * 18 : (1 - phase) * 18, 7, seed).map((value, index) => index >= breakoutIndex ? value - (index - breakoutIndex) * 1.1 : value);
    case 'DIAMOND_BOTTOM':
      return oscillating(length, phase => 100 - Math.sin(phase * Math.PI) * 8, phase => phase < 0.5 ? phase * 18 : (1 - phase) * 18, 7, seed).map((value, index) => index >= breakoutIndex ? value + (index - breakoutIndex) * 1.1 : value);
    case 'TRUE_BREAKOUT_UP': {
      const closes = oscillating(length, () => 100, () => 3, 9, seed);
      for (let i = breakoutIndex; i < length; i += 1) closes[i] = 104 + (i - breakoutIndex) * 0.75;
      return closes;
    }
    case 'TRUE_BREAKOUT_DOWN': {
      const closes = oscillating(length, () => 100, () => 3, 9, seed);
      for (let i = breakoutIndex; i < length; i += 1) closes[i] = 96 - (i - breakoutIndex) * 0.75;
      return closes;
    }
    case 'FAKE_BREAKOUT_UP': {
      const closes = oscillating(length, () => 100, () => 3, 9, seed);
      closes[breakoutIndex] = 106;
      closes[breakoutIndex + 1] = 105;
      for (let i = breakoutIndex + 2; i < length; i += 1) closes[i] = 101 - (i - breakoutIndex - 2) * 0.55;
      return closes;
    }
    case 'FAKE_BREAKOUT_DOWN': {
      const closes = oscillating(length, () => 100, () => 3, 9, seed);
      closes[breakoutIndex] = 94;
      closes[breakoutIndex + 1] = 95;
      for (let i = breakoutIndex + 2; i < length; i += 1) closes[i] = 99 + (i - breakoutIndex - 2) * 0.55;
      return closes;
    }
    default:
      throw new Error(`CONTROLLED_CHART_PATTERN_INVALID:${pattern}`);
  }
}

function baseCandles(length = 140, seed = 1, bearishContext = false) {
  const closes = interpolateAnchors(length, bearishContext ? [[0, 112], [length - 1, 94]] : [[0, 88], [length - 1, 106]], 0.002, seed);
  return candlesFromCloses(closes, { timeframeMinutes: 15, seed });
}

function replaceLast(candles, templates) {
  const start = candles.length - templates.length;
  const previousClose = start > 0 ? candles[start - 1].close : templates[0].open;
  return candles.map((candle, index) => {
    if (index < start) return candle;
    const template = templates[index - start];
    const shift = previousClose - templates[0].open;
    return {
      ...candle,
      open: template.open + shift,
      high: template.high + shift,
      low: template.low + shift,
      close: template.close + shift,
      volume: template.volume || 1800
    };
  });
}

function candlestickTemplates(name) {
  switch (name) {
    case 'BULLISH_ENGULFING': return [{ open: 102, high: 103, low: 98, close: 99 }, { open: 98.5, high: 104.5, low: 98, close: 104 }];
    case 'BEARISH_ENGULFING': return [{ open: 98, high: 102, low: 97, close: 101 }, { open: 101.5, high: 102, low: 96, close: 97 }];
    case 'HAMMER': return [{ open: 101, high: 102, low: 94, close: 101.6 }];
    case 'SHOOTING_STAR': return [{ open: 100, high: 108, low: 99, close: 99.5 }];
    case 'DOJI': return [{ open: 100, high: 103, low: 97, close: 100.05 }];
    case 'MORNING_STAR': return [{ open: 104, high: 105, low: 98, close: 99 }, { open: 98.5, high: 99.3, low: 97.8, close: 98.7 }, { open: 99, high: 105, low: 98.8, close: 104.5 }];
    case 'EVENING_STAR': return [{ open: 98, high: 105, low: 97.5, close: 104 }, { open: 104.5, high: 105.2, low: 103.8, close: 104.3 }, { open: 104, high: 104.2, low: 97.5, close: 98 }];
    case 'BULLISH_MARUBOZU': return [{ open: 96, high: 104.1, low: 95.9, close: 104 }];
    case 'BEARISH_MARUBOZU': return [{ open: 104, high: 104.1, low: 95.9, close: 96 }];
    case 'BULLISH_PIN_BAR': return [{ open: 100.5, high: 101.5, low: 94, close: 101 }];
    case 'BEARISH_PIN_BAR': return [{ open: 99.5, high: 106, low: 98.5, close: 99 }];
    case 'INSIDE_BAR': return [{ open: 98, high: 105, low: 95, close: 102 }, { open: 101, high: 103, low: 98, close: 100 }];
    case 'TWEEZER_TOP': return [{ open: 98, high: 105, low: 97, close: 103 }, { open: 103, high: 105.05, low: 98, close: 99 }];
    case 'TWEEZER_BOTTOM': return [{ open: 103, high: 104, low: 96, close: 98 }, { open: 98, high: 103, low: 95.95, close: 102 }];
    case 'THREE_WHITE_SOLDIERS': return [{ open: 96, high: 100.5, low: 95.8, close: 100 }, { open: 99.5, high: 104, low: 99.2, close: 103.5 }, { open: 103, high: 108, low: 102.7, close: 107.5 }];
    case 'THREE_BLACK_CROWS': return [{ open: 108, high: 108.2, low: 103.5, close: 104 }, { open: 104.5, high: 104.8, low: 100, close: 100.5 }, { open: 101, high: 101.3, low: 96, close: 96.5 }];
    default: throw new Error(`CONTROLLED_CANDLESTICK_INVALID:${name}`);
  }
}

function expandTargetTo5m(targetCandles, targetTimeframe) {
  const multiplier = TF_MULTIPLIER[targetTimeframe];
  if (!multiplier) throw new Error(`CONTROLLED_TIMEFRAME_INVALID:${targetTimeframe}`);
  if (multiplier === 1) return targetCandles.map(candle => ({ ...candle, openTime: candle.time, closeTime: candle.time + 5 * 60 * 1000 - 1 }));
  const output = [];
  for (const target of targetCandles) {
    for (let index = 0; index < multiplier; index += 1) {
      const progressStart = index / multiplier;
      const progressEnd = (index + 1) / multiplier;
      const open = target.open + (target.close - target.open) * progressStart;
      const close = target.open + (target.close - target.open) * progressEnd;
      const isHighBar = index === Math.floor(multiplier / 2);
      output.push({
        time: target.time + index * 5 * 60 * 1000,
        openTime: target.time + index * 5 * 60 * 1000,
        closeTime: target.time + (index + 1) * 5 * 60 * 1000 - 1,
        open,
        high: isHighBar ? target.high : Math.max(open, close) + Math.abs(target.high - Math.max(target.open, target.close)) / multiplier,
        low: isHighBar ? target.low : Math.min(open, close) - Math.abs(Math.min(target.open, target.close) - target.low) / multiplier,
        close,
        volume: target.volume / multiplier,
        controlled: true
      });
    }
  }
  return output;
}

function aggregate(candles, minutes) {
  const bucketMs = minutes * 60 * 1000;
  const buckets = new Map();
  for (const candle of candles) {
    const key = Math.floor(Number(candle.time) / bucketMs) * bucketMs;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(candle);
  }
  return [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([time, rows]) => ({
    time,
    openTime: time,
    closeTime: time + bucketMs - 1,
    open: rows[0].open,
    high: Math.max(...rows.map(row => row.high)),
    low: Math.min(...rows.map(row => row.low)),
    close: rows.at(-1).close,
    volume: rows.reduce((sum, row) => sum + row.volume, 0),
    controlled: true
  }));
}

function inputFrom5m(candles5m) {
  const last = candles5m.at(-1);
  return {
    ticker: {
      lastPrice: last.close,
      priceChangePercent: (last.close - candles5m[0].close) / candles5m[0].close * 100,
      quoteVolume: candles5m.slice(-288).reduce((sum, row) => sum + row.close * row.volume, 0)
    },
    klines5m: candles5m,
    klines15m: aggregate(candles5m, 15),
    klines1h: aggregate(candles5m, 60),
    klines4h: aggregate(candles5m, 240),
    klines1d: aggregate(candles5m, 1440),
    klines1w: [],
    derivatives: { available: false, source: 'DISABLED_FOR_CONTROLLED_PATTERN_AUDIT', synthetic: false, oiHistory: [], orderFlow: { available: false } }
  };
}

export function generateControlledChartPattern({ pattern, targetTimeframe = '15m', seed = 1 } = {}) {
  if (!CONTROLLED_CHART_PATTERNS.includes(pattern)) throw new Error(`CONTROLLED_CHART_PATTERN_INVALID:${pattern}`);
  const targetCandles = candlesFromCloses(chartCloses(pattern, 180, seed), {
    timeframeMinutes: Number(targetTimeframe === '5m' ? 5 : targetTimeframe === '15m' ? 15 : targetTimeframe === '1h' ? 60 : 240),
    breakoutVolumeAt: 168,
    seed
  });
  const candles5m = expandTargetTo5m(targetCandles, targetTimeframe);
  const bullish = /BOTTOM|ASCENDING|BULL|UP|CUP|ROUNDED|FALLING_WEDGE/.test(pattern) && !/FAKE_BREAKOUT_UP/.test(pattern);
  const bearish = /TOP|DESCENDING|BEAR|DOWN|RISING_WEDGE/.test(pattern) && !/FAKE_BREAKOUT_DOWN/.test(pattern);
  return {
    schema: 'andros-controlled-chart-pattern-v1',
    pattern,
    targetTimeframe,
    seed,
    input: inputFrom5m(candles5m),
    groundTruth: {
      aliases: PATTERN_ALIASES[pattern] || [pattern],
      direction: bullish ? 'LONG' : bearish ? 'SHORT' : 'CONTEXT_DEPENDENT',
      fakeout: pattern.startsWith('FAKE_BREAKOUT'),
      detectedExpected: true,
      confirmedExpected: !pattern.startsWith('FAKE_BREAKOUT'),
      tradableExpected: !pattern.startsWith('FAKE_BREAKOUT')
    }
  };
}

export function generateControlledCandlestick({ candlestick, targetTimeframe = '15m', seed = 1 } = {}) {
  if (!CONTROLLED_CANDLESTICKS.includes(candlestick)) throw new Error(`CONTROLLED_CANDLESTICK_INVALID:${candlestick}`);
  const bearish = /BEARISH|SHOOTING|EVENING|TOP|BLACK_CROWS/.test(candlestick);
  let targetCandles = baseCandles(140, seed, !bearish);
  targetCandles = replaceLast(targetCandles, candlestickTemplates(candlestick));
  const multiplier = TF_MULTIPLIER[targetTimeframe];
  const timeframeMinutes = multiplier * 5;
  targetCandles = targetCandles.map((candle, index) => ({ ...candle, time: Date.UTC(2026, 0, 1) + index * timeframeMinutes * 60 * 1000 }));
  const candles5m = expandTargetTo5m(targetCandles, targetTimeframe);
  return {
    schema: 'andros-controlled-candlestick-v1',
    candlestick,
    targetTimeframe,
    seed,
    input: inputFrom5m(candles5m),
    groundTruth: {
      aliases: CANDLESTICK_ALIASES[candlestick] || [candlestick],
      direction: bearish ? 'SHORT' : /DOJI|INSIDE_BAR/.test(candlestick) ? 'NEUTRAL' : 'LONG',
      detectedExpected: true,
      isolatedTriggerAllowed: false,
      context: bearish ? 'RELEVANT_RESISTANCE_OR_EXHAUSTION' : 'RELEVANT_SUPPORT_OR_SWEEP'
    }
  };
}

export function aliasMatches(actualName, aliases = []) {
  const normalized = String(actualName || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  return aliases.some(alias => {
    const expected = String(alias).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
    return normalized.includes(expected) || expected.includes(normalized);
  });
}
