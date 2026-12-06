import {
  calcADX,
  calcATR,
  calcBollingerBands,
  calcEMA,
  calcMACD,
  calcOBV,
  calcRSI,
  calcVWAP
} from './indicators.js';

import { usableCvdEvidence } from './cvdEvidence.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round1 = value => Number(Number(value || 0).toFixed(1));
const round2 = value => Number(Number(value || 0).toFixed(2));

function num(value, fallback = 0) {
  if (value == null || typeof value === 'boolean' || typeof value === 'object' || (typeof value === 'string' && !value.trim())) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeCandles(klines = []) {
  return Array.isArray(klines)
    ? klines.map(k => ({
        open: num(k.open, NaN),
        high: num(k.high, NaN),
        low: num(k.low, NaN),
        close: num(k.close, NaN),
        volume: num(k.volume, 0),
        time: k.time ?? k.openTime ?? k.timestamp ?? null
      })).filter(k => [k.open, k.high, k.low, k.close, k.volume].every(Number.isFinite))
    : [];
}

function avg(values = []) {
  const clean = values.map(Number).filter(Number.isFinite);
  return clean.length ? clean.reduce((sum, value) => sum + value, 0) / clean.length : 0;
}

function lastFinite(values = []) {
  for (let i = values.length - 1; i >= 0; i -= 1) {
    if (Number.isFinite(values[i])) return values[i];
  }
  return null;
}

function pctChange(from, to) {
  return from > 0 && to > 0 ? ((to - from) / from) * 100 : 0;
}

function candleRead(candle = {}) {
  const open = num(candle.open);
  const high = num(candle.high);
  const low = num(candle.low);
  const close = num(candle.close);
  const range = Math.max(high - low, close * 0.0001);
  const body = Math.abs(close - open);
  const direction = close > open ? 'LONG' : close < open ? 'SHORT' : 'NEUTRAL';
  return {
    direction,
    bodyPct: close > 0 ? (body / close) * 100 : 0,
    rangePct: close > 0 ? (range / close) * 100 : 0,
    bodyRatio: body / range,
    upperWickRatio: (high - Math.max(open, close)) / range,
    lowerWickRatio: (Math.min(open, close) - low) / range
  };
}

function slope(values = []) {
  const clean = values.map(Number).filter(Number.isFinite);
  if (clean.length < 2) return 0;
  return clean[clean.length - 1] - clean[0];
}

function percentileRank(values = [], current) {
  const clean = values.map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  if (!clean.length || !Number.isFinite(current)) return null;
  const below = clean.filter(value => value <= current).length;
  return below / clean.length;
}

function buildFrame(klines = []) {
  const candles = normalizeCandles(klines);
  if (candles.length < 35) return { available: false, candles: candles.length };

  const closes = candles.map(c => c.close);
  const last = candles[candles.length - 1];
  const last6 = candles.slice(-6);
  const last12 = candles.slice(-12);
  const last20 = candles.slice(-20);
  const last40 = candles.slice(-40);
  const last60 = candles.slice(-60);
  const high20 = Math.max(...last20.map(c => c.high));
  const low20 = Math.min(...last20.map(c => c.low));
  const high60 = Math.max(...last60.map(c => c.high));
  const low60 = Math.min(...last60.map(c => c.low));
  const range20 = Math.max(high20 - low20, last.close * 0.0001);
  const range60 = Math.max(high60 - low60, range20);
  const rangePosition = (last.close - low20) / range20;
  const ranges20 = last20.map(c => c.high - c.low);
  const ranges60 = last60.map(c => c.high - c.low);
  const avgRange20 = avg(ranges20);
  const avgRange60 = avg(ranges60);
  const avgVol20 = avg(last20.map(c => c.volume));
  const avgVol40 = avg(last40.map(c => c.volume));
  const avgVol8 = avg(candles.slice(-8).map(c => c.volume));
  const volumeRatio = avgVol20 > 0 ? last.volume / avgVol20 : 0;
  const volumeDryRatio = avgVol40 > 0 ? avgVol8 / avgVol40 : 0;
  const rsiArray = calcRSI(closes, 14, true) || [];
  const rsi = lastFinite(rsiArray);
  const rsiPrev = lastFinite(rsiArray.slice(0, -6));
  const macdArrays = calcMACD(closes, true) || {};
  const macdHistogram = lastFinite(macdArrays.histogram || []);
  const macdPrev = lastFinite((macdArrays.histogram || []).slice(0, -5));
  const macdSlope = Number.isFinite(macdHistogram) && Number.isFinite(macdPrev) ? macdHistogram - macdPrev : 0;
  const obv = calcOBV(candles);
  const obvValues = obv?.values || [];
  const obvSlope = slope(obvValues.slice(-12));
  const ema21 = lastFinite(calcEMA(closes, 21) || []);
  const ema50 = lastFinite(calcEMA(closes, 50) || []);
  const atrArray = calcATR(candles, 14, true) || [];
  const atr = lastFinite(atrArray);
  const atrPct = atr && last.close > 0 ? (atr / last.close) * 100 : 0;
  const atrPercentile = percentileRank(atrArray.slice(-80), atr);
  const bb = calcBollingerBands(closes);
  const vwap = calcVWAP(candles);
  const vwapValue = vwap?.vwap || null;
  const adx = calcADX(candles);
  const read = candleRead(last);
  const higherLows = last12.slice(1).filter((c, index) => c.low >= last12[index].low).length >= 7;
  const lowerHighs = last12.slice(1).filter((c, index) => c.high <= last12[index].high).length >= 7;
  const change6 = pctChange(last6[0]?.close, last.close);
  const change12 = pctChange(last12[0]?.close, last.close);
  const change20 = pctChange(last20[0]?.close, last.close);

  return {
    available: true,
    candles: candles.length,
    close: last.close,
    last,
    read,
    rsi,
    rsiSlope: Number.isFinite(rsi) && Number.isFinite(rsiPrev) ? rsi - rsiPrev : 0,
    macdHistogram,
    macdSlope,
    obvSlope,
    ema21,
    ema50,
    atr,
    atrPct,
    atrPercentile,
    bbBandwidth: bb?.bandwidth ?? null,
    adx: num(adx?.value, null),
    adxPrev: num(adx?.prevValue, null),
    adxRising: Number.isFinite(adx?.value) && Number.isFinite(adx?.prevValue) && adx.value > adx.prevValue,
    vwap: vwapValue,
    distanceFromVWAPPct: vwapValue ? ((last.close - vwapValue) / vwapValue) * 100 : null,
    distanceFromEMA21Atr: atr > 0 && ema21 > 0 ? Math.abs(last.close - ema21) / atr : null,
    distanceFromEMA21Pct: ema21 > 0 ? ((last.close - ema21) / ema21) * 100 : null,
    volumeRatio,
    volumeDryRatio,
    range20,
    range60,
    avgRange20,
    avgRange60,
    rangeCompressionRatio: range60 > 0 ? range20 / range60 : 1,
    avgRangeCompressionRatio: avgRange60 > 0 ? avgRange20 / avgRange60 : 1,
    rangePosition,
    higherLows,
    lowerHighs,
    change6,
    change12,
    change20,
    high20,
    low20,
    candles
  };
}

function detectDivergence(frame, direction) {
  if (!frame.available) return { detected: false, direction: 'NEUTRAL', strength: 0 };
  const priceUp = frame.change20 > 1.2;
  const priceDown = frame.change20 < -1.2;
  const rsiWeakening = frame.rsiSlope < -3;
  const rsiImproving = frame.rsiSlope > 3;
  const macdWeakening = frame.macdSlope < 0;
  const macdImproving = frame.macdSlope > 0;
  if ((direction === 'SHORT' || priceUp) && priceUp && rsiWeakening) {
    return { detected: true, direction: 'SHORT', strength: clamp(45 + Math.abs(frame.rsiSlope) * 5 + (macdWeakening ? 15 : 0), 0, 100), type: 'bearish_rsi_divergence' };
  }
  if ((direction === 'LONG' || priceDown) && priceDown && rsiImproving) {
    return { detected: true, direction: 'LONG', strength: clamp(45 + Math.abs(frame.rsiSlope) * 5 + (macdImproving ? 15 : 0), 0, 100), type: 'bullish_rsi_divergence' };
  }
  return { detected: false, direction: 'NEUTRAL', strength: 0 };
}

function detectCvdDivergence(realCvd, direction, priceChange20, now) {
  realCvd = usableCvdEvidence(realCvd, { now });
  if (!realCvd) return null;
  const delta = num(realCvd.delta ?? realCvd.cvdChange ?? realCvd.change, 0);
  const absorption = String(realCvd.absorption || '').toUpperCase();
  const bearish = priceChange20 > 0.8 && (delta < 0 || absorption === 'BEARISH');
  const bullish = priceChange20 < -0.8 && (delta > 0 || absorption === 'BULLISH');
  const detected = bullish || bearish;
  return {
    available: true,
    detected,
    direction: bullish ? 'LONG' : bearish ? 'SHORT' : 'NEUTRAL',
    delta,
    absorption: realCvd.absorption || null,
    note: bullish || bearish ? 'CVD real diverge do deslocamento recente.' : 'CVD real sem divergencia relevante.'
  };
}

function classifyPullbackOrExhaustion({
  direction,
  frame,
  htfAligned = false,
  rsiDivergence = {},
  cvdDivergence = null
} = {}) {
  if (!frame?.available || !['LONG', 'SHORT'].includes(direction)) return 'CHOP_NO_EDGE';
  const bullish = direction === 'LONG';
  const pullbackToValue = num(frame.distanceFromEMA21Atr, 99) <= 0.9 || Math.abs(num(frame.distanceFromVWAPPct, 99)) <= 0.8;
  const volumeCooling = frame.volumeRatio <= 1.05;
  const rsiNeutral = bullish ? frame.rsi >= 42 && frame.rsi <= 62 : frame.rsi >= 38 && frame.rsi <= 58;
  const macdNotAgainst = Number.isFinite(frame.macdHistogram) && (bullish ? frame.macdHistogram >= -Math.abs(frame.macdHistogram) * 0.2 : frame.macdHistogram <= Math.abs(frame.macdHistogram) * 0.2);
  const wickAgainst = bullish ? frame.read.upperWickRatio >= 0.45 : frame.read.lowerWickRatio >= 0.45;
  const farFromValue = num(frame.distanceFromEMA21Atr, 0) >= 2.0 || Math.abs(num(frame.distanceFromVWAPPct, 0)) >= 2.2;
  const rsiExtreme = Number.isFinite(frame.rsi) && (bullish ? frame.rsi >= 74 : frame.rsi <= 26);
  const volumeNoProgress = frame.volumeRatio >= 1.65 && frame.read.bodyRatio <= 0.36;
  const diverging = rsiDivergence?.detected || cvdDivergence?.detected || (bullish ? frame.obvSlope < 0 : frame.obvSlope > 0);
  const oppositeCandle = frame.read.direction === (bullish ? 'SHORT' : 'LONG') && frame.read.bodyRatio >= 0.42;

  if ((farFromValue || rsiExtreme || volumeNoProgress) && (wickAgainst || diverging || oppositeCandle)) return 'REVERSAL_FORMING';
  if (farFromValue || rsiExtreme || volumeNoProgress || diverging || wickAgainst) return 'EXHAUSTED_TREND';
  if (pullbackToValue && volumeCooling && rsiNeutral && macdNotAgainst && htfAligned) return 'HEALTHY_PULLBACK';
  return 'CHOP_NO_EDGE';
}

export { classifyPullbackOrExhaustion };

export function analyzePreMoveIntelligence({
  symbol,
  market,
  timeframe,
  klines5m = [],
  klines15m = [],
  klines1h = [],
  klines4h = [],
  smartMoneyContext = {},
  reversalContext = {},
  earlyMove = {},
  movementLifecycle = {},
  derivatives = {},
  realCvd = null,
  options = {}
} = {}) {
  const frame5m = buildFrame(klines5m);
  const frame15m = buildFrame(klines15m);
  const frame1h = buildFrame(klines1h);
  const frame4h = buildFrame(klines4h);
  const primary = frame15m.available ? frame15m : frame1h.available ? frame1h : frame5m;
  if (!primary?.available) {
    return emptyResult({ symbol, market, timeframe, reason: 'dados_fechados_insuficientes' });
  }

  const stage1 = smartMoneyContext.stage1 || {};
  const stage2 = smartMoneyContext.stage2 || {};
  const directionFromEarly = ['LONG', 'SHORT'].includes(earlyMove?.direction) ? earlyMove.direction : null;
  const directionFromLifecycle = ['LONG', 'SHORT'].includes(movementLifecycle?.direction) ? movementLifecycle.direction : null;
  const directionFromStructure = stage1.trend === 'bullish' ? 'LONG' : stage1.trend === 'bearish' ? 'SHORT' : null;
  const pressureLong = primary.rangePosition >= 0.66 || primary.higherLows || primary.rsiSlope > 2 || primary.macdSlope > 0;
  const pressureShort = primary.rangePosition <= 0.34 || primary.lowerHighs || primary.rsiSlope < -2 || primary.macdSlope < 0;
  const directionBias = directionFromEarly || directionFromLifecycle || (pressureLong && !pressureShort ? 'LONG' : pressureShort && !pressureLong ? 'SHORT' : directionFromStructure || 'NEUTRAL');
  const htfAligned = directionBias === 'LONG'
    ? frame4h.available && (frame4h.change20 >= -1 || stage1.trend === 'bullish')
    : directionBias === 'SHORT'
      ? frame4h.available && (frame4h.change20 <= 1 || stage1.trend === 'bearish')
      : false;

  const compressionDetected = primary.rangeCompressionRatio <= 0.72 || primary.avgRangeCompressionRatio <= 0.74 || num(primary.bbBandwidth, 99) <= 2.4 || num(primary.atrPercentile, 1) <= 0.28;
  const volumeDryUp = primary.volumeDryRatio > 0 && primary.volumeDryRatio <= 0.88;
  const volumeWakeUp = primary.volumeRatio >= 1.05 && primary.volumeRatio <= 1.95;
  const rangePressureLong = primary.rangePosition >= 0.68 && primary.higherLows;
  const rangePressureShort = primary.rangePosition <= 0.32 && primary.lowerHighs;
  const rangePressure = directionBias === 'LONG' ? rangePressureLong : directionBias === 'SHORT' ? rangePressureShort : rangePressureLong || rangePressureShort;
  const macdSlopeShift = directionBias === 'LONG' ? primary.macdSlope > 0 : directionBias === 'SHORT' ? primary.macdSlope < 0 : Math.abs(primary.macdSlope) > 0;
  const rsiDivergence = detectDivergence(primary, directionBias);
  const macdDivergence = {
    detected: directionBias === 'LONG' ? primary.change20 < -1 && primary.macdSlope > 0 : directionBias === 'SHORT' ? primary.change20 > 1 && primary.macdSlope < 0 : false,
    direction: directionBias,
    slope: round2(primary.macdSlope)
  };
  const obvDivergence = {
    detected: directionBias === 'LONG' ? primary.change20 < -0.8 && primary.obvSlope > 0 : directionBias === 'SHORT' ? primary.change20 > 0.8 && primary.obvSlope < 0 : false,
    direction: directionBias,
    slope: round2(primary.obvSlope)
  };
  const cvdDivergence = detectCvdDivergence(realCvd, directionBias, primary.change20, options.asOfTime ?? Date.now());
  const farFromValue = num(primary.distanceFromEMA21Atr, 0) >= 2.0 || Math.abs(num(primary.distanceFromVWAPPct, 0)) >= 2.2;
  const veryExtended = Math.abs(primary.change20) >= 10 || Math.abs(primary.change12) >= 6 || Math.abs(primary.change6) >= 4.5 || farFromValue;
  const displacement = primary.read.bodyRatio >= 0.52 && primary.volumeRatio >= 1.15 && Math.abs(primary.change6) >= 0.45;
  const rsiExtreme = Number.isFinite(primary.rsi) && (directionBias === 'LONG' ? primary.rsi >= 74 : directionBias === 'SHORT' ? primary.rsi <= 26 : primary.rsi >= 74 || primary.rsi <= 26);
  const wickAgainst = directionBias === 'LONG' ? primary.read.upperWickRatio >= 0.45 : directionBias === 'SHORT' ? primary.read.lowerWickRatio >= 0.45 : Math.max(primary.read.upperWickRatio, primary.read.lowerWickRatio) >= 0.45;
  const volumeClimaxNoProgress = primary.volumeRatio >= 1.7 && primary.read.bodyRatio <= 0.38;
  const stageExhaustion = reversalContext?.isWeakening === true ||
    num(reversalContext?.exhaustionLevel, 0) >= 0.6 ||
    num(reversalContext?.absorptionLevel, 0) >= 0.6;
  const sweeps = Array.isArray(stage2.sweeps) ? stage2.sweeps : [];
  const expectedSweepType = directionBias === 'LONG' ? 'BULLISH_SWEEP'
    : directionBias === 'SHORT' ? 'BEARISH_SWEEP' : null;
  const sweepAligned = expectedSweepType !== null && sweeps.some(sweep => sweep?.type === expectedSweepType);
  const choch = stage1.choch === true;
  const reclaimValue = directionBias === 'LONG'
    ? (Number.isFinite(primary.ema21) && primary.close >= primary.ema21) || (Number.isFinite(primary.distanceFromVWAPPct) && primary.distanceFromVWAPPct >= 0)
    : directionBias === 'SHORT'
      ? (Number.isFinite(primary.ema21) && primary.close <= primary.ema21) || (Number.isFinite(primary.distanceFromVWAPPct) && primary.distanceFromVWAPPct <= 0)
      : false;
  const oiChangePct = num(derivatives?.oiChangePct ?? derivatives?.openInterestChangePct, 0);
  const oiWaking = oiChangePct >= 0.3;
  const earlyPreExplosion = earlyMove?.available === true &&
    earlyMove?.direction === directionBias &&
    String(earlyMove?.phase || '').toUpperCase() === 'PRE_EXPLOSION';
  const pullbackClassification = classifyPullbackOrExhaustion({
    direction: directionBias,
    frame: primary,
    htfAligned,
    rsiDivergence,
    cvdDivergence
  });

  const accumulationPressureScore = clamp(
    (compressionDetected ? 24 : 0) +
    (volumeDryUp ? 18 : 0) +
    (volumeWakeUp ? 12 : 0) +
    (rangePressure ? 18 : 0) +
    (earlyPreExplosion ? 12 : 0) +
    (directionBias === 'LONG' && primary.higherLows ? 12 : 0) +
    (directionBias === 'SHORT' && primary.lowerHighs ? 12 : 0) +
    (obvDivergence.detected || (directionBias === 'LONG' ? primary.obvSlope > 0 : primary.obvSlope < 0) ? 8 : 0),
    0,
    100
  );
  const breakoutPreparationScore = clamp(
    (rangePressure ? 24 : 0) +
    (earlyPreExplosion ? 12 : 0) +
    (volumeWakeUp ? 18 : 0) +
    (macdSlopeShift ? 14 : 0) +
    (Number.isFinite(primary.adx) && primary.adx < 24 ? 8 : 0) +
    (oiWaking ? 8 : 0) +
    (!veryExtended ? 14 : -18),
    0,
    100
  );
  const preExplosionScore = clamp(
    (compressionDetected ? 26 : 0) +
    (volumeDryUp ? 14 : 0) +
    (volumeWakeUp ? 14 : 0) +
    (rangePressure ? 18 : 0) +
    (earlyPreExplosion ? 16 : 0) +
    (macdSlopeShift ? 10 : 0) +
    (oiWaking ? 6 : 0) +
    (!veryExtended ? 12 : -24),
    0,
    100
  );
  const exhaustionScore = clamp(
    (stageExhaustion ? 24 : 0) +
    (farFromValue ? 20 : 0) +
    (rsiExtreme ? 16 : 0) +
    (wickAgainst ? 14 : 0) +
    (volumeClimaxNoProgress ? 18 : 0) +
    (rsiDivergence.detected ? 14 : 0) +
    (macdDivergence.detected ? 10 : 0) +
    (obvDivergence.detected ? 8 : 0) +
    (cvdDivergence?.detected ? 8 : 0),
    0,
    100
  );
  const reversalReadinessScore = clamp(
    (exhaustionScore >= 58 ? 24 : 0) +
    (sweepAligned ? 14 : 0) +
    (choch ? 16 : 0) +
    (reclaimValue ? 10 : 0) +
    (rsiDivergence.detected ? 14 : 0) +
    (macdDivergence.detected ? 8 : 0) +
    (obvDivergence.detected ? 8 : 0) +
    (cvdDivergence?.detected ? 8 : 0),
    0,
    100
  );

  let phase = 'NO_EDGE';
  if (compressionDetected && !rangePressure && !volumeWakeUp && primary.adx < 18) phase = 'DEAD_RANGE';
  if (accumulationPressureScore >= 58 && preExplosionScore < 68) phase = 'ACCUMULATION';
  if (preExplosionScore >= 68 && !displacement) phase = 'PRE_EXPLOSION';
  if (displacement && breakoutPreparationScore >= 52 && !veryExtended && !rsiExtreme) phase = 'IGNITION';
  if (movementLifecycle?.phase === 'CONTINUATION_ENTRY' && pullbackClassification !== 'EXHAUSTED_TREND') phase = 'TREND_CONTINUATION';
  if (pullbackClassification === 'HEALTHY_PULLBACK') phase = 'HEALTHY_PULLBACK';
  if (exhaustionScore >= 68 && reversalReadinessScore < 66) phase = 'EXHAUSTION';
  if (
    (reversalReadinessScore >= 66 && (exhaustionScore >= 58 || sweepAligned || choch || stageExhaustion)) ||
    (pullbackClassification === 'REVERSAL_FORMING' && (exhaustionScore >= 58 || sweepAligned || choch || stageExhaustion))
  ) phase = 'REVERSAL_FORMING';
  if (directionBias === 'SHORT' && accumulationPressureScore >= 58 && primary.rangePosition <= 0.34) phase = phase === 'ACCUMULATION' ? 'DISTRIBUTION' : phase;

  const reasons = [];
  const warnings = [];
  if (compressionDetected) reasons.push('volatilidade_comprimida');
  if (volumeDryUp) reasons.push('volume_seco');
  if (volumeWakeUp) reasons.push('volume_comecando_a_acordar');
  if (rangePressure) reasons.push(directionBias === 'SHORT' ? 'pressao_na_borda_inferior' : 'pressao_na_borda_superior');
  if (displacement) reasons.push('primeiro_candle_de_deslocamento');
  if (pullbackClassification === 'HEALTHY_PULLBACK') reasons.push('pullback_saudavel_em_valor');
  if (stageExhaustion) warnings.push('detector_de_reversao_aponta_perda_de_forca');
  if (farFromValue) warnings.push('preco_distante_de_valor');
  if (rsiExtreme) warnings.push('rsi_extremo');
  if (volumeClimaxNoProgress) warnings.push('volume_climax_sem_progresso');
  if (rsiDivergence.detected) warnings.push(rsiDivergence.type);
  if (phase === 'PRE_EXPLOSION') warnings.push('pre_explosao_nao_e_entrada_confirmada');
  if (phase === 'IGNITION') warnings.push('ignicao_inicial_permite_no_maximo_scout');
  if (phase === 'EXHAUSTION') warnings.push('evitar_perseguir_movimento_cansado');
  if (phase === 'REVERSAL_FORMING') warnings.push('reversao_em_formacao_precisa_confirmacao');

  return {
    version: 'pre-move-intelligence-v1',
    available: true,
    preExplosionScore: round1(preExplosionScore),
    exhaustionScore: round1(exhaustionScore),
    reversalReadinessScore: round1(reversalReadinessScore),
    accumulationPressureScore: round1(accumulationPressureScore),
    breakoutPreparationScore: round1(breakoutPreparationScore),
    directionBias,
    phase,
    reasons: [...new Set(reasons)],
    warnings: [...new Set(warnings)],
    evidence: {
      compression: { detected: compressionDetected, range20vs60: round2(primary.rangeCompressionRatio), avgRange20vs60: round2(primary.avgRangeCompressionRatio) },
      volumeDryUp: { detected: volumeDryUp, ratio: round2(primary.volumeDryRatio) },
      volumeWakeUp: { detected: volumeWakeUp, ratio: round2(primary.volumeRatio) },
      rsiDivergence,
      macdDivergence,
      macdSlopeShift: { detected: macdSlopeShift, slope: round2(primary.macdSlope) },
      obvDivergence,
      cvdDivergence,
      wickAbsorption: { detected: wickAgainst, upperWickRatio: round2(primary.read.upperWickRatio), lowerWickRatio: round2(primary.read.lowerWickRatio) },
      failedBreakout: { detected: sweepAligned && wickAgainst, sweeps: sweeps.length },
      liquiditySweep: { detected: sweepAligned, sweeps: sweeps.length },
      rangePressure: { detected: rangePressure, position: round1(primary.rangePosition * 100), higherLows: primary.higherLows, lowerHighs: primary.lowerHighs },
      distanceFromVWAP: { pct: primary.distanceFromVWAPPct == null ? null : round2(primary.distanceFromVWAPPct), controlled: Math.abs(num(primary.distanceFromVWAPPct, 99)) <= 1.2 },
      distanceFromEMA21: { pct: primary.distanceFromEMA21Pct == null ? null : round2(primary.distanceFromEMA21Pct), atr: primary.distanceFromEMA21Atr == null ? null : round2(primary.distanceFromEMA21Atr), controlled: num(primary.distanceFromEMA21Atr, 99) <= 1.2 },
      adxState: { value: primary.adx == null ? null : round1(primary.adx), previous: primary.adxPrev == null ? null : round1(primary.adxPrev), rising: primary.adxRising },
      bollingerBandwidth: { value: primary.bbBandwidth == null ? null : round2(primary.bbBandwidth), compressed: num(primary.bbBandwidth, 99) <= 2.4 },
      atrPercentile: { value: primary.atrPercentile == null ? null : round2(primary.atrPercentile), compressed: num(primary.atrPercentile, 1) <= 0.28 }
    },
    operationalAdvice: buildOperationalAdvice(phase, directionBias),
    diagnostics: {
      symbol,
      market,
      timeframe,
      pullbackClassification,
      source: 'current_analysis_only',
      androsIntelligentUsed: false,
      options: { integrationEnabled: options?.androsAiEngineIntegrationEnabled === true }
    }
  };
}

function buildOperationalAdvice(phase, directionBias) {
  const side = directionBias === 'LONG' ? 'superior' : directionBias === 'SHORT' ? 'inferior' : 'relevante';
  const map = {
    DEAD_RANGE: {
      action: 'WAIT',
      triggerNeeded: 'Aguardar pressao clara em uma borda, volume acordando ou rompimento aceito.',
      invalidation: 'Range continua morto se volume e ATR permanecerem secos.',
      note: 'Range morto. Sem pressao, volume ou estrutura suficiente para entrada.'
    },
    ACCUMULATION: {
      action: 'WATCH',
      triggerNeeded: `Aguardar preco pressionar a borda ${side} com volume acordando.`,
      invalidation: 'Perda do range ou retorno para baixo volume sem progressao.',
      note: 'Possivel acumulacao/distribuicao ainda sem gatilho.'
    },
    PRE_EXPLOSION: {
      action: 'WATCH',
      triggerNeeded: 'Fechamento de candle acima/abaixo da borda com volume e reteste segurando.',
      invalidation: 'Falha em romper a borda ou retorno ao meio do range.',
      note: 'Possivel pre-expansao. Aguardar rompimento, reteste ou aceitacao antes de qualquer entrada.'
    },
    IGNITION: {
      action: 'SCOUT_ONLY',
      triggerNeeded: 'Confirmacao no 1m/5m e preco ainda perto de VWAP/EMA21.',
      invalidation: 'Candle devolve o deslocamento ou fica longe demais do valor.',
      note: 'Ignicao inicial detectada. Se confirmar micro fluxo, considerar apenas scout pequeno.'
    },
    TREND_CONTINUATION: {
      action: 'WATCH',
      triggerNeeded: 'Reteste ou pullback segurando valor com estrutura preservada.',
      invalidation: 'Perda do ultimo HL/LH ou divergencia forte contra a tendencia.',
      note: 'Continuidade possivel, mas evitar perseguir candle esticado.'
    },
    HEALTHY_PULLBACK: {
      action: 'WATCH',
      triggerNeeded: 'Retomada direcional apos pullback em EMA21/VWAP.',
      invalidation: 'Pullback rompe estrutura contra a tendencia.',
      note: 'Pullback saudavel: tendencia preservada e retorno para zona de valor.'
    },
    EXHAUSTION: {
      action: 'BLOCK_CHASE',
      triggerNeeded: 'Aguardar pullback, lateralizacao ou nova estrutura.',
      invalidation: 'Continuidade com novo aceite e sem divergencia reduz leitura de exaustao.',
      note: 'Movimento cansado. Evitar perseguir entrada na direcao atual.'
    },
    REVERSAL_FORMING: {
      action: 'REVERSAL_WATCH',
      triggerNeeded: 'Aguardar CHOCH/reclaim/sweep confirmado e primeira reacao.',
      invalidation: 'Preco recupera a tendencia anterior sem aceitar a reversao.',
      note: 'Reversao em formacao. Ainda nao e entrada cheia.'
    },
    DISTRIBUTION: {
      action: 'WATCH',
      triggerNeeded: 'Perda da borda inferior com aceite e volume.',
      invalidation: 'Recuperacao do range e volume comprador.',
      note: 'Possivel distribuicao; precisa gatilho para confirmar.'
    },
    NO_EDGE: {
      action: 'WAIT',
      triggerNeeded: 'Aguardar confluencia entre compressao, volume e estrutura.',
      invalidation: 'Sem hipotese tecnica clara.',
      note: 'Sem entrada confirmada.'
    }
  };
  return map[phase] || map.NO_EDGE;
}

function emptyResult({ symbol, market, timeframe, reason }) {
  return {
    version: 'pre-move-intelligence-v1',
    available: false,
    preExplosionScore: 0,
    exhaustionScore: 0,
    reversalReadinessScore: 0,
    accumulationPressureScore: 0,
    breakoutPreparationScore: 0,
    directionBias: 'NEUTRAL',
    phase: 'NO_EDGE',
    reasons: [reason || 'unavailable'],
    warnings: [],
    evidence: {
      compression: {},
      volumeDryUp: {},
      volumeWakeUp: {},
      rsiDivergence: {},
      macdDivergence: {},
      macdSlopeShift: {},
      obvDivergence: {},
      cvdDivergence: null,
      wickAbsorption: {},
      failedBreakout: {},
      liquiditySweep: {},
      rangePressure: {},
      distanceFromVWAP: {},
      distanceFromEMA21: {},
      adxState: {},
      bollingerBandwidth: {},
      atrPercentile: {}
    },
    operationalAdvice: buildOperationalAdvice('NO_EDGE', 'NEUTRAL'),
    diagnostics: {
      symbol,
      market,
      timeframe,
      source: 'current_analysis_only',
      androsIntelligentUsed: false
    }
  };
}
