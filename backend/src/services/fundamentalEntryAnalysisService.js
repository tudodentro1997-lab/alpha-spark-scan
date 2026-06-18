const TIMEFRAME_MS = {
  '1d': 86_400_000,
  '1w': 7 * 86_400_000,
  '1M': 31 * 86_400_000,
};

const numberOrNull = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const roundPrice = (value) => {
  if (!Number.isFinite(value)) return null;
  const decimals = value >= 1000 ? 2 : value >= 1 ? 4 : value >= 0.01 ? 6 : 8;
  return Number(value.toFixed(decimals));
};

const normalizeCandle = (candle) => {
  if (Array.isArray(candle)) {
    return {
      timestamp: numberOrNull(candle[0]),
      open: numberOrNull(candle[1]),
      high: numberOrNull(candle[2]),
      low: numberOrNull(candle[3]),
      close: numberOrNull(candle[4]),
      volume: numberOrNull(candle[5]) || 0,
    };
  }
  return {
    timestamp: numberOrNull(candle?.timestamp ?? candle?.openTime ?? candle?.time),
    open: numberOrNull(candle?.open),
    high: numberOrNull(candle?.high),
    low: numberOrNull(candle?.low),
    close: numberOrNull(candle?.close),
    volume: numberOrNull(candle?.volume) || 0,
  };
};

const closedCandles = (candles, timeframe, now = Date.now()) => (Array.isArray(candles) ? candles : [])
  .map(normalizeCandle)
  .filter((candle) => candle.timestamp && candle.open > 0 && candle.high > 0 && candle.low > 0 && candle.close > 0)
  .filter((candle) => candle.timestamp + TIMEFRAME_MS[timeframe] <= now)
  .sort((a, b) => a.timestamp - b.timestamp);

const ema = (values, period) => {
  if (!Array.isArray(values) || values.length < period) return null;
  const multiplier = 2 / (period + 1);
  let value = values.slice(0, period).reduce((sum, item) => sum + item, 0) / period;
  for (let index = period; index < values.length; index += 1) value = values[index] * multiplier + value * (1 - multiplier);
  return value;
};

const atr = (candles, period = 14) => {
  if (candles.length < period + 1) return null;
  const ranges = [];
  for (let index = 1; index < candles.length; index += 1) {
    const candle = candles[index];
    const previousClose = candles[index - 1].close;
    ranges.push(Math.max(candle.high - candle.low, Math.abs(candle.high - previousClose), Math.abs(candle.low - previousClose)));
  }
  let value = ranges.slice(0, period).reduce((sum, item) => sum + item, 0) / period;
  for (let index = period; index < ranges.length; index += 1) value = ((value * (period - 1)) + ranges[index]) / period;
  return value;
};

const aggregateMonthly = (dailyCandles = []) => {
  const buckets = new Map();
  dailyCandles.map(normalizeCandle).forEach((candle) => {
    if (!candle.timestamp) return;
    const date = new Date(candle.timestamp);
    const key = `${date.getUTCFullYear()}-${date.getUTCMonth()}`;
    const bucket = buckets.get(key) || { ...candle };
    bucket.high = Math.max(bucket.high, candle.high);
    bucket.low = Math.min(bucket.low, candle.low);
    bucket.close = candle.close;
    bucket.volume += candle.volume;
    buckets.set(key, bucket);
  });
  return [...buckets.values()].sort((a, b) => a.timestamp - b.timestamp);
};

const analyzeTimeframe = (candles, timeframe) => {
  const closes = candles.map((candle) => candle.close);
  const current = candles.at(-1)?.close || null;
  const ema20 = ema(closes, 20);
  const ema50 = ema(closes, 50);
  const priorEma20 = ema(closes.slice(0, -3), 20);
  if (!current || !ema20 || !ema50 || !priorEma20) {
    return { timeframe, direction: 'INSUFFICIENT_DATA', score: 0, current, ema20, ema50, candles: candles.length };
  }
  let trendScore = 0;
  trendScore += current > ema20 ? 1 : -1;
  trendScore += ema20 > ema50 ? 1 : -1;
  trendScore += ema20 > priorEma20 ? 1 : -1;
  trendScore += closes.at(-1) > closes.at(-4) ? 1 : -1;
  const direction = trendScore >= 3 ? 'LONG' : trendScore <= -3 ? 'SHORT' : 'NEUTRAL';
  return {
    timeframe,
    direction,
    score: Math.round((trendScore / 4) * 100),
    current,
    ema20,
    ema50,
    atr: atr(candles),
    swingLow: Math.min(...candles.slice(-20).map((candle) => candle.low)),
    swingHigh: Math.max(...candles.slice(-20).map((candle) => candle.high)),
    candles: candles.length,
  };
};

const buildPlan = (direction, daily, weekly, currentPrice) => {
  const dailyAtr = daily.atr;
  if (!dailyAtr || !currentPrice) return null;
  const levels = [daily.ema20, daily.ema50, weekly.ema20, direction === 'LONG' ? daily.swingLow : daily.swingHigh]
    .filter(Number.isFinite);
  const eligibleLevels = levels.filter((level) => direction === 'LONG' ? level < currentPrice : level > currentPrice);
  const anchor = eligibleLevels.length
    ? (direction === 'LONG' ? Math.max(...eligibleLevels) : Math.min(...eligibleLevels))
    : daily.ema20;
  const entryLow = direction === 'LONG' ? anchor - dailyAtr * 0.35 : anchor - dailyAtr * 0.25;
  const entryHigh = direction === 'LONG' ? anchor + dailyAtr * 0.25 : anchor + dailyAtr * 0.35;
  const entry = (entryLow + entryHigh) / 2;
  const stop = direction === 'LONG'
    ? Math.min(daily.swingLow, entryLow - dailyAtr * 0.8) - dailyAtr * 0.15
    : Math.max(daily.swingHigh, entryHigh + dailyAtr * 0.8) + dailyAtr * 0.15;
  const risk = Math.abs(entry - stop);
  if (!(risk > 0) || risk / entry > 0.15) return null;
  const targets = direction === 'LONG'
    ? [entry + risk * 2, entry + risk * 3]
    : [entry - risk * 2, entry - risk * 3];
  if (targets.some((target) => target <= 0)) return null;
  const distanceInAtr = Math.abs(currentPrice - anchor) / dailyAtr;
  const insideZone = currentPrice >= entryLow && currentPrice <= entryHigh;
  return {
    status: insideZone ? 'IN_ENTRY_ZONE' : distanceInAtr > 2 ? 'WAIT_PULLBACK' : 'APPROACHING_ZONE',
    entryZone: { low: roundPrice(Math.min(entryLow, entryHigh)), high: roundPrice(Math.max(entryLow, entryHigh)), ideal: roundPrice(entry) },
    stopLoss: roundPrice(stop),
    takeProfits: targets.map(roundPrice),
    invalidation: direction === 'LONG'
      ? `Fechamento diario abaixo de ${roundPrice(stop)} invalida a estrutura de alta.`
      : `Fechamento diario acima de ${roundPrice(stop)} invalida a estrutura de baixa.`,
    confirmation: direction === 'LONG'
      ? 'Esperar o preco entrar na zona e fechar o diario com rejeicao compradora ou retomada acima da EMA 20.'
      : 'Esperar o preco entrar na zona e fechar o diario com rejeicao vendedora ou perda renovada da EMA 20.',
    riskReward: 2,
    distanceToZoneAtr: Number(distanceInAtr.toFixed(2)),
  };
};

export function analyzeFundamentalEntryTimeframes({ dailyCandles = [], weeklyCandles = [], monthlyCandles = [], currentPrice = null, now = Date.now() } = {}) {
  const dailyClosed = closedCandles(dailyCandles, '1d', now);
  const weeklyClosed = closedCandles(weeklyCandles, '1w', now);
  let monthlyClosed = closedCandles(monthlyCandles, '1M', now);
  if (monthlyClosed.length < 50) monthlyClosed = aggregateMonthly(dailyClosed).slice(0, -1);
  const timeframes = {
    daily: analyzeTimeframe(dailyClosed, '1d'),
    weekly: analyzeTimeframe(weeklyClosed, '1w'),
    monthly: analyzeTimeframe(monthlyClosed, '1M'),
  };
  const usable = Object.values(timeframes).every((item) => ['LONG', 'SHORT', 'NEUTRAL'].includes(item.direction));
  if (!usable) {
    return { version: 'fundamental-entry-mtf-v1', direction: 'NO_TRADE', status: 'INSUFFICIENT_DATA', confidence: 0, timeframes, plan: null, reasons: ['Candles fechados insuficientes em um ou mais timeframes.'] };
  }
  const weighted = timeframes.daily.score * 0.30 + timeframes.weekly.score * 0.40 + timeframes.monthly.score * 0.30;
  const directions = Object.values(timeframes).map((item) => item.direction);
  const direction = weighted >= 50 && directions.filter((item) => item === 'LONG').length >= 2
    ? 'LONG'
    : weighted <= -50 && directions.filter((item) => item === 'SHORT').length >= 2
      ? 'SHORT'
      : 'NO_TRADE';
  const price = numberOrNull(currentPrice) || timeframes.daily.current;
  const plan = direction === 'NO_TRADE' ? null : buildPlan(direction, timeframes.daily, timeframes.weekly, price);
  const reasons = [
    `Diario: ${timeframes.daily.direction}.`,
    `Semanal: ${timeframes.weekly.direction}.`,
    `Mensal: ${timeframes.monthly.direction}.`,
  ];
  return {
    version: 'fundamental-entry-mtf-v1',
    direction: plan ? direction : 'NO_TRADE',
    status: direction === 'NO_TRADE' ? 'WAIT_ALIGNMENT' : plan ? plan.status : 'RISK_TOO_WIDE',
    confidence: Math.round(Math.min(100, Math.abs(weighted))),
    currentPrice: roundPrice(price),
    timeframes,
    plan,
    reasons,
    warning: direction === 'SHORT' ? 'Leitura baixista. Em mercado spot, isto significa evitar entrada ou reduzir exposicao; nao autoriza venda a descoberto.' : null,
    disclaimer: 'Analise informativa baseada apenas em candles fechados de 1D, 1W e 1M. Nao executa ordens e nao garante retorno.',
  };
}

export const fundamentalEntryAnalysisService = { analyze: analyzeFundamentalEntryTimeframes };
