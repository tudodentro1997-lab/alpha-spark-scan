import {
  calcADX,
  calcATR,
  calcBollingerBands,
  calcEMA,
  calcMACD,
  calcRSI,
  calcVWAP
} from './indicators.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round1 = value => Number((Number(value || 0)).toFixed(1));
const round2 = value => Number((Number(value || 0)).toFixed(2));

function num(value, fallback = 0) {
  if (value == null || typeof value === 'boolean' || typeof value === 'object' || (typeof value === 'string' && !value.trim())) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeDirection(value = '') {
  const upper = String(value || '').toUpperCase();
  if (upper === 'LONG' || upper === 'SHORT') return upper;
  if (upper === 'BULLISH') return 'LONG';
  if (upper === 'BEARISH') return 'SHORT';
  return 'NEUTRAL';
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

function pctChange(from, to) {
  return from > 0 && to > 0 ? ((to - from) / from) * 100 : 0;
}

function lastFinite(values = []) {
  for (let i = values.length - 1; i >= 0; i -= 1) {
    if (Number.isFinite(values[i])) return values[i];
  }
  return null;
}

function candleDirection(candle = {}) {
  if (num(candle.close) > num(candle.open)) return 'LONG';
  if (num(candle.close) < num(candle.open)) return 'SHORT';
  return 'NEUTRAL';
}

function directionFromTrend(trend = '') {
  const normalized = String(trend || '').toLowerCase();
  if (normalized === 'bullish') return 'LONG';
  if (normalized === 'bearish') return 'SHORT';
  return 'NEUTRAL';
}

function opposite(direction) {
  return direction === 'LONG' ? 'SHORT' : direction === 'SHORT' ? 'LONG' : 'NEUTRAL';
}

function buildFrameMetrics(klines = []) {
  const candles = normalizeCandles(klines);
  if (candles.length < 35) {
    return { available: false, candles: candles.length };
  }

  const closes = candles.map(k => k.close);
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2] || last;
  const last6 = candles.slice(-6);
  const last12 = candles.slice(-12);
  const last20 = candles.slice(-20);
  const last40 = candles.slice(-40);
  const last60 = candles.slice(-60);
  const ranges20 = last20.map(k => k.high - k.low);
  const ranges60 = last60.map(k => k.high - k.low);
  const avgRange20 = avg(ranges20);
  const avgRange60 = avg(ranges60);
  const avgVol10 = avg(candles.slice(-10).map(k => k.volume));
  const avgVol20 = avg(last20.map(k => k.volume));
  const avgVol40 = avg(last40.map(k => k.volume));
  const body = Math.abs(last.close - last.open);
  const range = Math.max(last.high - last.low, last.close * 0.0001);
  const bodyRatio = body / range;
  const upperWick = last.high - Math.max(last.open, last.close);
  const lowerWick = Math.min(last.open, last.close) - last.low;
  const upperWickRatio = upperWick / range;
  const lowerWickRatio = lowerWick / range;
  const high20 = Math.max(...last20.map(k => k.high));
  const low20 = Math.min(...last20.map(k => k.low));
  const priorHigh20 = Math.max(...last20.slice(0, -1).map(k => k.high));
  const priorLow20 = Math.min(...last20.slice(0, -1).map(k => k.low));
  const range20 = Math.max(high20 - low20, last.close * 0.0001);
  const rangePosition = (last.close - low20) / range20;
  const change6 = pctChange(last6[0]?.close, last.close);
  const change12 = pctChange(last12[0]?.close, last.close);
  const change20 = pctChange(last20[0]?.close, last.close);
  const ema9 = lastFinite(calcEMA(closes, 9) || []);
  const ema21 = lastFinite(calcEMA(closes, 21) || []);
  const ema50 = lastFinite(calcEMA(closes, 50) || []);
  const rsi = calcRSI(closes);
  const macd = calcMACD(closes);
  const macdArrays = calcMACD(closes, true);
  const hist = macdArrays?.histogram || [];
  const histNow = lastFinite(hist);
  const histPrev = lastFinite(hist.slice(0, -3));
  const macdSlope = Number.isFinite(histNow) && Number.isFinite(histPrev) ? histNow - histPrev : 0;
  const atr = calcATR(candles);
  const adx = calcADX(candles);
  const bb = calcBollingerBands(closes);
  const vwap = calcVWAP(candles);
  const vwapDistancePct = vwap?.vwap ? ((last.close - vwap.vwap) / vwap.vwap) * 100 : null;
  const ema21DistanceAtr = atr > 0 && ema21 > 0 ? Math.abs(last.close - ema21) / atr : null;
  const volumeRatio = avgVol20 > 0 ? last.volume / avgVol20 : 0;
  const volumeDry = avgVol40 > 0 && avgVol10 <= avgVol40 * 0.86;
  const rangeContracting = avgRange60 > 0 && avgRange20 <= avgRange60 * 0.72;
  const volatilityCompressed = rangeContracting || (bb?.bandwidth != null && bb.bandwidth <= 2.4);
  const brokeUp = last.close > priorHigh20 && last.close > last.open;
  const brokeDown = last.close < priorLow20 && last.close < last.open;
  const direction = brokeUp
    ? 'LONG'
    : brokeDown
      ? 'SHORT'
      : change12 > 0.8 || rangePosition > 0.68
        ? 'LONG'
        : change12 < -0.8 || rangePosition < 0.32
          ? 'SHORT'
          : candleDirection(last);

  return {
    available: true,
    candles: candles.length,
    direction,
    close: last.close,
    rsi,
    macdHistogram: histNow,
    macdSlope,
    adx: adx?.value ?? null,
    adxRising: Number.isFinite(adx?.value) && Number.isFinite(adx?.prevValue) && adx.value > adx.prevValue,
    atr,
    ema9,
    ema21,
    ema50,
    ema21DistanceAtr,
    vwap: vwap?.vwap || null,
    vwapDistancePct,
    bbBandwidth: bb?.bandwidth || null,
    volumeRatio,
    volumeDry,
    rangeContracting,
    volatilityCompressed,
    bodyRatio,
    upperWickRatio,
    lowerWickRatio,
    brokeUp,
    brokeDown,
    rangePosition,
    change6,
    change12,
    change20,
    lastCandleDirection: candleDirection(last),
    metrics: {
      avgRange20,
      avgRange60,
      avgVol20,
      avgVol40,
      high20,
      low20,
      priorHigh20,
      priorLow20
    }
  };
}

function scoreFrame(frame, direction) {
  if (!frame.available || (direction !== 'LONG' && direction !== 'SHORT')) {
    return {
      compression: 0,
      ignition: 0,
      continuation: 0,
      exhaustion: 0,
      late: 0,
      reversalFormation: 0,
      reasons: []
    };
  }

  const bullish = direction === 'LONG';
  const brokeEdge = bullish ? frame.brokeUp : frame.brokeDown;
  const valueHold = bullish
    ? (Number.isFinite(frame.ema21) && frame.close >= frame.ema21) || (Number.isFinite(frame.vwapDistancePct) && frame.vwapDistancePct >= -0.25)
    : (Number.isFinite(frame.ema21) && frame.close <= frame.ema21) || (Number.isFinite(frame.vwapDistancePct) && frame.vwapDistancePct <= 0.25);
  const emaStack = [frame.ema9, frame.ema21, frame.ema50].every(Number.isFinite) && (bullish
    ? frame.ema9 >= frame.ema21 && frame.ema21 >= frame.ema50
    : frame.ema9 <= frame.ema21 && frame.ema21 <= frame.ema50);
  const momentumOk = bullish
    ? frame.macdHistogram > 0 || frame.macdSlope > 0
    : frame.macdHistogram < 0 || frame.macdSlope < 0;
  const rsiHealthy = bullish
    ? frame.rsi >= 45 && frame.rsi <= 72
    : frame.rsi <= 55 && frame.rsi >= 28;
  const rsiExtreme = Number.isFinite(frame.rsi) && (bullish ? frame.rsi >= 76 : frame.rsi <= 24);
  const displacement = frame.bodyRatio >= 0.52 &&
    frame.volumeRatio >= 1.05 &&
    (brokeEdge || Math.abs(frame.change6) >= 0.65);
  const climaxNoProgress = frame.volumeRatio >= 1.75 && frame.bodyRatio <= 0.38;
  const rejectionAgainstTrend = bullish ? frame.upperWickRatio >= 0.42 : frame.lowerWickRatio >= 0.42;
  const farFromValue = frame.ema21DistanceAtr >= 1.8 || Math.abs(frame.vwapDistancePct) >= 1.8;
  const veryFarFromValue = frame.ema21DistanceAtr >= 2.6 || Math.abs(frame.vwapDistancePct) >= 2.8;
  const directionalChange = bullish ? frame.change12 : -frame.change12;
  const strongDirectionalChange = bullish ? frame.change20 : -frame.change20;
  const losingMomentum = bullish
    ? frame.macdHistogram > 0 && frame.macdSlope < 0
    : frame.macdHistogram < 0 && frame.macdSlope > 0;
  const edgePressure = bullish ? frame.rangePosition >= 0.68 : frame.rangePosition <= 0.32;
  const reasons = [];

  let compression = 0;
  if (frame.volatilityCompressed) compression += 34;
  if (frame.volumeDry) compression += 22;
  if (edgePressure) compression += 18;
  if (Math.abs(frame.change12) <= 1.2) compression += 10;
  if (Number.isFinite(frame.adx) && frame.adx < 22) compression += 10;
  compression = clamp(compression, 0, 100);

  let ignition = 0;
  if (displacement) ignition += 34;
  if (brokeEdge) ignition += 18;
  if (frame.volumeRatio >= 1.1) ignition += 14;
  if (valueHold) ignition += 12;
  if (momentumOk) ignition += 10;
  if (frame.adxRising || frame.adx >= 18) ignition += 8;
  if (veryFarFromValue || rsiExtreme) ignition -= 20;
  ignition = clamp(ignition, 0, 100);

  let continuation = 0;
  if (valueHold) continuation += 22;
  if (emaStack) continuation += 18;
  if (momentumOk) continuation += 14;
  if (rsiHealthy) continuation += 12;
  if (frame.adx >= 20 || frame.adxRising) continuation += 10;
  if (frame.volumeRatio >= 0.85) continuation += 8;
  if (directionalChange >= -0.4 && strongDirectionalChange >= 0) continuation += 8;
  if (farFromValue) continuation -= 16;
  if (compression >= 52 && ignition < 58 && !brokeEdge) continuation = Math.min(continuation, 46);
  continuation = clamp(continuation, 0, 100);

  let late = 0;
  if (farFromValue) late += 24;
  if (veryFarFromValue) late += 18;
  if (Math.abs(frame.change6) >= 5) late += 16;
  if (Math.abs(frame.change20) >= 12) late += 18;
  if (rsiExtreme) late += 14;
  if (climaxNoProgress) late += 16;
  if (rejectionAgainstTrend) late += 10;
  late = clamp(late, 0, 100);

  let exhaustion = 0;
  if (veryFarFromValue) exhaustion += 22;
  if (rsiExtreme) exhaustion += 18;
  if (climaxNoProgress) exhaustion += 22;
  if (rejectionAgainstTrend) exhaustion += 18;
  if (losingMomentum) exhaustion += 14;
  if (Math.abs(frame.change20) >= 10) exhaustion += 10;
  exhaustion = clamp(exhaustion, 0, 100);

  let reversalFormation = 0;
  if (exhaustion >= 55) reversalFormation += 32;
  if (losingMomentum) reversalFormation += 20;
  if (rejectionAgainstTrend) reversalFormation += 18;
  if (climaxNoProgress) reversalFormation += 14;
  if (frame.lastCandleDirection === opposite(direction)) reversalFormation += 10;
  reversalFormation = clamp(reversalFormation, 0, 100);

  if (compression >= 60) reasons.push('compressao_organizada');
  if (ignition >= 60) reasons.push('ignicao_inicial');
  if (continuation >= 60) reasons.push('continuidade_saudavel');
  if (late >= 65) reasons.push('risco_de_entrada_atrasada');
  if (exhaustion >= 65) reasons.push('exaustao_do_movimento');
  if (reversalFormation >= 65) reasons.push('virada_em_formacao');

  return {
    compression,
    ignition,
    continuation,
    exhaustion,
    late,
    reversalFormation,
    reasons
  };
}

function weightedAverage(rows = [], key) {
  const available = rows.filter(row => row?.scores);
  if (!available.length) return 0;
  return available.reduce((sum, row) => sum + Number(row.scores[key] || 0) * row.weight, 0) /
    available.reduce((sum, row) => sum + row.weight, 0);
}

function chooseDirection({ stage1 = {}, earlyMove = {}, frames = {} } = {}) {
  const votes = [];
  const earlyDirection = normalizeDirection(earlyMove.direction);
  if (earlyDirection !== 'NEUTRAL' && Number(earlyMove.score || 0) >= 50) {
    votes.push({ direction: earlyDirection, weight: 2.2, source: 'early_move' });
  }
  const trendDirection = directionFromTrend(stage1.trend);
  if (trendDirection !== 'NEUTRAL') {
    votes.push({ direction: trendDirection, weight: 1.4, source: 'structure_trend' });
  }
  for (const [timeframe, frame] of Object.entries(frames)) {
    const direction = normalizeDirection(frame.direction);
    if (direction !== 'NEUTRAL') {
      votes.push({ direction, weight: timeframe === '15m' ? 1.2 : timeframe === '5m' ? 1 : 0.8, source: timeframe });
    }
  }

  const long = votes.filter(v => v.direction === 'LONG').reduce((sum, v) => sum + v.weight, 0);
  const short = votes.filter(v => v.direction === 'SHORT').reduce((sum, v) => sum + v.weight, 0);
  if (long === 0 && short === 0) return { direction: 'NEUTRAL', confidence: 0, votes };
  const direction = long >= short ? 'LONG' : 'SHORT';
  const confidence = Math.round((Math.max(long, short) / Math.max(long + short, 1)) * 100);
  return { direction, confidence, votes };
}

function phaseFromScores(scores = {}, directionConfidence = 0) {
  const {
    compressionScore,
    ignitionScore,
    continuationEntryScore,
    exhaustionScore,
    reversalFormationScore,
    lateEntryRisk
  } = scores;

  if (directionConfidence < 45 && compressionScore < 65) return 'NO_CLEAR_MOVEMENT';
  if (reversalFormationScore >= 70 && exhaustionScore >= 60) return 'REVERSAL_WATCH';
  if (exhaustionScore >= 72) return 'EXHAUSTION';
  if (lateEntryRisk >= 56 && continuationEntryScore < 78) return 'EXTENDED_MOVE';
  if (ignitionScore >= 68 && lateEntryRisk < 56) return 'IGNITION';
  if (compressionScore >= 52 && ignitionScore < 58) return 'COMPRESSION';
  if (continuationEntryScore >= 68 && lateEntryRisk < 56) return 'CONTINUATION_ENTRY';
  if (ignitionScore >= 56 || continuationEntryScore >= 58) return 'EARLY_EXPANSION';
  return 'NO_CLEAR_MOVEMENT';
}

export function analyzeMovementLifecycle({
  klines5m = [],
  klines15m = [],
  klines1h = [],
  currentPrice = 0,
  stage1 = {},
  stage2 = {},
  stage6 = {},
  earlyMove = {},
  derivatives = {}
} = {}) {
  const frames = {
    '5m': buildFrameMetrics(klines5m),
    '15m': buildFrameMetrics(klines15m),
    '1h': buildFrameMetrics(klines1h)
  };
  const directionChoice = chooseDirection({ stage1, earlyMove, frames });
  const direction = directionChoice.direction;

  if (direction === 'NEUTRAL') {
    return {
      version: 'movement-lifecycle-v1',
      available: false,
      phase: 'NO_CLEAR_MOVEMENT',
      direction,
      scores: {
        compressionScore: 0,
        ignitionScore: 0,
        continuationEntryScore: 0,
        exhaustionScore: 0,
        reversalFormationScore: 0,
        lateEntryRisk: 0
      },
      reasons: ['sem_direcao_suficiente'],
      shouldWatch: false,
      allowsScout: false,
      blocksChase: false,
      currentPrice: Number(currentPrice || 0)
    };
  }

  const scoredFrames = [
    { timeframe: '5m', weight: 1.2, scores: scoreFrame(frames['5m'], direction), metrics: frames['5m'] },
    { timeframe: '15m', weight: 1.35, scores: scoreFrame(frames['15m'], direction), metrics: frames['15m'] },
    { timeframe: '1h', weight: 0.8, scores: scoreFrame(frames['1h'], direction), metrics: frames['1h'] }
  ];

  const sweepAligned = Array.isArray(stage2?.sweeps) && stage2.sweeps.some(sweep => {
    const type = String(sweep?.type || sweep?.direction || '').toLowerCase();
    return direction === 'LONG' ? /low|bull|down/.test(type) : /high|bear|up/.test(type);
  });
  const choch = stage1?.choch === true;
  const stageExhaustion =
    stage6?.isWeakening === true ||
    Number(stage6?.exhaustionLevel || 0) >= 0.6 ||
    Number(stage6?.absorptionLevel || 0) >= 0.6;
  const oiChangePct = Number(derivatives?.oiChangePct ?? derivatives?.openInterestChangePct ?? 0) || 0;

  let compressionScore = weightedAverage(scoredFrames, 'compression');
  let ignitionScore = weightedAverage(scoredFrames, 'ignition');
  let continuationEntryScore = weightedAverage(scoredFrames, 'continuation');
  let exhaustionScore = weightedAverage(scoredFrames, 'exhaustion');
  let reversalFormationScore = weightedAverage(scoredFrames, 'reversalFormation');
  let lateEntryRisk = weightedAverage(scoredFrames, 'late');

  if (earlyMove?.direction === direction && earlyMove?.available === true) {
    ignitionScore += Math.min(16, Number(earlyMove.score || 0) * 0.18);
    continuationEntryScore += earlyMove.scoutBias ? 8 : 4;
  }
  if (oiChangePct >= 0.4) ignitionScore += 5;
  if (stage1?.trend === (direction === 'LONG' ? 'bullish' : 'bearish')) continuationEntryScore += 6;
  if (stage1?.phase === 'pullback') continuationEntryScore += 7;
  if (stageExhaustion) {
    exhaustionScore += 12;
    reversalFormationScore += 9;
  }
  if (sweepAligned) reversalFormationScore += 10;
  if (choch) reversalFormationScore += 10;

  const scores = {
    compressionScore: round1(clamp(compressionScore, 0, 100)),
    ignitionScore: round1(clamp(ignitionScore, 0, 100)),
    continuationEntryScore: round1(clamp(continuationEntryScore, 0, 100)),
    exhaustionScore: round1(clamp(exhaustionScore, 0, 100)),
    reversalFormationScore: round1(clamp(reversalFormationScore, 0, 100)),
    lateEntryRisk: round1(clamp(lateEntryRisk, 0, 100))
  };
  const phase = phaseFromScores(scores, directionChoice.confidence);
  const reasons = [
    ...new Set([
      ...scoredFrames.flatMap(row => row.scores.reasons || []),
      earlyMove?.direction === direction && earlyMove?.available ? 'early_move_alinhado' : null,
      oiChangePct >= 0.4 ? 'open_interest_acordando' : null,
      stage1?.phase === 'pullback' ? 'pullback_estrutural' : null,
      stageExhaustion ? 'motor_de_reversao_detectou_perda_de_forca' : null,
      sweepAligned ? 'liquidez_varrida_a_favor_da_virada' : null,
      choch ? 'choch_presente' : null
    ].filter(Boolean))
  ];

  const shouldWatch = ['COMPRESSION', 'IGNITION', 'EARLY_EXPANSION', 'CONTINUATION_ENTRY', 'REVERSAL_WATCH'].includes(phase);
  const strongIgnitionScout = ['IGNITION', 'EARLY_EXPANSION'].includes(phase) &&
    scores.ignitionScore >= 72 &&
    scores.continuationEntryScore >= 70 &&
    scores.lateEntryRisk <= 62 &&
    scores.exhaustionScore < 60;
  const allowsScout = (['IGNITION', 'CONTINUATION_ENTRY', 'EARLY_EXPANSION'].includes(phase) &&
    scores.lateEntryRisk < 56 &&
    scores.exhaustionScore < 70) || strongIgnitionScout;
  const blocksChase = ['EXTENDED_MOVE', 'EXHAUSTION'].includes(phase) ||
    scores.lateEntryRisk >= 76 ||
    (scores.lateEntryRisk >= 56 && scores.continuationEntryScore < 78) ||
    (scores.exhaustionScore >= 72 && scores.continuationEntryScore < 78);

  return {
    version: 'movement-lifecycle-v1',
    available: true,
    phase,
    direction,
    directionConfidence: directionChoice.confidence,
    scores,
    reasons,
    shouldWatch,
    allowsScout,
    blocksChase,
    currentPrice: Number(currentPrice || 0),
    nextTrigger: buildNextTrigger({ phase, direction }),
    diagnostics: {
      votes: directionChoice.votes,
      oiChangePct: round2(oiChangePct),
      sweepAligned,
      choch,
      stageExhaustion,
      frames: Object.fromEntries(scoredFrames.map(row => [
        row.timeframe,
        {
          available: row.metrics.available,
          direction: row.metrics.direction,
          close: round2(row.metrics.close),
          rsi: round1(row.metrics.rsi),
          adx: row.metrics.adx == null ? null : round1(row.metrics.adx),
          ema21DistanceAtr: row.metrics.ema21DistanceAtr == null ? null : round2(row.metrics.ema21DistanceAtr),
          vwapDistancePct: row.metrics.vwapDistancePct == null ? null : round2(row.metrics.vwapDistancePct),
          volumeRatio: round2(row.metrics.volumeRatio),
          change12: round2(row.metrics.change12),
          scores: row.scores
        }
      ]))
    }
  };
}

// Observational mapping only: this never grants or changes execution authority.
export function buildMovementStageObservation({ enabled = false, lifecycle, timing, dataQuality, dataQualityGate, collection } = {}) {
  if (enabled !== true) return null;
  const required = dataQuality?.requiredTimeframes;
  const identityKey = value => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const provenanceValid = Array.isArray(required) && required.length > 0 && required.every(tf => {
    const row = dataQuality.timeframes?.[tf], source = collection?.[tf];
    return row?.identityValid === true && row?.absoluteFresh === true && row?.integritySafe === true &&
      Number.isFinite(row.lastClosedAt) && row.lastClosedAt <= dataQuality.decisionAt &&
      source?.exchange && source.exchange === dataQuality.exchange && source.marketType && source.marketType === dataQuality.marketType &&
      source.symbol && identityKey(source.symbol) === identityKey(dataQuality.symbol) &&
      Number.isFinite(source.requestedAt) && Number.isFinite(source.receivedAt) &&
      source.requestedAt <= source.receivedAt && source.receivedAt <= dataQuality.decisionAt;
  });
  const dataValid = dataQuality?.executionAllowed === true && dataQualityGate?.executionAllowed === true && Number.isFinite(dataQuality?.decisionAt) &&
    Array.isArray(dataQuality?.hardBlockers) && dataQuality.hardBlockers.length === 0 && provenanceValid;
  const stages = { COMPRESSION: 'PREPARATION', IGNITION: 'STARTED', EARLY_EXPANSION: 'STARTED',
    CONTINUATION_ENTRY: 'CONTINUATION', EXTENDED_MOVE: 'EXTENDED_TREND', EXHAUSTION: 'POSSIBLE_EXHAUSTION',
    REVERSAL_WATCH: 'REVERSAL_CANDIDATE' };
  const available = dataValid && lifecycle?.available === true;
  const stage = !dataValid ? 'INSUFFICIENT_DATA' : available ? (stages[lifecycle.phase] || 'UNKNOWN') : 'UNKNOWN';
  const trendDirection = available && ['LONG', 'SHORT'].includes(lifecycle.direction) ? lifecycle.direction : 'UNKNOWN';
  const entryCondition = dataValid && timing?.available === true && timing.blocked === true && timing.action === 'WAIT_PULLBACK'
    ? 'WAIT_PULLBACK' : 'NOT_EVALUATED';
  return { version: 'movement-stage-observation-v1', stage, trendDirection, entryCondition,
    technicalConfirmation: 'NOT_EVALUATED', operational: false, executionPermission: 'NOT_EVALUATED',
    decisionAt: dataValid ? dataQuality.decisionAt : null,
    sourcePhase: available ? lifecycle.phase : null, sourceTiming: dataValid && timing?.available === true ? timing.phase : null,
    reasons: dataValid ? [] : ['DATA_QUALITY_UNAVAILABLE_OR_BLOCKED'] };
}

function buildNextTrigger({ phase, direction }) {
  const side = direction === 'LONG' ? 'compra' : direction === 'SHORT' ? 'venda' : 'direcao';
  const map = {
    COMPRESSION: `Aguardar rompimento da borda com candle forte e volume para ${side}.`,
    IGNITION: `Permitir scout pequeno se o 1m/5m confirmar fluxo e nao estiver longe da VWAP/EMA.`,
    EARLY_EXPANSION: `Monitorar primeiro pullback curto; entrar pequeno apenas se segurar valor.`,
    CONTINUATION_ENTRY: `Buscar entrada em pullback/reteste saudavel, sem perseguir candle esticado.`,
    EXTENDED_MOVE: 'Nao perseguir. Aguardar pullback ou exaustao confirmada.',
    EXHAUSTION: 'Nao entrar na continuidade. Vigiar possivel reversao.',
    REVERSAL_WATCH: 'Vigiar sweep/reclaim/CHOCH antes de qualquer entrada contra tendencia.',
    NO_CLEAR_MOVEMENT: 'Sem fase operacional clara.'
  };
  return map[phase] || map.NO_CLEAR_MOVEMENT;
}
