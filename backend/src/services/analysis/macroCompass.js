import { exchange } from '../exchange.js';
import logger from '../../utils/logger.js';
import { calcRSI, calcMACD, calcEMA, calcATR } from './indicators.js';

const BTC_SYMBOL = 'BTC/USDT';
const TIMEFRAMES = [
  { key: 'fourHour', timeframe: '4h', label: '4H', weight: 0, limit: 260 },
  { key: 'daily', timeframe: '1d', label: 'diario', weight: 0.2, limit: 260 },
  { key: 'weekly', timeframe: '1w', label: 'semanal', weight: 0.35, limit: 220 },
  { key: 'monthly', timeframe: '1M', label: 'mensal', weight: 0.45, limit: 140 },
];

export async function getBTCMacroCompass() {
  try {
    const entries = await Promise.all(TIMEFRAMES.map(async (config) => {
      const raw = await exchange.fetchOHLCV(BTC_SYMBOL, config.timeframe, config.limit, 'binance', 'spot');
      const candles = dropOpenCandle(normalizeCandles(raw), config.timeframe);

      if (!candles || candles.length < minimumCandles(config.timeframe)) {
        throw new Error(`Dados insuficientes para BTC ${config.timeframe}: ${candles?.length || 0} candles fechados`);
      }

      return [config.key, analyzeTimeframe(candles, config)];
    }));

    return formatCompassOutput(Object.fromEntries(entries));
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
  if (timeframe === '1M') return 24;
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

  if (timeframe === '4h') {
    const fourHourStart = Math.floor(d.getUTCHours() / 4) * 4;
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), fourHourStart);
  }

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
  const ema21 = lastValue(ema21Arr);
  const ema50 = lastValue(ema50Arr);
  const ema200 = lastValue(ema200Arr);

  if (!Number.isFinite(ema21)) {
    throw new Error(`EMA21 indisponivel para BTC ${config.timeframe}`);
  }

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

  const bullishScenario = buildScenario({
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
  });
  const bearishScenario = buildScenario({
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
  });

  const analysis = {
    direction,
    strength: Math.max(scores.bullScore, scores.bearScore),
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
    lastClose: last.close,
    atr,
  };

  return {
    label: config.label,
    timeframe: config.timeframe,
    lastClose: last.close,
    lastClosedAt: new Date(last.time).toISOString(),
    direction,
    strength: analysis.strength,
    bullScore: scores.bullScore,
    bearScore: scores.bearScore,
    biasScore: scores.bullScore - scores.bearScore,
    ema: analysis.ema,
    rsi,
    macd: {
      value: macd.macd,
      signal: macd.signal,
      histogram: macd.histogram,
    },
    volume: analysis.volume,
    volumeRatio: analysis.volumeRatio,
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
    atr,
    bullishScenario,
    bearishScenario,
    reading: buildTimeframeReading({ config, analysis, bullishScenario, bearishScenario }),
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

  const addPair = (bullCondition, bearCondition, points) => {
    max += points;
    if (bullCondition) bull += points;
    else if (bearCondition) bear += points;
  };

  addPair(ctx.close > ctx.ema21, ctx.close < ctx.ema21, 14);

  if (Number.isFinite(ctx.ema50)) {
    addPair(ctx.close > ctx.ema50, ctx.close < ctx.ema50, 14);
  }

  if (Number.isFinite(ctx.ema200)) {
    addPair(ctx.close > ctx.ema200, ctx.close < ctx.ema200, 12);
  }

  if (Number.isFinite(ctx.ema50)) {
    addPair(ctx.ema21 > ctx.ema50, ctx.ema21 < ctx.ema50, 10);
  }
  addPair(ctx.ema21 > ctx.ema21Prev, ctx.ema21 < ctx.ema21Prev, 8);
  addPair(ctx.rsi >= 55, ctx.rsi <= 45, 12);
  addPair(ctx.macd.histogram > 0, ctx.macd.histogram < 0, 10);
  addPair(['HH/HL', 'BOS_ALTA'].includes(ctx.structure), ['LH/LL', 'BOS_BAIXA'].includes(ctx.structure), 14);
  addPair(ctx.volumeRatio >= 1.15 && ctx.close > ctx.previousClose, ctx.volumeRatio >= 1.15 && ctx.close < ctx.previousClose, 6);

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

function buildTimeframeReading({ config, analysis, bullishScenario, bearishScenario }) {
  const isBull = analysis.direction === 'ALTA';
  const isBear = analysis.direction === 'BAIXA';
  const scenario = isBear ? bearishScenario : bullishScenario;
  const bias = isBull ? 'LONG' : isBear ? 'SHORT' : 'NEUTRO';
  const status = scenario.met ? 'CENARIO_ATIVO' : 'EM_OBSERVACAO';
  const emaPosition = analysis.lastClose >= analysis.ema.ema21 ? 'acima' : 'abaixo';
  const macdPosition = analysis.macd.histogram > 0 ? 'positivo' : analysis.macd.histogram < 0 ? 'negativo' : 'neutro';
  const volumeText = analysis.volumeRatio >= 1.15
    ? `${analysis.volumeRatio.toFixed(2)}x a media de 20 candles`
    : analysis.volumeRatio < 0.75
      ? `fraco, em ${analysis.volumeRatio.toFixed(2)}x a media de 20 candles`
      : `normal, em ${analysis.volumeRatio.toFixed(2)}x a media de 20 candles`;
  const bullishStructure = ['HH/HL', 'BOS_ALTA'].includes(analysis.structure);
  const bearishStructure = ['LH/LL', 'BOS_BAIXA'].includes(analysis.structure);
  const counterTrendCorrection = (isBear && bullishStructure) || (isBull && bearishStructure);

  const candidates = isBear
    ? [analysis.resistance, analysis.ema.ema21, analysis.ema.ema50].filter(level => Number.isFinite(level) && level > analysis.lastClose)
    : [analysis.support, analysis.ema.ema21, analysis.ema.ema50].filter(level => Number.isFinite(level) && level < analysis.lastClose);
  const anchor = candidates.length
    ? (isBear ? Math.min(...candidates) : Math.max(...candidates))
    : (isBear ? analysis.resistance : analysis.support);
  const padding = Math.max(analysis.atr * 0.2, anchor * 0.0025);
  const interestZone = isBull || isBear
    ? { low: Math.max(0, anchor - padding), high: anchor + padding }
    : { low: analysis.support, high: analysis.resistance };

  const structureText = analysis.structureDetails.toLowerCase();
  const narrative = isBull
    ? `No ${config.label}, o BTC ${counterTrendCorrection ? 'mostra reacao de alta contra uma estrutura ainda baixista' : 'mantem vies de alta'}: ${structureText}. O preco fechou ${emaPosition} da EMA21, o RSI esta em ${analysis.rsi.toFixed(1)} e o MACD segue ${macdPosition}. O volume do ultimo candle fechado esta ${volumeText}. A melhor leitura e observar a defesa da regiao de interesse antes de considerar continuacao; comprar longe dela aumenta o risco de pullback.`
    : isBear
      ? `No ${config.label}, o BTC ${counterTrendCorrection ? 'esta em correcao de baixa, mas a estrutura maior desse timeframe ainda favorece alta' : 'mantem vies de baixa'}: ${structureText}. O preco fechou ${emaPosition} da EMA21, o RSI esta em ${analysis.rsi.toFixed(1)} e o MACD segue ${macdPosition}. O volume do ultimo candle fechado esta ${volumeText}. A continuacao de queda precisa perder suporte com fechamento; vender diretamente sobre suporte aumenta o risco de repique.`
      : `No ${config.label}, o BTC esta sem direcao confirmada entre suporte e resistencia. O preco fechou ${emaPosition} da EMA21, o RSI esta em ${analysis.rsi.toFixed(1)} e o MACD esta ${macdPosition}. O volume do ultimo candle fechado esta ${volumeText}. Enquanto uma borda nao romper com fechamento, a leitura correta e observacao, nao entrada direcional.`;

  const action = isBull
    ? bullishScenario.met
      ? `O gatilho de alta fechou confirmado. Evitar perseguir o preco; preferir reteste e defesa da zona ${formatZone(interestZone)}.`
      : `Esperar defesa da zona ${formatZone(interestZone)} ou fechamento acima de ${formatPrice(bullishScenario.trigger)}. Sem isso, o long ainda nao esta confirmado.`
    : isBear
      ? bearishScenario.met
        ? `O gatilho de baixa fechou confirmado. Evitar vender esticado; preferir repique e rejeicao na zona ${formatZone(interestZone)}.`
        : `Esperar rejeicao na zona ${formatZone(interestZone)} ou fechamento abaixo de ${formatPrice(bearishScenario.trigger)}. Sem isso, o short ainda nao esta confirmado.`
      : `Esperar fechamento fora do range ${formatPrice(analysis.support)} - ${formatPrice(analysis.resistance)} e, de preferencia, reteste da borda rompida.`;

  const risk = counterTrendCorrection
    ? `Movimento contra a estrutura ${analysis.structure}: pode ser apenas correcao e exige confirmacao adicional.`
    : analysis.volumeRatio < 0.75
    ? 'Volume fraco: aumenta a chance de falso rompimento.'
    : isBull && analysis.macd.histogram < 0
      ? 'MACD ainda negativo: a alta pode ser apenas repique ou pullback incompleto.'
      : isBear && analysis.macd.histogram > 0
        ? 'MACD ainda positivo: a queda pode ser apenas correcao dentro de estrutura maior.'
        : 'O cenario depende do fechamento do candle e da defesa ou perda da zona indicada.';

  return {
    title: `BTC ${config.label} - ${counterTrendCorrection ? 'movimento corretivo' : isBull ? 'vies de alta' : isBear ? 'vies de baixa' : 'zona de decisao'}`,
    bias,
    status,
    narrative,
    interestZone,
    confirmation: isBear ? bearishScenario.condition : isBull ? bullishScenario.condition : action,
    invalidation: isBull || isBear ? scenario.invalidation : null,
    target: isBull || isBear ? scenario.target : null,
    action,
    risk,
    evidence: [
      { label: 'Estrutura', value: analysis.structure },
      { label: 'EMA21', value: `${emaPosition} (${formatPrice(analysis.ema.ema21)})` },
      { label: 'RSI 14', value: analysis.rsi.toFixed(1) },
      { label: 'MACD', value: macdPosition },
      { label: 'Volume', value: `${analysis.volumeRatio.toFixed(2)}x` },
    ],
  };
}

function formatZone(zone) {
  return `${formatPrice(zone.low)} - ${formatPrice(zone.high)}`;
}

function formatCompassOutput(timeframes) {
  const { fourHour, daily, weekly, monthly } = timeframes;
  const weightedBull = weightedAverage('bullScore', timeframes);
  const weightedBear = weightedAverage('bearScore', timeframes);
  const diff = weightedBull - weightedBear;
  const status = diff >= 10 ? 'BULLISH' : diff <= -10 ? 'BEARISH' : 'NEUTRO';
  const probabilities = buildProbabilities(diff);

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      direction: status === 'BULLISH' ? 'ALTA' : status === 'BEARISH' ? 'BAIXA' : 'LATERAL',
      strength: Math.round(Math.max(weightedBull, weightedBear)),
      bullScore: Math.round(weightedBull),
      bearScore: Math.round(weightedBear),
      status,
      explanation: buildSummaryExplanation(status, daily, weekly, monthly, fourHour),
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

function buildSummaryExplanation(status, daily, weekly, monthly, fourHour) {
  if (status === 'BULLISH') {
    return `Vies macro comprador: mensal ${monthly.direction}, semanal ${weekly.direction}, diario ${daily.direction}. O 4H esta ${fourHour.direction} e serve apenas para timing. Melhor compra vem em rompimento confirmado ou reteste defendido.`;
  }

  if (status === 'BEARISH') {
    return `Vies macro vendedor: mensal ${monthly.direction}, semanal ${weekly.direction}, diario ${daily.direction}. O 4H esta ${fourHour.direction} e serve apenas para timing. Melhor venda vem em perda de suporte com momentum, nao em lateralizacao.`;
  }

  return `BTC em zona de decisao: mensal ${monthly.direction}, semanal ${weekly.direction}, diario ${daily.direction} e 4H ${fourHour.direction}. Aguardar rompimento/perda dos gatilhos por timeframe.`;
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

export const macroCompassTestables = {
  buildTimeframeReading,
  dropOpenCandle,
  getCurrentPeriodStart,
};
