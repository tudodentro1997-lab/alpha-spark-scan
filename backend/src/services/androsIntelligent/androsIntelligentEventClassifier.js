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

  if (isBreakoutConfirmed({ primary, bodyRead, volumeRatio, adx, structureBias })) {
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

function event(eventType, price, confidenceInitial, hypothesis, evidence) {
  return { eventType, price, confidenceInitial, hypothesis, evidence };
}

function isRange(primary, adx) {
  return primary.trend === 'range' || (Number.isFinite(adx) && adx < RANGE_ADX_MAX && primary.volatility !== 'expanding');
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

function isBreakoutConfirmed({ primary, bodyRead, volumeRatio, adx, structureBias }) {
  if (volumeRatio < VOLUME_BREAKOUT_MIN || adx < STRONG_ADX_MIN) return false;
  if (bodyRead.bodyPct < 0.45 || bodyRead.rangePct < 0.6) return false;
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
  let move = `${direction}_normal`;
  if (upperWickPct > bodyPct * 1.35) move = 'upper_rejection_at_resistance';
  if (lowerWickPct > bodyPct * 1.35) move = 'lower_rejection_at_support';
  if (bodyPct >= 0.45 && rangePct >= 0.6) move = direction === 'bullish' ? 'bullish_impulse' : 'bearish_impulse';
  return { direction, move, bodyPct, rangePct, upperWickPct, lowerWickPct };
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
