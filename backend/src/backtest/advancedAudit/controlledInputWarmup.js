function seeded(seed) {
  let state = Number(seed) >>> 0;
  return () => {
    state = (state * 1103515245 + 12345) >>> 0;
    return state / 4294967296;
  };
}

function aggregate(candles, minutes) {
  const bucketMs = minutes * 60 * 1000;
  const buckets = new Map();
  for (const candle of candles) {
    const timestamp = Number(candle.time ?? candle.openTime);
    const key = Math.floor(timestamp / bucketMs) * bucketMs;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(candle);
  }
  return [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([time, rows]) => ({
    time,
    openTime: time,
    closeTime: time + bucketMs - 1,
    open: Number(rows[0].open),
    high: Math.max(...rows.map(row => Number(row.high))),
    low: Math.min(...rows.map(row => Number(row.low))),
    close: Number(rows.at(-1).close),
    volume: rows.reduce((sum, row) => sum + Number(row.volume || 0), 0),
    controlled: true,
    replayOpenStub: rows.some(row => row.replayOpenStub === true)
  }));
}

function generateWarmup({ firstTime, firstPrice, days, seed }) {
  const count = Math.max(288 * days, 288 * 35);
  const startTime = firstTime - count * 5 * 60 * 1000;
  const random = seeded(seed);
  const rows = [];
  let close = firstPrice * 0.92;
  for (let index = 0; index < count; index += 1) {
    const progress = (index + 1) / count;
    const target = firstPrice * (0.92 + 0.08 * progress);
    const open = close;
    close += (target - close) * 0.035 + (random() - 0.5) * firstPrice * 0.0006;
    const range = Math.max(firstPrice * 0.0008, Math.abs(close - open) * 1.3);
    rows.push({
      time: startTime + index * 5 * 60 * 1000,
      openTime: startTime + index * 5 * 60 * 1000,
      closeTime: startTime + (index + 1) * 5 * 60 * 1000 - 1,
      open,
      high: Math.max(open, close) + range * 0.5,
      low: Math.min(open, close) - range * 0.5,
      close,
      volume: 800 + random() * 300,
      controlledWarmup: true
    });
  }
  const scale = firstPrice / rows.at(-1).close;
  return rows.map(row => ({
    ...row,
    open: row.open * scale,
    high: row.high * scale,
    low: row.low * scale,
    close: row.close * scale
  }));
}

export function prepareControlledAuditInput(input = {}, { warmupDays = 60, seed = 1 } = {}) {
  const pattern5m = Array.isArray(input.klines5m) ? input.klines5m.map(row => ({ ...row })) : [];
  if (!pattern5m.length) throw new Error('CONTROLLED_PATTERN_5M_INPUT_REQUIRED');
  const first = pattern5m[0];
  const last = pattern5m.at(-1);
  const firstTime = Number(first.time ?? first.openTime);
  const lastTime = Number(last.time ?? last.openTime);
  const warmup = generateWarmup({ firstTime, firstPrice: Number(first.open), days: warmupDays, seed });
  const openStubTime = lastTime + 5 * 60 * 1000;
  const openStub = {
    time: openStubTime,
    openTime: openStubTime,
    closeTime: openStubTime + 5 * 60 * 1000 - 1,
    open: Number(last.close),
    high: Number(last.close),
    low: Number(last.close),
    close: Number(last.close),
    volume: 0,
    replayOpenStub: true,
    controlled: true
  };
  const all5m = [...warmup, ...pattern5m, openStub];
  const closedPatternLast = Number(last.close);
  const firstClosed = Number(warmup[0].close);
  return {
    ticker: {
      lastPrice: closedPatternLast,
      last: closedPatternLast,
      priceChangePercent: firstClosed > 0 ? (closedPatternLast - firstClosed) / firstClosed * 100 : 0,
      quoteVolume: all5m.slice(-288).reduce((sum, row) => sum + Number(row.close) * Number(row.volume || 0), 0)
    },
    klines5m: all5m,
    klines15m: aggregate(all5m, 15),
    klines1h: aggregate(all5m, 60),
    klines4h: aggregate(all5m, 240),
    klines1d: aggregate(all5m, 1440),
    klines1w: aggregate(all5m, 10080),
    derivatives: {
      available: false,
      source: 'DISABLED_FOR_CONTROLLED_PATTERN_AUDIT',
      synthetic: false,
      fundingRate: null,
      openInterest: null,
      openInterestUsd: null,
      oiHistory: [],
      oiChangePct: null,
      orderFlow: { available: false, source: 'DISABLED_FOR_CONTROLLED_PATTERN_AUDIT', synthetic: false }
    },
    controlledAuditProof: {
      warmupDays,
      warmup5mCandles: warmup.length,
      pattern5mCandles: pattern5m.length,
      openStubAppended: true,
      expectedClosedPatternPrice: closedPatternLast,
      last5mIsOpenStub: true
    }
  };
}
