import { getAndrosMovementThresholds } from './androsIntelligentConfig.js';

const RANGE_ADX_MAX = 18;
const STRONG_ADX_MIN = 22;
const VOLUME_BREAKOUT_MIN = 1.2;

export function classifyAndrosIntelligentEvents(snapshot) {
  const tf = snapshot?.primaryTimeframe || '15m';
  const primary = snapshot?.timeframes?.[tf] || snapshot?.timeframes?.['15m'];
  if (!primary?.ohlcv?.close) return [];

  const events = [];
  const context = buildContext(snapshot.timeframes);
  const price = Number(primary.price || primary.ohlcv.close);
  const rsi = Number(primary.rsi);
  const macdHist = Number(primary.macd?.histogram);
  const adx = Number(primary.adx?.value);
  const volumeRatio = Number(primary.volumeRatio || 0);
  const bodyRead = readCandle(primary.ohlcv);
  const nearSupport = Number(primary.distanceToSupportPct) < 1.2;
  const nearResistance = Number(primary.distanceToResistancePct) < 1.2;
  const trend = String(primary.trend || '');
  const structureBias = primary.structure?.bias || 'mixed';
  const emaState = classifyEmaState(primary);

  const thresholds = getAndrosMovementThresholds(snapshot?.market);

  if (isStrongObservedMove({ bodyRead, volumeRatio, thresholds })) {
    const direction = bodyRead.direction === 'bullish' ? 'up' : 'down';
    events.push(event(`observed_strong_${direction}_move`, price, 0.7, 'Movimento forte observado em candle fechado; registrar o que indicadores e timeframes mostravam antes do deslocamento.', {
      context, direction, bodyRead, volumeRatio, adx, trend, structureBias, emaState
    }));
  }

  if (isRange(primary, adx)) {
    events.push(event('range_rotation', price, 0.5, 'Preco em range/rotacao; bordas e falso rompimento importam mais que direcao.', {
      context, adx, volumeRatio, candleMove: bodyRead.move
    }));
  }

  if (isPullbackInTrend({ trend, structureBias, emaState, price, primary, rsi })) {
    const direction = /bullish/.test(trend) ? 'up' : 'down';
    events.push(event(`pullback_trend_${direction}`, price, 0.58, 'Pullback dentro de tendencia; observar se retoma direcao ou perde estrutura.', {
      context, direction, trend, emaState, rsi, distanceToSupportPct: primary.distanceToSupportPct, distanceToResistancePct: primary.distanceToResistancePct
    }));
  }

  if (isBreakoutConfirmed({ primary, bodyRead, volumeRatio, adx, structureBias, thresholds })) {
    const direction = bodyRead.direction === 'bullish' ? 'up' : 'down';
    events.push(event(direction === 'up' ? 'breakout_confirmed' : 'breakdown_confirmed', price, 0.64, 'Rompimento com candle fechado, volume e expansao/forca suficientes; observar sustentacao e reteste.', {
      context, direction, bodyRead, volumeRatio, adx
    }));
  }

  if (isFalseBreakout({ primary, bodyRead, nearSupport, nearResistance })) {
    const direction = bodyRead.move === 'upper_rejection_at_resistance' ? 'down' : 'up';
    events.push(event(`false_breakout_${direction}`, price, 0.62, 'Rompimento/rejeicao com pavio relevante; observar movimento contrario e retorno para dentro da zona.', {
      context, direction, bodyRead, nearSupport, nearResistance, volumeRatio
    }));
  }

  if (isReversalConfirmed({ structureBias, rsi, macdHist, bodyRead, volumeRatio, trend })) {
    const direction = structureBias === 'bullish' ? 'up' : 'down';
    events.push(event(direction === 'up' ? 'reversal_up_confirmed' : 'reversal_down_confirmed', price, 0.66, 'Reversao com estrutura, momentum e candle alinhados; observar continuidade e reteste.', {
      context, direction, rsi, macdHist, bodyRead, volumeRatio
    }));
  }

  if (isExhaustionMove({ rsi, bodyRead, nearSupport, nearResistance, volumeRatio, trend })) {
    const direction = nearResistance || rsi > 70 ? 'down' : 'up';
    events.push(event(direction === 'down' ? 'exhaustion_up' : 'exhaustion_down', price, 0.56, 'Movimento esticado com rejeicao/exaustao; observar perda de continuidade antes de concluir reversao.', {
      context, direction, rsi, bodyRead, nearSupport, nearResistance, volumeRatio
    }));
  }

  return dedupe(events);
}

export function classifyAndrosIntelligentStateTransitions(currentSnapshot, previousSnapshot) {
  const tf = currentSnapshot?.primaryTimeframe || '15m';
  const current = currentSnapshot?.timeframes?.[tf] || currentSnapshot?.timeframes?.['15m'];
  const previous = previousSnapshot?.timeframes?.[tf] || previousSnapshot?.timeframes?.['15m'];
  if (!current?.ohlcv?.close || !previous?.ohlcv?.close) return [];

  const events = [];
  const context = buildContext(currentSnapshot.timeframes);
  const price = Number(current.price || current.ohlcv.close);
  const currentRead = readCandle(current.ohlcv);
  const previousRead = readCandle(previous.ohlcv);
  const delta = buildStateDelta(current, previous);
  const currentEmaState = classifyEmaState(current);
  const previousEmaState = classifyEmaState(previous);
  const nearSupport = Number(current.distanceToSupportPct) < 1.2;
  const nearResistance = Number(current.distanceToResistancePct) < 1.2;

  if (isDowntrendWeakening({ current, previous, delta, currentRead, nearSupport })) {
    events.push(event('downtrend_weakening', price, 0.55, 'Queda ainda existe, mas indicadores/candle mostram perda de forca vendedora; registrar se antecede fundo, repique ou reversao.', {
      context, delta, currentRead, previousRead, nearSupport, currentEmaState, previousEmaState
    }));
  }

  if (isBottomReaction({ current, previous, delta, currentRead, nearSupport })) {
    events.push(event('bottom_reaction_watch', price, 0.57, 'Preco reagiu em suporte/fundo com melhora de momentum; observar se vira reversao real ou apenas repique fraco.', {
      context, delta, currentRead, previousRead, nearSupport, currentEmaState, previousEmaState
    }));
  }

  if (isBullishReversalAttempt({ current, previous, delta, currentRead, currentEmaState, previousEmaState })) {
    events.push(event('reversal_attempt_up', price, 0.6, 'Tentativa de reversao para alta: candle/momentum melhoraram apos contexto fraco. Registrar outcome antes de tratar como padrao.', {
      context, delta, currentRead, previousRead, currentEmaState, previousEmaState
    }));
  }

  if (isUptrendWeakening({ current, previous, delta, currentRead, nearResistance })) {
    events.push(event('uptrend_weakening', price, 0.55, 'Alta ainda existe, mas indicadores/candle mostram perda de forca compradora; registrar se antecede topo, correcao ou reversao.', {
      context, delta, currentRead, previousRead, nearResistance, currentEmaState, previousEmaState
    }));
  }

  if (isTopReaction({ current, previous, delta, currentRead, nearResistance })) {
    events.push(event('top_reaction_watch', price, 0.57, 'Preco rejeitou resistencia/topo com piora de momentum; observar se vira reversao real ou apenas pausa.', {
      context, delta, currentRead, previousRead, nearResistance, currentEmaState, previousEmaState
    }));
  }

  if (isBearishReversalAttempt({ current, previous, delta, currentRead, currentEmaState, previousEmaState })) {
    events.push(event('reversal_attempt_down', price, 0.6, 'Tentativa de reversao para baixa: candle/momentum pioraram apos contexto forte. Registrar outcome antes de tratar como padrao.', {
      context, delta, currentRead, previousRead, currentEmaState, previousEmaState
    }));
  }

  return dedupe(events);
}

function event(eventType, price, confidenceInitial, hypothesis, evidence) {
  return { eventType, price, confidenceInitial, hypothesis, evidence };
}

function isRange(primary, adx) {
  return primary.trend === 'range' || (Number.isFinite(adx) && adx < RANGE_ADX_MAX && primary.volatility !== 'expanding');
}

function isStrongObservedMove({ bodyRead, volumeRatio, thresholds }) {
  if (!['bullish', 'bearish'].includes(bodyRead.direction)) return false;
  const strongBody = bodyRead.bodyPct >= thresholds.strongBodyPct;
  const wideRange = bodyRead.rangePct >= thresholds.wideRangePct;
  const extremeMove = bodyRead.bodyPct >= thresholds.extremeBodyPct || bodyRead.rangePct >= thresholds.extremeRangePct;
  return extremeMove || (strongBody && wideRange && volumeRatio >= 0.9);
}

function buildStateDelta(current, previous) {
  const currentClose = Number(current?.ohlcv?.close ?? current?.price);
  const previousClose = Number(previous?.ohlcv?.close ?? previous?.price);
  return {
    pricePct: pctChange(currentClose, previousClose),
    rsi: numberOrNull(current?.rsi) - numberOrNull(previous?.rsi),
    macdHistogram: numberOrNull(current?.macd?.histogram) - numberOrNull(previous?.macd?.histogram),
    adx: numberOrNull(current?.adx?.value) - numberOrNull(previous?.adx?.value),
    volumeRatio: numberOrNull(current?.volumeRatio) - numberOrNull(previous?.volumeRatio),
    trendFrom: previous?.trend || 'unknown',
    trendTo: current?.trend || 'unknown',
    structureFrom: previous?.structure?.bias || 'unknown',
    structureTo: current?.structure?.bias || 'unknown'
  };
}

function isDowntrendWeakening({ current, previous, delta, currentRead, nearSupport }) {
  const bearishContext = /bearish/.test(String(current.trend)) || current.structure?.bias === 'bearish' || /bearish/.test(String(previous.trend));
  const momentumImproving = delta.rsi >= 3 || delta.macdHistogram > 0.02;
  const sellersFading = currentRead.direction !== 'bearish' || currentRead.lowerWickPct > currentRead.bodyPct || nearSupport;
  const stillBelowNeutral = Number(current.rsi) < 52 || classifyEmaState(current) !== 'bullish';
  return bearishContext && momentumImproving && sellersFading && stillBelowNeutral;
}

function isBottomReaction({ current, previous, delta, currentRead, nearSupport }) {
  const previousWeak = Number(previous.rsi) < 42 || previous.structure?.bias === 'bearish' || /bearish/.test(String(previous.trend));
  const reaction = currentRead.direction === 'bullish' || currentRead.move === 'lower_rejection_at_support';
  const momentumImproving = delta.rsi >= 4 || delta.macdHistogram > 0.03;
  return previousWeak && nearSupport && reaction && momentumImproving;
}

function isBullishReversalAttempt({ current, previous, delta, currentRead, currentEmaState, previousEmaState }) {
  const wasWeak = /bearish|range/.test(String(previous.trend)) || previous.structure?.bias === 'bearish' || previousEmaState === 'bearish';
  const improvingStructure = current.structure?.bias === 'bullish' || currentEmaState === 'bullish' || Number(current.rsi) > 50 || Number(current.macd?.histogram) > 0;
  const bullishCandle = currentRead.direction === 'bullish' && currentRead.bodyPct >= 0.2;
  return wasWeak && improvingStructure && bullishCandle && (delta.rsi > 0 || delta.macdHistogram > 0);
}

function isUptrendWeakening({ current, previous, delta, currentRead, nearResistance }) {
  const bullishContext = /bullish/.test(String(current.trend)) || current.structure?.bias === 'bullish' || /bullish/.test(String(previous.trend));
  const momentumWeakening = delta.rsi <= -3 || delta.macdHistogram < -0.02;
  const buyersFading = currentRead.direction !== 'bullish' || currentRead.upperWickPct > currentRead.bodyPct || nearResistance;
  const stillAboveNeutral = Number(current.rsi) > 48 || classifyEmaState(current) !== 'bearish';
  return bullishContext && momentumWeakening && buyersFading && stillAboveNeutral;
}

function isTopReaction({ current, previous, delta, currentRead, nearResistance }) {
  const previousStrong = Number(previous.rsi) > 58 || previous.structure?.bias === 'bullish' || /bullish/.test(String(previous.trend));
  const rejection = currentRead.direction === 'bearish' || currentRead.move === 'upper_rejection_at_resistance';
  const momentumWeakening = delta.rsi <= -4 || delta.macdHistogram < -0.03;
  return previousStrong && nearResistance && rejection && momentumWeakening;
}

function isBearishReversalAttempt({ current, previous, delta, currentRead, currentEmaState, previousEmaState }) {
  const wasStrong = /bullish|range/.test(String(previous.trend)) || previous.structure?.bias === 'bullish' || previousEmaState === 'bullish';
  const weakeningStructure = current.structure?.bias === 'bearish' || currentEmaState === 'bearish' || Number(current.rsi) < 50 || Number(current.macd?.histogram) < 0;
  const bearishCandle = currentRead.direction === 'bearish' && currentRead.bodyPct >= 0.2;
  return wasStrong && weakeningStructure && bearishCandle && (delta.rsi < 0 || delta.macdHistogram < 0);
}

function isPullbackInTrend({ trend, structureBias, emaState, price, primary, rsi }) {
  const ema21 = Number(primary.emas?.ema21);
  if (!Number.isFinite(ema21) || !Number.isFinite(price)) return false;
  const distanceToEma21Pct = Math.abs(price - ema21) / price * 100;
  const nearEma21 = distanceToEma21Pct <= 1.2;
  const bullishPullback = /bullish/.test(trend) && structureBias === 'bullish' && emaState !== 'bearish' && nearEma21 && rsi >= 45;
  const bearishPullback = /bearish/.test(trend) && structureBias === 'bearish' && emaState !== 'bullish' && nearEma21 && rsi <= 55;
  return bullishPullback || bearishPullback;
}

function isBreakoutConfirmed({ primary, bodyRead, volumeRatio, adx, structureBias, thresholds }) {
  if (volumeRatio < VOLUME_BREAKOUT_MIN || adx < STRONG_ADX_MIN) return false;
  if (bodyRead.bodyPct < thresholds.strongBodyPct * 0.55 || bodyRead.rangePct < thresholds.wideRangePct * 0.5) return false;
  const bullish = bodyRead.direction === 'bullish' && structureBias === 'bullish' && Number(primary.distanceToResistancePct) < 1.8;
  const bearish = bodyRead.direction === 'bearish' && structureBias === 'bearish' && Number(primary.distanceToSupportPct) < 1.8;
  return bullish || bearish;
}

function isFalseBreakout({ bodyRead, nearSupport, nearResistance }) {
  return bodyRead.move === 'upper_rejection_at_resistance' && nearResistance
    || bodyRead.move === 'lower_rejection_at_support' && nearSupport;
}

function isReversalConfirmed({ structureBias, rsi, macdHist, bodyRead, volumeRatio, trend }) {
  const fromBearishToBullish = structureBias === 'bullish' && /bearish|range/.test(trend) && rsi > 52 && macdHist > 0 && bodyRead.direction === 'bullish';
  const fromBullishToBearish = structureBias === 'bearish' && /bullish|range/.test(trend) && rsi < 48 && macdHist < 0 && bodyRead.direction === 'bearish';
  return volumeRatio >= 1 && (fromBearishToBullish || fromBullishToBearish);
}

function isExhaustionMove({ rsi, bodyRead, nearSupport, nearResistance, volumeRatio, trend }) {
  const upperExhaustion = /bullish/.test(trend) && rsi > 68 && nearResistance && bodyRead.upperWickPct > bodyRead.bodyPct && volumeRatio >= 1;
  const lowerExhaustion = /bearish/.test(trend) && rsi < 32 && nearSupport && bodyRead.lowerWickPct > bodyRead.bodyPct && volumeRatio >= 1;
  return upperExhaustion || lowerExhaustion;
}

function classifyEmaState(data) {
  const price = Number(data?.price || data?.ohlcv?.close);
  const ema9 = Number(data?.emas?.ema9);
  const ema21 = Number(data?.emas?.ema21);
  if (![price, ema9, ema21].every(Number.isFinite)) return 'unknown';
  if (price > ema21 && ema9 > ema21) return 'bullish';
  if (price < ema21 && ema9 < ema21) return 'bearish';
  return 'mixed';
}

function readCandle(candle) {
  const open = Number(candle?.open);
  const high = Number(candle?.high);
  const low = Number(candle?.low);
  const close = Number(candle?.close);
  if (![open, high, low, close].every(Number.isFinite) || close <= 0) {
    return { direction: 'unknown', move: 'unknown', bodyPct: 0, rangePct: 0, upperWickPct: 0, lowerWickPct: 0 };
  }
  const body = Math.abs(close - open);
  const range = Math.max(0, high - low);
  const upper = high - Math.max(open, close);
  const lower = Math.min(open, close) - low;
  const bodyPct = body / close * 100;
  const rangePct = range / close * 100;
  const upperWickPct = upper / close * 100;
  const lowerWickPct = lower / close * 100;
  const direction = close > open ? 'bullish' : close < open ? 'bearish' : 'doji';
  const signedBodyPct = ((close - open) / open) * 100;
  let move = `${direction}_normal`;
  if (upperWickPct > bodyPct * 1.35) move = 'upper_rejection_at_resistance';
  if (lowerWickPct > bodyPct * 1.35) move = 'lower_rejection_at_support';
  if (bodyPct >= 0.45 && rangePct >= 0.6) move = direction === 'bullish' ? 'bullish_impulse' : 'bearish_impulse';
  return { direction, move, bodyPct, signedBodyPct, rangePct, upperWickPct, lowerWickPct };
}

function pctChange(current, previous) {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

function numberOrNull(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function buildContext(timeframes) {
  return Object.entries(timeframes || {}).map(([timeframe, data]) => ({
    timeframe,
    trend: data.trend,
    rsi: data.rsi,
    structure: data.structure?.bias,
    volatility: data.volatility
  }));
}

function dedupe(events) {
  const seen = new Set();
  return events.filter(item => {
    if (seen.has(item.eventType)) return false;
    seen.add(item.eventType);
    return true;
  });
}
