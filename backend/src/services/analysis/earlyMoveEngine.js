const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round1 = value => Number((Number(value || 0)).toFixed(1));

function normalizeCandles(klines = []) {
  return Array.isArray(klines)
    ? klines.map(k => ({
        open: Number(k.open),
        high: Number(k.high),
        low: Number(k.low),
        close: Number(k.close),
        volume: Number(k.volume || 0),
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

function directionFromFrame(candles = []) {
  if (candles.length < 30) {
    return { direction: 'NEUTRAL', confidence: 0, metrics: {}, reasons: [] };
  }

  const last = candles[candles.length - 1];
  const last6 = candles.slice(-6);
  const last8 = candles.slice(-8);
  const last12 = candles.slice(-12);
  const last20 = candles.slice(-20);
  const last50 = candles.slice(-50);
  const current = last.close;
  const change6 = pctChange(last6[0]?.close, current);
  const change12 = pctChange(last12[0]?.close, current);
  const change20 = pctChange(last20[0]?.close, current);
  const high20 = Math.max(...last20.map(k => k.high));
  const low20 = Math.min(...last20.map(k => k.low));
  const high50 = last50.length ? Math.max(...last50.map(k => k.high)) : high20;
  const low50 = last50.length ? Math.min(...last50.map(k => k.low)) : low20;
  const range20 = Math.max(0, high20 - low20);
  const range50 = Math.max(range20, high50 - low50);
  const rangePosition = range20 > 0 ? (current - low20) / range20 : 0.5;
  const ranges20 = last20.map(k => k.high - k.low);
  const ranges8 = last8.map(k => k.high - k.low);
  const avgRange20 = avg(ranges20);
  const avgRange8 = avg(ranges8);
  const avgVolume20 = avg(last20.map(k => k.volume));
  const avgVolume6 = avg(last6.map(k => k.volume));
  const lastVolumeRatio = avgVolume20 > 0 ? last.volume / avgVolume20 : 0;
  const recentVolumeRatio = avgVolume20 > 0 ? avgVolume6 / avgVolume20 : 0;
  const body = Math.abs(last.close - last.open);
  const range = Math.max(last.high - last.low, current * 0.0001);
  const bodyRatio = body / range;
  const rangeExpansion = avgRange20 > 0 && range > avgRange20 * 1.08;
  const compressedBefore = range50 > 0 && range20 < range50 * 0.72 && avgRange8 <= avgRange20 * 0.9;
  const dryThenWaking = recentVolumeRatio <= 0.95 && lastVolumeRatio >= 1.05;
  const longPressure = rangePosition >= 0.70 || change12 >= 1.6 || change20 >= 3;
  const shortPressure = rangePosition <= 0.30 || change12 <= -1.6 || change20 <= -3;
  const displacementLong = last.close > last.open && bodyRatio >= 0.52 && rangeExpansion;
  const displacementShort = last.close < last.open && bodyRatio >= 0.52 && rangeExpansion;
  const higherLows = last8.slice(1).filter((k, index) => k.low >= last8[index].low).length >= 4;
  const lowerHighs = last8.slice(1).filter((k, index) => k.high <= last8[index].high).length >= 4;
  const extended = Math.abs(change20) > 18 || Math.abs(change6) > Math.max(8, Math.abs(change20) * 0.75);

  const longScore = [
    longPressure,
    change12 > 0.6,
    higherLows,
    displacementLong,
    compressedBefore,
    dryThenWaking,
    !extended
  ].filter(Boolean).length;
  const shortScore = [
    shortPressure,
    change12 < -0.6,
    lowerHighs,
    displacementShort,
    compressedBefore,
    dryThenWaking,
    !extended
  ].filter(Boolean).length;
  const direction = longScore > shortScore ? 'LONG' : shortScore > longScore ? 'SHORT' : 'NEUTRAL';
  const confidence = Math.max(longScore, shortScore);
  const reasons = [];

  if (compressedBefore) reasons.push('compressao_recente');
  if (dryThenWaking) reasons.push('volume_saindo_do_seco');
  if (direction === 'LONG' && longPressure) reasons.push('pressao_na_borda_de_cima');
  if (direction === 'SHORT' && shortPressure) reasons.push('pressao_na_borda_de_baixo');
  if (direction === 'LONG' && higherLows) reasons.push('fundos_ascendentes');
  if (direction === 'SHORT' && lowerHighs) reasons.push('topos_descendentes');
  if ((direction === 'LONG' && displacementLong) || (direction === 'SHORT' && displacementShort)) reasons.push('candle_de_deslocamento_inicial');
  if (extended) reasons.push('movimento_ja_estendido');

  return {
    direction,
    confidence,
    reasons,
    metrics: {
      change6: round1(change6),
      change12: round1(change12),
      change20: round1(change20),
      rangePosition: round1(rangePosition * 100),
      lastVolumeRatio: round1(lastVolumeRatio),
      recentVolumeRatio: round1(recentVolumeRatio),
      bodyRatio: round1(bodyRatio * 100),
      compressedBefore,
      extended
    }
  };
}

export function detectEarlyMove({
  klines5m = [],
  klines15m = [],
  derivatives = {},
  stage1 = {},
  currentPrice = 0
} = {}) {
  const frame5m = directionFromFrame(normalizeCandles(klines5m));
  const frame15m = directionFromFrame(normalizeCandles(klines15m));
  const candidates = [frame5m, frame15m].filter(frame => frame.direction === 'LONG' || frame.direction === 'SHORT');

  if (!candidates.length) {
    return {
      version: 'early-move-v1',
      available: false,
      direction: 'NEUTRAL',
      score: 0,
      phase: 'NO_EARLY_MOVE',
      reasons: ['sem_pressao_direcional_inicial'],
      shouldWatch: false,
      scoutBias: false
    };
  }

  const longVotes = candidates.filter(frame => frame.direction === 'LONG').length;
  const shortVotes = candidates.filter(frame => frame.direction === 'SHORT').length;
  const direction = longVotes > shortVotes ? 'LONG' : shortVotes > longVotes ? 'SHORT' : candidates[0].direction;
  const alignedFrames = candidates.filter(frame => frame.direction === direction);
  const avgConfidence = avg(alignedFrames.map(frame => frame.confidence));
  const frameAgreement = alignedFrames.length >= 2;
  const oiChangePct = Number(derivatives?.oiChangePct ?? derivatives?.openInterestChangePct ?? 0);
  const oiWaking = oiChangePct >= 0.3;
  const structureAligned = direction === 'LONG'
    ? stage1?.trend === 'bullish' || stage1?.bosDirection === 'bullish'
    : stage1?.trend === 'bearish' || stage1?.bosDirection === 'bearish';
  const structureNotOpposing = direction === 'LONG'
    ? stage1?.trend !== 'bearish'
    : stage1?.trend !== 'bullish';
  const isCompressionBuild = alignedFrames.some(frame => frame.metrics.compressedBefore === true);
  const isDisplacement = alignedFrames.some(frame => frame.reasons.includes('candle_de_deslocamento_inicial'));
  const extended = alignedFrames.some(frame => frame.metrics.extended === true);

  let score = 38 + (avgConfidence * 6);
  if (frameAgreement) score += 10;
  if (oiWaking) score += 6;
  if (structureAligned) score += 8;
  else if (structureNotOpposing) score += 4;
  if (isCompressionBuild) score += 7;
  if (isDisplacement) score += 7;
  if (extended) score -= 18;
  score = Math.round(clamp(score, 0, 100));

  const reasons = [
    ...new Set([
      ...alignedFrames.flatMap(frame => frame.reasons),
      frameAgreement ? '5m_e_15m_apontam_mesma_direcao' : null,
      oiWaking ? 'open_interest_comecando_a_subir' : null,
      structureAligned ? 'estrutura_alinhada' : structureNotOpposing ? 'estrutura_nao_contra' : null,
      extended ? 'risco_de_perseguir_movimento_estendido' : null
    ].filter(Boolean))
  ];

  return {
    version: 'early-move-v1',
    available: score >= 50,
    direction,
    score,
    phase: isCompressionBuild && !isDisplacement ? 'PRE_EXPLOSION' : 'EARLY_EXPANSION',
    reasons,
    shouldWatch: score >= 50,
    scoutBias: score >= 65 && !extended,
    currentPrice: Number(currentPrice || 0),
    frames: {
      '5m': frame5m,
      '15m': frame15m
    },
    metrics: {
      frameAgreement,
      oiChangePct: round1(oiChangePct),
      structureTrend: stage1?.trend || null,
      isCompressionBuild,
      isDisplacement,
      extended
    }
  };
}
