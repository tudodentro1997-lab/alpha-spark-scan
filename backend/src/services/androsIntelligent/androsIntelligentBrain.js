import {
  calcADX,
  calcATR,
  calcBollingerBands,
  calcEMA,
  calcMACD,
  calcOBV,
  calcRSI,
  calcVolumeMomentum
} from '../analysis/indicators.js';
import { detectPatterns } from '../analysis/patternEngine.js';
import {
  classifyAndrosIntelligentEvents,
  classifyAndrosIntelligentStateTransitions
} from './androsIntelligentEventClassifier.js';
import { getAndrosMovementThresholds } from './androsIntelligentConfig.js';

const TF_WEIGHT = { '1m': 1, '5m': 2, '15m': 3, '1h': 4, '4h': 5, '1d': 6 };

function lastValid(values) {
  if (!Array.isArray(values)) return null;
  for (let i = values.length - 1; i >= 0; i -= 1) {
    if (typeof values[i] === 'number' && Number.isFinite(values[i])) return values[i];
  }
  return null;
}

function avg(values) {
  const nums = (values || []).filter(v => typeof v === 'number' && Number.isFinite(v));
  return nums.length ? nums.reduce((sum, v) => sum + v, 0) / nums.length : null;
}

export function buildAndrosIntelligentSnapshot({ market, symbol, candlesByTimeframe, primaryTimeframe = '15m', timestamp = new Date() }) {
  const timeframes = {};

  for (const [timeframe, candles] of Object.entries(candlesByTimeframe || {})) {
    if (!Array.isArray(candles) || candles.length < 35) continue;
    const closes = candles.map(c => Number(c.close)).filter(Number.isFinite);
    if (closes.length < 35) continue;

    const lastCandle = candles[candles.length - 1];
    const ema9 = lastValid(calcEMA(closes, 9));
    const ema21 = lastValid(calcEMA(closes, 21));
    const ema50 = lastValid(calcEMA(closes, 50));
    const ema200 = lastValid(calcEMA(closes, 200));
    const rsi = calcRSI(closes, 14);
    const macd = calcMACD(closes);
    const adx = calcADX(candles, 14);
    const atr = calcATR(candles, 14);
    const bollinger = calcBollingerBands(closes, 20);
    const obv = calcOBV(candles);
    const volumeAvg = avg(candles.slice(-20).map(c => c.volume));
    const supportZones = buildZones(candles, 'support');
    const resistanceZones = buildZones(candles, 'resistance');
    const pattern = safeDetectPattern(candles, timeframe);
    const candlePattern = detectCandlePattern(candles);
    const structure = detectMarketStructure(candles);
    const trend = classifyTrend({ lastClose: lastCandle.close, ema21, ema50, ema200, structure });
    const volatility = classifyVolatility({ atr, close: lastCandle.close, bollinger });
    const volumeMomentum = calcVolumeMomentum(candles.slice(-20));

    timeframes[timeframe] = {
      price: lastCandle.close,
      ohlcv: lastCandle,
      rsi,
      macd,
      adx,
      atr,
      emas: { ema9, ema21, ema50, ema200 },
      bollinger,
      obv,
      volume: lastCandle.volume,
      volumeAvg,
      volumeRatio: volumeAvg ? lastCandle.volume / volumeAvg : null,
      supportZones,
      resistanceZones,
      distanceToSupportPct: distanceToNearestZonePct(lastCandle.close, supportZones),
      distanceToResistancePct: distanceToNearestZonePct(lastCandle.close, resistanceZones),
      pattern,
      candlePattern,
      structure,
      trend,
      volatility,
      buyPressure: volumeMomentum > 0 ? volumeMomentum : 0,
      sellPressure: volumeMomentum < 0 ? Math.abs(volumeMomentum) : 0
    };
  }

  const primary = timeframes[primaryTimeframe] || timeframes['15m'] || Object.values(timeframes)[0] || {};
  return {
    market,
    symbol,
    timestamp,
    primaryTimeframe,
    timeframes,
    liquidity: {
      proxyVolume: primary.volume ?? null,
      proxyVolumeAvg: primary.volumeAvg ?? null,
      volumeRatio: primary.volumeRatio ?? null
    },
    buyPressure: primary.buyPressure ?? null,
    sellPressure: primary.sellPressure ?? null,
    volatilityState: primary.volatility || 'unknown',
    hypothesisSeed: buildHypothesisSeed(timeframes)
  };
}

export function detectAndrosIntelligentObservations(snapshot, previousSnapshot = null) {
  const tf = snapshot?.primaryTimeframe || '15m';
  const primary = snapshot?.timeframes?.[tf] || snapshot?.timeframes?.['15m'];
  if (!primary?.ohlcv?.close) return [];

  const events = [];
  const context = buildMultiTimeframeContext(snapshot.timeframes);
  const price = primary.ohlcv.close;
  const volumeConfirmed = Number(primary.volumeRatio || 0) >= 1.25;
  const rsi = Number(primary.rsi);
  const macdHist = Number(primary.macd?.histogram);
  const adxValue = Number(primary.adx?.value);

  if (primary.trend === 'range' || (adxValue && adxValue < 18 && primary.volatility !== 'expanding')) {
    events.push(buildObservation(snapshot, 'lateralization', price, 0.38, 'Preco em lateralizacao; ADX/estrutura ainda nao sustentam direcao.', { context }));
  }

  if (primary.candlePattern?.type === 'bearish_rejection' && primary.distanceToResistancePct != null && primary.distanceToResistancePct < 1.2) {
    events.push(buildObservation(snapshot, 'rejection_resistance', price, 0.58, 'Rejeicao em resistencia com pavio superior; observar se vira queda ou falso alarme.', { context, volumeConfirmed }));
  }

  if (primary.candlePattern?.type === 'bullish_rejection' && primary.distanceToSupportPct != null && primary.distanceToSupportPct < 1.2) {
    events.push(buildObservation(snapshot, 'rejection_support', price, 0.58, 'Rejeicao em suporte com pavio inferior; observar se vira reversao ou apenas repique.', { context, volumeConfirmed }));
  }

  if (rsi < 50 && (macdHist < 0 || /bearish/.test(String(primary.trend))) && primary.structure?.bias === 'bearish') {
    events.push(buildObservation(snapshot, 'start_down_move', price, volumeConfirmed ? 0.66 : 0.52, 'RSI abaixo de 50, MACD negativo e estrutura perdendo forca; hipotese de inicio/continuidade de queda.', { context, volumeConfirmed }));
  }

  if (rsi > 50 && (macdHist > 0 || /bullish/.test(String(primary.trend))) && primary.structure?.bias === 'bullish') {
    events.push(buildObservation(snapshot, 'start_up_move', price, volumeConfirmed ? 0.66 : 0.52, 'RSI acima de 50, MACD positivo e estrutura ganhando forca; hipotese de inicio/continuidade de alta.', { context, volumeConfirmed }));
  }

  if (primary.volatility === 'compressed') {
    events.push(buildObservation(snapshot, 'volatility_compression', price, 0.44, 'ATR/Bollinger indicam compressao; padrao ainda precisa de expansao posterior.', { context }));
  }

  if (primary.volatility === 'expanding' && volumeConfirmed) {
    events.push(buildObservation(snapshot, 'volatility_expansion', price, 0.57, 'Volatilidade expandindo com volume acima da media; registrar direcao e continuidade posterior.', { context }));
  }

  if (primary.pattern?.name) {
    events.push(buildObservation(snapshot, 'chart_pattern_detected', price, 0.5, `Padrao grafico detectado: ${primary.pattern.name}. Aguardar confirmacao/rejeicao posterior.`, { context, pattern: primary.pattern }));
  }

  const classified = classifyAndrosIntelligentEvents(snapshot)
    .map(item => buildObservation(
      snapshot,
      item.eventType,
      item.price ?? price,
      item.confidenceInitial ?? 0.5,
      item.hypothesis,
      item.evidence || {}
    ));
  events.push(...classified);

  const transitions = classifyAndrosIntelligentStateTransitions(snapshot, previousSnapshot)
    .map(item => buildObservation(
      snapshot,
      item.eventType,
      item.price ?? price,
      item.confidenceInitial ?? 0.5,
      item.hypothesis,
      item.evidence || {}
    ));
  events.push(...transitions);

  return dedupeEvents(events);
}

export function evaluateAndrosIntelligentOutcome(observation, futureCandles, options = {}) {
  const candles = Array.isArray(futureCandles) ? futureCandles : [];
  if (!observation || candles.length < 2) return null;
  const startPrice = Number(observation.price);
  if (!Number.isFinite(startPrice) || startPrice <= 0) return null;

  const after = candles[Math.min(candles.length - 1, Number(options.afterCandles || 5))];
  const priceAfter = Number(after?.close);
  if (!Number.isFinite(priceAfter)) return null;

  const highs = candles.map(c => Number(c.high)).filter(Number.isFinite);
  const lows = candles.map(c => Number(c.low)).filter(Number.isFinite);
  const maxUpPct = ((Math.max(...highs) - startPrice) / startPrice) * 100;
  const maxDownPct = ((Math.min(...lows) - startPrice) / startPrice) * 100;
  const movePct = ((priceAfter - startPrice) / startPrice) * 100;
  const type = String(observation.eventType || '');
  const expected = expectedDirectionForEvent(type);
  const threshold = Number(options.confirmThresholdPct || getAndrosMovementThresholds(observation.market).confirmThresholdPct);

  let confirmed = false;
  let failed = false;
  let inconclusive = false;
  if (expected === 'down') {
    confirmed = movePct <= -threshold || maxDownPct <= -threshold;
    failed = movePct >= threshold;
  } else if (expected === 'up') {
    confirmed = movePct >= threshold || maxUpPct >= threshold;
    failed = movePct <= -threshold;
  } else {
    inconclusive = Math.abs(movePct) < threshold;
    confirmed = !inconclusive && type.includes('volatility') && Math.abs(movePct) >= threshold;
  }
  if (!confirmed && !failed && !inconclusive) inconclusive = true;

  return {
    evaluatedAfterCandles: candles.length,
    evaluatedAfterMinutes: null,
    priceAtObservation: startPrice,
    priceAfter,
    movePct,
    maxFavorableMovePct: expected === 'down' ? Math.abs(Math.min(0, maxDownPct)) : Math.max(0, maxUpPct),
    maxAdverseMovePct: expected === 'down' ? Math.max(0, maxUpPct) : Math.abs(Math.min(0, maxDownPct)),
    confirmed,
    failed,
    inconclusive,
    outcomeLabel: confirmed ? `${type}_confirmed` : failed ? `${type}_failed` : `${type}_inconclusive`
  };
}

export function classifyLearnedPatternConfidence(occurrences, confirmationRate) {
  if (occurrences < 10) return { confidence: 'hypothesis', minSampleReached: false };
  if (occurrences < 30) return { confidence: 'low', minSampleReached: true };
  if (occurrences < 100) return { confidence: confirmationRate >= 0.58 ? 'medium' : 'low', minSampleReached: true };
  return { confidence: confirmationRate >= 0.62 ? 'high' : confirmationRate >= 0.55 ? 'medium' : 'low', minSampleReached: true };
}

function safeDetectPattern(candles, timeframe) {
  try {
    const patterns = detectPatterns(candles, {}, timeframe);
    const best = patterns?.[0];
    if (!best) return null;
    return {
      name: best.name || best.type,
      type: best.type || best.name,
      confidence: best.confidence ?? null,
      status: best.lifecycle?.status || best.status || 'detected'
    };
  } catch {
    return null;
  }
}

function buildZones(candles, type) {
  const slice = candles.slice(-80);
  const values = type === 'support' ? slice.map(c => c.low) : slice.map(c => c.high);
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (sorted.length < 10) return [];
  const pick = type === 'support' ? sorted.slice(0, 8) : sorted.slice(-8);
  const center = avg(pick);
  const width = Math.abs((Math.max(...pick) - Math.min(...pick)) || center * 0.002);
  return [{ low: center - width / 2, high: center + width / 2, center, touches: pick.length }];
}

function distanceToNearestZonePct(price, zones) {
  if (!Number.isFinite(price) || !Array.isArray(zones) || zones.length === 0) return null;
  const distances = zones.map(z => Math.abs(price - z.center) / price * 100);
  return Math.min(...distances);
}

function detectMarketStructure(candles) {
  const recent = candles.slice(-12);
  const highs = recent.map(c => c.high);
  const lows = recent.map(c => c.low);
  const firstHigh = highs.slice(0, 6);
  const lastHigh = highs.slice(6);
  const firstLow = lows.slice(0, 6);
  const lastLow = lows.slice(6);
  const higherHigh = Math.max(...lastHigh) > Math.max(...firstHigh);
  const higherLow = Math.min(...lastLow) > Math.min(...firstLow);
  const lowerHigh = Math.max(...lastHigh) < Math.max(...firstHigh);
  const lowerLow = Math.min(...lastLow) < Math.min(...firstLow);
  const bias = higherHigh && higherLow ? 'bullish' : lowerHigh && lowerLow ? 'bearish' : 'mixed';
  return { higherHigh, higherLow, lowerHigh, lowerLow, bias };
}

function classifyTrend({ lastClose, ema21, ema50, ema200, structure }) {
  if (ema21 && ema50 && lastClose > ema21 && ema21 > ema50 && structure?.bias === 'bullish') return 'bullish';
  if (ema21 && ema50 && lastClose < ema21 && ema21 < ema50 && structure?.bias === 'bearish') return 'bearish';
  if (ema200 && lastClose > ema200 && structure?.bias === 'bullish') return 'bullish_context';
  if (ema200 && lastClose < ema200 && structure?.bias === 'bearish') return 'bearish_context';
  return 'range';
}

function classifyVolatility({ atr, close, bollinger }) {
  const atrPct = atr && close ? (atr / close) * 100 : null;
  if (atrPct != null && atrPct < 0.35 && Number(bollinger?.bandwidth || 100) < 2.5) return 'compressed';
  if (atrPct != null && atrPct > 1.2) return 'expanding';
  return 'normal';
}

function detectCandlePattern(candles) {
  const c = candles.at(-1);
  if (!c) return null;
  const range = Math.max(0.00000001, c.high - c.low);
  const body = Math.abs(c.close - c.open);
  const upper = c.high - Math.max(c.open, c.close);
  const lower = Math.min(c.open, c.close) - c.low;
  if (upper / range > 0.45 && body / range < 0.45) return { type: 'bearish_rejection', label: 'Pavio superior/rejeicao' };
  if (lower / range > 0.45 && body / range < 0.45) return { type: 'bullish_rejection', label: 'Pavio inferior/rejeicao' };
  if (body / range > 0.7 && c.close > c.open) return { type: 'bullish_continuation', label: 'Candle comprador de deslocamento' };
  if (body / range > 0.7 && c.close < c.open) return { type: 'bearish_continuation', label: 'Candle vendedor de deslocamento' };
  return { type: 'neutral', label: 'Candle neutro' };
}

function buildMultiTimeframeContext(timeframes) {
  return Object.entries(timeframes || {})
    .sort(([a], [b]) => (TF_WEIGHT[a] || 0) - (TF_WEIGHT[b] || 0))
    .map(([timeframe, data]) => ({ timeframe, trend: data.trend, rsi: data.rsi, structure: data.structure?.bias, volatility: data.volatility }));
}

function buildHypothesisSeed(timeframes) {
  const context = buildMultiTimeframeContext(timeframes);
  const bearish = context.filter(c => /bearish/.test(String(c.trend))).length;
  const bullish = context.filter(c => /bullish/.test(String(c.trend))).length;
  if (bearish > bullish) return 'Contexto multi-timeframe inclina para fraqueza; observar continuidade ou reversao.';
  if (bullish > bearish) return 'Contexto multi-timeframe inclina para forca; observar continuidade ou exaustao.';
  return 'Contexto misto/lateral; observar rompimento, rejeicao ou compressao.';
}

function buildObservation(snapshot, eventType, price, confidenceInitial, hypothesis, extraEvidence = {}) {
  const primary = snapshot.timeframes[snapshot.primaryTimeframe] || snapshot.timeframes['15m'] || {};
  return {
    market: snapshot.market,
    symbol: snapshot.symbol,
    timestamp: snapshot.timestamp,
    primaryTimeframe: snapshot.primaryTimeframe,
    timeframesAnalyzed: Object.keys(snapshot.timeframes || {}),
    eventType,
    phase: 'during',
    price,
    hypothesis,
    evidence: {
      indicators: {
        rsi: primary.rsi ?? null,
        macd: primary.macd ?? null,
        adx: primary.adx ?? null,
        atr: primary.atr ?? null,
        emas: primary.emas ?? null,
        bollinger: primary.bollinger ?? null,
        obv: primary.obv ?? null,
        volumeRatio: primary.volumeRatio ?? null
      },
      candlePattern: primary.candlePattern ?? null,
      chartPattern: primary.pattern ?? null,
      structure: primary.structure ?? null,
      supportDistancePct: primary.distanceToSupportPct ?? null,
      resistanceDistancePct: primary.distanceToResistancePct ?? null,
      ...extraEvidence
    },
    confidenceInitial
  };
}

function dedupeEvents(events) {
  const seen = new Set();
  return events.filter(event => {
    const key = `${event.symbol}:${event.primaryTimeframe}:${event.eventType}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function expectedDirectionForEvent(type) {
  const value = String(type || '').toLowerCase();
  if (/downtrend_weakening|bottom_reaction_watch|reversal_attempt_up/.test(value)) return 'up';
  if (/uptrend_weakening|top_reaction_watch|reversal_attempt_down/.test(value)) return 'down';
  if (/observed_strong_down_move/.test(value)) return 'down';
  if (/observed_strong_up_move/.test(value)) return 'up';
  if (/exhaustion_up|false_breakout_down|breakdown|reversal_down|pullback_trend_down/.test(value)) return 'down';
  if (/exhaustion_down|false_breakout_up|breakout|reversal_up|pullback_trend_up/.test(value)) return 'up';
  if (/down|resistance|bearish|queda/.test(value)) return 'down';
  if (/up|support|bullish|alta/.test(value)) return 'up';
  return 'neutral';
}
