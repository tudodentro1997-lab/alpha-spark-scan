function num(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function average(values = []) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function std(values = []) {
  if (values.length < 2) return 0;
  const mean = average(values);
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1));
}

function pct(from, to) {
  return from > 0 ? (to - from) / from : 0;
}

function closeOf(candle) {
  return num(candle?.close);
}

function highOf(candle) {
  return num(candle?.high);
}

function lowOf(candle) {
  return num(candle?.low);
}

function returns(candles = []) {
  const out = [];
  for (let index = 1; index < candles.length; index += 1) {
    const previous = closeOf(candles[index - 1]);
    const current = closeOf(candles[index]);
    if (previous > 0 && current > 0) out.push(pct(previous, current));
  }
  return out;
}

function directionalEfficiency(candles = []) {
  if (candles.length < 2) return 0;
  const net = Math.abs(closeOf(candles.at(-1)) - closeOf(candles[0]));
  let path = 0;
  for (let index = 1; index < candles.length; index += 1) {
    path += Math.abs(closeOf(candles[index]) - closeOf(candles[index - 1]));
  }
  return path > 0 ? net / path : 0;
}

function maxHigh(candles = []) {
  return candles.length ? Math.max(...candles.map(highOf)) : 0;
}

function minLow(candles = []) {
  return candles.length ? Math.min(...candles.map(lowOf)) : 0;
}

function volumeRatio(past = [], future = []) {
  const pastAverage = average(past.map(candle => num(candle.volume)));
  const futureAverage = average(future.map(candle => num(candle.volume)));
  return pastAverage > 0 ? futureAverage / pastAverage : 0;
}

function normalizedEngineRegime(value) {
  const text = String(value || '').toUpperCase();
  if (/CHOP/.test(text)) return 'DIRTY_CHOP';
  if (/RANGE|LATERAL/.test(text)) return 'CLEAN_RANGE';
  if (/SQUEEZE|COMPRESSION/.test(text)) return 'SQUEEZE';
  if (/REVERS/.test(text)) return 'REVERSAL';
  if (/BREAKOUT/.test(text)) return 'BREAKOUT';
  if (/BREAKDOWN/.test(text)) return 'BREAKDOWN';
  if (/BULL|UPTREND|ALTA/.test(text)) return 'UPTREND';
  if (/BEAR|DOWNTREND|BAIXA/.test(text)) return 'DOWNTREND';
  if (/TREND|CONTINU/.test(text)) return 'TREND_CONTINUATION';
  return 'UNKNOWN';
}

export function labelHistoricalRegime({ pastCandles = [], futureCandles = [] } = {}) {
  if (pastCandles.length < 24 || futureCandles.length < 12) {
    return { version: 'historical-regime-truth-v1', available: false, labels: [], primary: 'INSUFFICIENT_DATA' };
  }
  const pastClose = closeOf(pastCandles.at(-1));
  const pastStart = closeOf(pastCandles[0]);
  const futureClose = closeOf(futureCandles.at(-1));
  const pastReturn = pct(pastStart, pastClose);
  const futureReturn = pct(pastClose, futureClose);
  const pastVolatility = std(returns(pastCandles));
  const futureVolatility = std(returns(futureCandles));
  const efficiency = directionalEfficiency(pastCandles);
  const futureEfficiency = directionalEfficiency([pastCandles.at(-1), ...futureCandles]);
  const pastHigh = maxHigh(pastCandles.slice(0, -1));
  const pastLow = minLow(pastCandles.slice(0, -1));
  const futureHigh = maxHigh(futureCandles);
  const futureLow = minLow(futureCandles);
  const breakoutUp = pastHigh > 0 && futureHigh > pastHigh * 1.0025;
  const breakoutDown = pastLow > 0 && futureLow < pastLow * 0.9975;
  const closesAbove = futureCandles.filter(candle => closeOf(candle) > pastHigh).length;
  const closesBelow = futureCandles.filter(candle => closeOf(candle) < pastLow).length;
  const volumeExpansion = volumeRatio(pastCandles.slice(-48), futureCandles.slice(0, 48));
  const labels = [];
  const evidence = [];

  if (pastReturn >= 0.025 && efficiency >= 0.45) labels.push('STRONG_UPTREND');
  if (pastReturn <= -0.025 && efficiency >= 0.45) labels.push('STRONG_DOWNTREND');
  if (Math.abs(pastReturn) <= 0.01 && efficiency <= 0.22 && pastVolatility <= 0.003) labels.push('CLEAN_RANGE');
  if (Math.abs(pastReturn) <= 0.018 && efficiency <= 0.32 && pastVolatility > 0.003) labels.push('DIRTY_CHOP');
  if (pastVolatility <= 0.0012 && futureVolatility >= pastVolatility * 1.8) labels.push('SQUEEZE');

  if (breakoutUp && closesAbove >= Math.max(2, Math.round(futureCandles.length * 0.12)) && futureReturn > 0.006) {
    labels.push('TRUE_BREAKOUT');
  } else if (breakoutUp && futureClose < pastHigh && futureReturn < 0) {
    labels.push('BULL_TRAP');
  }
  if (breakoutDown && closesBelow >= Math.max(2, Math.round(futureCandles.length * 0.12)) && futureReturn < -0.006) {
    labels.push('TRUE_BREAKDOWN');
  } else if (breakoutDown && futureClose > pastLow && futureReturn > 0) {
    labels.push('BEAR_TRAP');
  }

  if (futureReturn >= 0.04 && volumeExpansion >= 1.5) labels.push('PUMP');
  if (futureReturn <= -0.04 && volumeExpansion >= 1.5) labels.push('DUMP');
  if (Math.abs(futureReturn) < 0.008 && volumeExpansion < 0.75) labels.push('WEAK_MOVE_LOW_VOLUME');
  if (Math.abs(futureReturn) >= 0.02 && volumeExpansion >= 1.25) labels.push('STRONG_MOVE_HIGH_VOLUME');

  const firstThird = futureCandles.slice(0, Math.max(2, Math.floor(futureCandles.length / 3)));
  const lastThird = futureCandles.slice(-Math.max(2, Math.floor(futureCandles.length / 3)));
  const firstThirdLow = minLow(firstThird);
  const firstThirdHigh = maxHigh(firstThird);
  if (breakoutUp && firstThirdLow <= pastHigh * 1.003 && firstThirdLow >= pastHigh * 0.995 && closeOf(lastThird.at(-1)) > pastHigh) {
    labels.push('PERFECT_RETEST');
  }
  if (breakoutUp && futureClose < pastHigh * 0.995) labels.push('FAILED_RETEST');
  if (breakoutDown && firstThirdHigh >= pastLow * 0.997 && firstThirdHigh <= pastLow * 1.005 && closeOf(lastThird.at(-1)) < pastLow) {
    labels.push('PERFECT_RETEST');
  }
  if (breakoutDown && futureClose > pastLow * 1.005) labels.push('FAILED_RETEST');

  if (pastReturn > 0.02 && futureReturn < -0.012) labels.push('TOP_REVERSAL');
  if (pastReturn < -0.02 && futureReturn > 0.012) labels.push('BOTTOM_REVERSAL');
  if (Math.abs(pastReturn) > 0.025 && Math.abs(futureReturn) < Math.abs(pastReturn) * 0.2 && futureVolatility > pastVolatility) {
    labels.push('TREND_EXHAUSTION');
  }
  if (futureLow < pastLow * 0.995 && futureClose > pastLow && futureReturn > 0.006) labels.push('LIQUIDITY_SWEEP_REVERSAL');
  if (futureHigh > pastHigh * 1.005 && futureClose < pastHigh && futureReturn < -0.006) labels.push('LIQUIDITY_SWEEP_REVERSAL');
  if (volumeExpansion >= 1.8 && Math.abs(futureReturn) < 0.008 && (futureHigh > pastHigh || futureLow < pastLow)) {
    labels.push('INSTITUTIONAL_ABSORPTION');
  }
  if ((pastReturn > 0.012 && futureReturn > 0.006) || (pastReturn < -0.012 && futureReturn < -0.006)) labels.push('TREND_CONTINUATION');

  evidence.push(
    `pastReturn=${pastReturn.toFixed(6)}`,
    `futureReturn=${futureReturn.toFixed(6)}`,
    `pastVolatility=${pastVolatility.toFixed(6)}`,
    `futureVolatility=${futureVolatility.toFixed(6)}`,
    `directionalEfficiency=${efficiency.toFixed(6)}`,
    `futureEfficiency=${futureEfficiency.toFixed(6)}`,
    `volumeExpansion=${volumeExpansion.toFixed(6)}`
  );

  const unique = [...new Set(labels)];
  const priority = [
    'BULL_TRAP', 'BEAR_TRAP', 'LIQUIDITY_SWEEP_REVERSAL', 'FAILED_RETEST', 'PERFECT_RETEST',
    'TRUE_BREAKOUT', 'TRUE_BREAKDOWN', 'TOP_REVERSAL', 'BOTTOM_REVERSAL', 'TREND_EXHAUSTION',
    'PUMP', 'DUMP', 'STRONG_UPTREND', 'STRONG_DOWNTREND', 'TREND_CONTINUATION',
    'INSTITUTIONAL_ABSORPTION', 'SQUEEZE', 'DIRTY_CHOP', 'CLEAN_RANGE', 'WEAK_MOVE_LOW_VOLUME'
  ];
  const primary = priority.find(label => unique.includes(label)) || 'UNCLASSIFIED';
  return {
    version: 'historical-regime-truth-v1',
    available: true,
    primary,
    labels: unique,
    metrics: {
      pastReturn,
      futureReturn,
      pastVolatility,
      futureVolatility,
      directionalEfficiency: efficiency,
      futureDirectionalEfficiency: futureEfficiency,
      volumeExpansion,
      breakoutUp,
      breakoutDown,
      closesAbove,
      closesBelow
    },
    evidence
  };
}

export function compareEngineRegimeToTruth(engineRegime, truth = {}) {
  const engine = normalizedEngineRegime(engineRegime);
  const labels = new Set(truth.labels || []);
  let correct = false;
  if (engine === 'UPTREND') correct = labels.has('STRONG_UPTREND') || labels.has('TREND_CONTINUATION') || labels.has('TRUE_BREAKOUT');
  else if (engine === 'DOWNTREND') correct = labels.has('STRONG_DOWNTREND') || labels.has('TREND_CONTINUATION') || labels.has('TRUE_BREAKDOWN');
  else if (engine === 'CLEAN_RANGE') correct = labels.has('CLEAN_RANGE');
  else if (engine === 'DIRTY_CHOP') correct = labels.has('DIRTY_CHOP');
  else if (engine === 'SQUEEZE') correct = labels.has('SQUEEZE');
  else if (engine === 'REVERSAL') correct = labels.has('TOP_REVERSAL') || labels.has('BOTTOM_REVERSAL') || labels.has('LIQUIDITY_SWEEP_REVERSAL');
  else if (engine === 'BREAKOUT') correct = labels.has('TRUE_BREAKOUT');
  else if (engine === 'BREAKDOWN') correct = labels.has('TRUE_BREAKDOWN');
  else if (engine === 'TREND_CONTINUATION') correct = labels.has('TREND_CONTINUATION');
  return { engineNormalized: engine, truthPrimary: truth.primary, correct, available: truth.available === true };
}
