import { exchange } from '../exchange.js';
import logger from '../../utils/logger.js';
import { calcRSI, calcMACD, calcEMA, calcATR } from './indicators.js';

const BTC_SYMBOL = 'BTC/USDT';
const TIMEFRAMES = [
  { key: 'daily', timeframe: '1d', label: 'diario', weight: 0.2, limit: 260 },
  { key: 'weekly', timeframe: '1w', label: 'semanal', weight: 0.35, limit: 220 },
  { key: 'monthly', timeframe: '1M', label: 'mensal', weight: 0.45, limit: 140 },
];

export async function getBTCMacroCompass() {
  try {
    const timeframes = {};

    for (const config of TIMEFRAMES) {
      const raw = await exchange.fetchOHLCV(BTC_SYMBOL, config.timeframe, config.limit, 'binance', 'spot');
      const candles = dropOpenCandle(normalizeCandles(raw), config.timeframe);

      if (!candles || candles.length < minimumCandles(config.timeframe)) {
        throw new Error(`Dados insuficientes para BTC ${config.timeframe}: ${candles?.length || 0} candles fechados`);
      }

      timeframes[config.key] = analyzeTimeframe(candles, config);
    }

    return formatCompassOutput(timeframes);
  } catch (error) {
    logger.error(`[MACRO-COMPASS] Erro ao gerar bussola: ${error.message}`);
    return null;
  }
}

function normalizeCandles(klines = []) {
  return klines
    .map(k => Array.isArray(k)
      ? {
          time: Number(k[0]),
          open: Number(k[1]),
          high: Number(k[2]),
          low: Number(k[3]),
          close: Number(k[4]),
          volume: Number(k[5]),
        }
      : {
          time: Number(k.time ?? k.openTime ?? k.timestamp),
          open: Number(k.open),
          high: Number(k.high),
          low: Number(k.low),
          close: Number(k.close),
          volume: Number(k.volume),
        })
    .filter(k =>
      Number.isFinite(k.time) &&
      Number.isFinite(k.open) &&
      Number.isFinite(k.high) &&
      Number.isFinite(k.low) &&
      Number.isFinite(k.close) &&
      Number.isFinite(k.volume)
    );
}

function minimumCandles(timeframe) {
  if (timeframe === '1M') return 36;
  if (timeframe === '1w') return 80;
  return 120;
}

function dropOpenCandle(candles, timeframe, now = Date.now()) {
  if (!Array.isArray(candles) || candles.length === 0) return candles;

  const currentStart = getCurrentPeriodStart(timeframe, now);
  const last = candles[candles.length - 1];

  if (last.time >= currentStart) {
    return candles.slice(0, -1);
  }

  return candles;
}

function getCurrentPeriodStart(timeframe, now) {
  const d = new Date(now);

  if (timeframe === '1d') {
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }

  if (timeframe === '1w') {
    const day = d.getUTCDay();
    const daysSinceMonday = (day + 6) % 7;
    const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    monday.setUTCDate(monday.getUTCDate() - daysSinceMonday);
    return monday.getTime();
  }

  if (timeframe === '1M') {
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  }

  return now;
}

function analyzeTimeframe(candles, config) {
  const closes = candles.map(k => k.close);
  const last = candles[candles.length - 1];
  const previous = candles[candles.length - 2] || last;

  const ema21Arr = calcEMA(closes, 21);
  const ema50Arr = calcEMA(closes, 50);
  const ema200Arr = calcEMA(closes, 200);
  const ema21 = lastValue(ema21Arr) ?? last.close;
  const ema50 = lastValue(ema50Arr) ?? last.close;
  const ema200 = lastValue(ema200Arr);
  const ema21Prev = ema21Arr?.[Math.max(0, ema21Arr.length - 6)] ?? ema21;

  const rsi = calcRSI(closes, 14) ?? 50;
  const macd = calcMACD(closes) ?? { macd: 0, signal: 0, histogram: 0 };
  const atr = calcATR(candles, 14) ?? fallbackAtr(candles);
  const swings = findSwings(candles.slice(-90));
  const structureInfo = detectStructure(candles, swings);
  const volumeInfo = getRelativeVolume(candles);
  const scores = calculateDirectionalScores({
    close: last.close,
    previousClose: previous.close,
    ema21,
    ema50,
    ema200,
    ema21Prev,
    rsi,
    macd,
    structure: structureInfo.label,
    volumeRatio: volumeInfo.ratio,
  });

  const direction = getDirection(scores.bullScore, scores.bearScore);
  const support = structureInfo.support;
  const resistance = structureInfo.resistance;
  const bullishTrigger = Math.max(resistance, ema21);
  const bearishTrigger = Math.min(support, ema21);

  return {
    label: config.label,
    timeframe: config.timeframe,
    lastClose: last.close,
    lastClosedAt: new Date(last.time).toISOString(),
    direction,
    strength: Math.max(scores.bullScore, scores.bearScore),
    bullScore: scores.bullScore,
    bearScore: scores.bearScore,
    biasScore: scores.bullScore - scores.bearScore,
    ema: { ema21, ema50, ema200 },
    rsi,
    macd: {
      value: macd.macd,
      signal: macd.signal,
      histogram: macd.histogram,
    },
    volume: volumeInfo.label,
    volumeRatio: volumeInfo.ratio,
    structure: structureInfo.label,
    structureDetails: structureInfo.details,
    support,
    resistance,
    triggers: {
      bullish: {
        price: bullishTrigger,
        condition: `Fechamento ${config.label} acima de`,
        target: 'Confirmar cenario de alta',
      },
      bearish: {
        price: bearishTrigger,
        condition: `Fechamento ${config.label} abaixo de`,
        target: 'Confirmar cenario de baixa',
      },
    },
    bullishScenario: buildScenario({
      side: 'bullish',
      label: config.label,
      close: last.close,
      trigger: bullishTrigger,
      target: bullishTrigger + atr * targetMultiplier(config.timeframe),
      invalidation: Math.max(support, ema21 * 0.985),
      score: scores.bullScore,
      rsi,
      macdHistogram: macd.histogram,
      structure: structureInfo.label,
    }),
    bearishScenario: buildScenario({
      side: 'bearish',
      label: config.label,
      close: last.close,
      trigger: bearishTrigger,
      target: Math.max(0, bearishTrigger - atr * targetMultiplier(config.timeframe)),
      invalidation: Math.min(resistance, ema21 * 1.015),
      score: scores.bearScore,
      rsi,
      macdHistogram: macd.histogram,
      structure: structureInfo.label,
    }),
  };
}

function lastValue(values) {
  if (!Array.isArray(values)) return null;
  for (let i = values.length - 1; i >= 0; i--) {
    if (Number.isFinite(values[i])) return values[i];
  }
  return null;
}

function fallbackAtr(candles) {
  const recent = candles.slice(-14);
  return recent.reduce((sum, k) => sum + (k.high - k.low), 0) / Math.max(1, recent.length);
}

function targetMultiplier(timeframe) {
  if (timeframe === '1M') return 2.2;
  if (timeframe === '1w') return 2.5;
  return 2.8;
}

function findSwings(candles, left = 2, right = 2) {
  const highs = [];
  const lows = [];

  for (let i = left; i < candles.length - right; i++) {
    const current = candles[i];
    const before = candles.slice(i - left, i);
    const after = candles.slice(i + 1, i + right + 1);
    const isSwingHigh = before.every(k => current.high > k.high) && after.every(k => current.high >= k.high);
    const isSwingLow = before.every(k => current.low < k.low) && after.every(k => current.low <= k.low);

    if (isSwingHigh) highs.push({ index: i, price: current.high, time: current.time });
    if (isSwingLow) lows.push({ index: i, price: current.low, time: current.time });
  }

  return { highs, lows };
}

function detectStructure(candles, swings) {
  const recent = candles.slice(-30);
  const close = candles[candles.length - 1].close;
  const lastHigh = swings.highs.at(-1);
  const prevHigh = swings.highs.at(-2);
  const lastLow = swings.lows.at(-1);
  const prevLow = swings.lows.at(-2);
  const fallbackResistance = Math.max(...recent.map(k => k.high));
  const fallbackSupport = Math.min(...recent.map(k => k.low));
  const resistance = lastHigh?.price ?? fallbackResistance;
  const support = lastLow?.price ?? fallbackSupport;

  if (lastHigh && close > lastHigh.price) {
    return {
      label: 'BOS_ALTA',
      support,
      resistance,
      details: `Fechamento rompeu o ultimo swing high em ${formatPrice(lastHigh.price)}`,
    };
  }

  if (lastLow && close < lastLow.price) {
    return {
      label: 'BOS_BAIXA',
      support,
      resistance,
      details: `Fechamento perdeu o ultimo swing low em ${formatPrice(lastLow.price)}`,
    };
  }

  if (lastHigh && prevHigh && lastLow && prevLow) {
    const higherHigh = lastHigh.price > prevHigh.price;
    const higherLow = lastLow.price > prevLow.price;
    const lowerHigh = lastHigh.price < prevHigh.price;
    const lowerLow = lastLow.price < prevLow.price;

    if (higherHigh && higherLow) {
      return { label: 'HH/HL', support, resistance, details: 'Topos e fundos ascendentes confirmados por pivots' };
    }
    if (lowerHigh && lowerLow) {
      return { label: 'LH/LL', support, resistance, details: 'Topos e fundos descendentes confirmados por pivots' };
    }
    if (lowerHigh && higherLow) {
      return { label: 'COMPRESSAO', support, resistance, details: 'Pivots contraindo, risco de range antes da expansao' };
    }
  }

  return { label: 'RANGE', support, resistance, details: 'Sem sequencia limpa de pivots no macro' };
}

function calculateDirectionalScores(ctx) {
  let bull = 0;
  let bear = 0;
  let max = 0;

  const add = (condition, points, side) => {
    max += points;
    if (!condition) return;
    if (side === 'bull') bull += points;
    else bear += points;
  };

  add(ctx.close > ctx.ema21, 14, 'bull');
  add(ctx.close < ctx.ema21, 14, 'bear');
  add(ctx.close > ctx.ema50, 14, 'bull');
  add(ctx.close < ctx.ema50, 14, 'bear');

  if (Number.isFinite(ctx.ema200)) {
    add(ctx.close > ctx.ema200, 12, 'bull');
    add(ctx.close < ctx.ema200, 12, 'bear');
  }

  add(ctx.ema21 > ctx.ema50, 10, 'bull');
  add(ctx.ema21 < ctx.ema50, 10, 'bear');
  add(ctx.ema21 > ctx.ema21Prev, 8, 'bull');
  add(ctx.ema21 < ctx.ema21Prev, 8, 'bear');
  add(ctx.rsi >= 55, 12, 'bull');
  add(ctx.rsi <= 45, 12, 'bear');
  add(ctx.macd.histogram > 0, 10, 'bull');
  add(ctx.macd.histogram < 0, 10, 'bear');
  add(['HH/HL', 'BOS_ALTA'].includes(ctx.structure), 14, 'bull');
  add(['LH/LL', 'BOS_BAIXA'].includes(ctx.structure), 14, 'bear');
  add(ctx.volumeRatio >= 1.15 && ctx.close > ctx.previousClose, 6, 'bull');
  add(ctx.volumeRatio >= 1.15 && ctx.close < ctx.previousClose, 6, 'bear');

  return {
    bullScore: Math.round((bull / Math.max(max, 1)) * 100),
    bearScore: Math.round((bear / Math.max(max, 1)) * 100),
  };
}

function getDirection(bullScore, bearScore) {
  const diff = bullScore - bearScore;
  if (diff >= 10) return 'ALTA';
  if (diff <= -10) return 'BAIXA';
  return 'LATERAL';
}

function getRelativeVolume(candles) {
  const last = candles[candles.length - 1].volume;
  const sample = candles.slice(-20);
  const avg = sample.reduce((a, b) => a + b.volume, 0) / Math.max(1, sample.length);
  const ratio = avg > 0 ? last / avg : 1;

  if (ratio > 1.5) return { label: 'ALTO', ratio };
  if (ratio < 0.5) return { label: 'BAIXO', ratio };
  return { label: 'NORMAL', ratio };
}

function buildScenario({ side, label, close, trigger, target, invalidation, score, rsi, macdHistogram, structure }) {
  const isBull = side === 'bullish';
  const active = isBull ? close > trigger : close < trigger;
  const momentumOk = isBull ? rsi > 50 && macdHistogram > 0 : rsi < 50 && macdHistogram < 0;
  const structureOk = isBull
    ? ['HH/HL', 'BOS_ALTA'].includes(structure)
    : ['LH/LL', 'BOS_BAIXA'].includes(structure);

  return {
    state: active && momentumOk ? 'ATIVO' : 'AGUARDANDO',
    quality: score,
    trigger,
    target,
    invalidation,
    met: active && momentumOk && structureOk,
    condition: isBull
      ? `Melhor alta no ${label}: fechamento acima de ${formatPrice(trigger)} com RSI > 50 e MACD positivo`
      : `Melhor baixa no ${label}: fechamento abaixo de ${formatPrice(trigger)} com RSI < 50 e MACD negativo`,
    rationale: isBull
      ? 'Compra so ganha qualidade se romper resistencia/pivot com momentum, evitando perseguir candle esticado sem confirmacao.'
      : 'Venda so ganha qualidade se perder suporte/pivot com momentum, evitando shortar pullback saudavel de alta.',
  };
}

function formatCompassOutput(timeframes) {
  const { daily, weekly, monthly } = timeframes;
  const weightedBull = weightedAverage('bullScore', timeframes);
  const weightedBear = weightedAverage('bearScore', timeframes);
  const diff = weightedBull - weightedBear;
  const status = diff >= 10 ? 'BULLISH' : diff <= -10 ? 'BEARISH' : 'NEUTRO';
  const probabilities = buildProbabilities(diff);

  return {
    summary: {
      direction: status === 'BULLISH' ? 'ALTA' : status === 'BEARISH' ? 'BAIXA' : 'LATERAL',
      strength: Math.round(Math.max(weightedBull, weightedBear)),
      bullScore: Math.round(weightedBull),
      bearScore: Math.round(weightedBear),
      status,
      explanation: buildSummaryExplanation(status, daily, weekly, monthly),
    },
    timeframes,
    requirements: {
      bullish: [
        { label: `1D fechar acima de ${formatPrice(daily.bullishScenario.trigger)}`, met: daily.bullishScenario.met },
        { label: `1W manter estrutura acima de ${formatPrice(weekly.support)}`, met: weekly.direction === 'ALTA' && weekly.lastClose > weekly.support },
        { label: `1M acima da EMA21 e RSI > 50`, met: monthly.lastClose > monthly.ema.ema21 && monthly.rsi > 50 },
      ],
      bearish: [
        { label: `1D perder ${formatPrice(daily.bearishScenario.trigger)}`, met: daily.bearishScenario.met },
        { label: `1W perder suporte em ${formatPrice(weekly.support)}`, met: weekly.bearishScenario.met },
        { label: `1M fechar abaixo da EMA21`, met: monthly.lastClose < monthly.ema.ema21 },
      ],
    },
    scenario: {
      primary: buildPrimaryScenario(status, weekly, monthly),
      probability: probabilities,
      invalidation: status === 'BULLISH'
        ? `Fechamento semanal abaixo de ${formatPrice(weekly.bullishScenario.invalidation)}`
        : status === 'BEARISH'
          ? `Fechamento semanal acima de ${formatPrice(weekly.bearishScenario.invalidation)}`
          : `Rompimento semanal fora do range ${formatPrice(weekly.support)} - ${formatPrice(weekly.resistance)}`,
    },
    altcoins: status === 'BULLISH'
      ? 'ALTA CONVICCAO: ambiente macro favorece beta em altcoins, desde que BTC nao esteja esticado contra resistencia semanal.'
      : status === 'BEARISH'
        ? 'ALTA CAUTELA: macro de BTC favorece defesa de capital; longs em altcoins exigem confirmacao local muito forte.'
        : 'NEUTRO: ambiente seletivo; priorizar liquidez e evitar operar altcoin contra o rompimento do BTC.',
  };
}

function weightedAverage(field, timeframes) {
  return TIMEFRAMES.reduce((sum, config) => sum + (timeframes[config.key][field] * config.weight), 0);
}

function buildProbabilities(diff) {
  let bullish = clamp(Math.round(35 + diff * 0.6), 12, 72);
  let bearish = clamp(Math.round(35 - diff * 0.6), 12, 72);
  let neutral = 100 - bullish - bearish;

  if (neutral < 10) {
    const deficit = 10 - neutral;
    if (bullish >= bearish) bullish -= deficit;
    else bearish -= deficit;
    neutral = 10;
  }

  return { bullish, bearish, neutral };
}

function buildSummaryExplanation(status, daily, weekly, monthly) {
  if (status === 'BULLISH') {
    return `Vies macro comprador: mensal ${monthly.direction}, semanal ${weekly.direction}, diario ${daily.direction}. Melhor compra vem em rompimento confirmado ou reteste defendido.`;
  }

  if (status === 'BEARISH') {
    return `Vies macro vendedor: mensal ${monthly.direction}, semanal ${weekly.direction}, diario ${daily.direction}. Melhor venda vem em perda de suporte com momentum, nao em lateralizacao.`;
  }

  return `BTC em zona de decisao: mensal ${monthly.direction}, semanal ${weekly.direction}, diario ${daily.direction}. Aguardar rompimento/perda dos gatilhos por timeframe.`;
}

function buildPrimaryScenario(status, weekly, monthly) {
  if (status === 'BULLISH') {
    return `Alta continua enquanto o semanal sustentar ${formatPrice(weekly.support)} e o mensal permanecer acima da EMA21 (${formatPrice(monthly.ema.ema21)}).`;
  }

  if (status === 'BEARISH') {
    return `Baixa ganha tracao se o semanal perder ${formatPrice(weekly.support)} e o mensal fechar abaixo da EMA21 (${formatPrice(monthly.ema.ema21)}).`;
  }

  return `Cenario principal e range macro entre ${formatPrice(weekly.support)} e ${formatPrice(weekly.resistance)} ate fechamento semanal confirmar direcao.`;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function formatPrice(value) {
  if (!Number.isFinite(value)) return 'N/A';
  return `$${Math.round(value).toLocaleString('en-US')}`;
}
