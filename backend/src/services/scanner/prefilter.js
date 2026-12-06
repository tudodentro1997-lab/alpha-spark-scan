import * as smartMoney from '../analysis/smartMoney.js';
import * as indicators from '../analysis/indicators.js';
import { getCandleCloseTime, selectClosedCandles } from '../analysis/candleIntegrity.js';

const avg = (values = []) => {
  const clean = values.map(Number).filter(Number.isFinite);
  return clean.length ? clean.reduce((sum, value) => sum + value, 0) / clean.length : 0;
};

function detectPrefilterCompression(klines = []) {
  const candles = Array.isArray(klines) ? klines.filter(k =>
    [k.open, k.high, k.low, k.close].every(value => Number.isFinite(Number(value)))
  ) : [];
  if (candles.length < 50) return { isCompression: false, score: 0 };

  const last50 = candles.slice(-50);
  const last20 = candles.slice(-20);
  const last8 = candles.slice(-8);
  const ranges50 = last50.map(k => Number(k.high) - Number(k.low)).filter(Number.isFinite);
  const ranges20 = last20.map(k => Number(k.high) - Number(k.low)).filter(Number.isFinite);
  const ranges8 = last8.map(k => Number(k.high) - Number(k.low)).filter(Number.isFinite);
  const avgRange50 = avg(ranges50);
  const avgRange20 = avg(ranges20);
  const avgRange8 = avg(ranges8);
  const avgVol20 = avg(last20.map(k => Number(k.volume || 0)));
  const avgVol8 = avg(last8.map(k => Number(k.volume || 0)));
  const lastClose = Number(last20[last20.length - 1]?.close || 0);
  const high20 = Math.max(...last20.map(k => Number(k.high)));
  const low20 = Math.min(...last20.map(k => Number(k.low)));
  const high50 = Math.max(...last50.map(k => Number(k.high)));
  const low50 = Math.min(...last50.map(k => Number(k.low)));
  const range20Pct = low20 > 0 ? ((high20 - low20) / low20) * 100 : 0;
  const range50Pct = low50 > 0 ? ((high50 - low50) / low50) * 100 : 0;
  const position = high20 > low20 ? (lastClose - low20) / (high20 - low20) : 0.5;

  const rangeContracting = avgRange50 > 0 && avgRange20 < avgRange50 * 0.72 && avgRange8 < avgRange20 * 0.86;
  const dryVolume = avgVol20 > 0 && avgVol8 < avgVol20 * 0.82;
  const narrowRange = range50Pct > 0 && range20Pct < range50Pct * 0.65 && range20Pct <= 7;
  const edgePressure = position >= 0.76 || position <= 0.24;
  const notDead = lastClose > 0 && avgRange20 >= lastClose * 0.0012;

  const score = [rangeContracting, dryVolume, narrowRange, edgePressure, notDead].filter(Boolean).length;

  return {
    isCompression: score >= 3 && notDead,
    score,
    rangeContracting,
    dryVolume,
    narrowRange,
    edgePressure,
    range20Pct,
    range50Pct
  };
}

function detectPrefilterMomentum(klines = [], structure = {}, options = {}) {
  const candles = Array.isArray(klines) ? klines.filter(k =>
    [k.open, k.high, k.low, k.close].every(value => Number.isFinite(Number(value)))
  ) : [];
  if (candles.length < 35) return { isMomentumContinuation: false, score: 0 };
  const fastLane = options.fastLane === true;

  const last = candles[candles.length - 1];
  const last24 = candles.slice(-24);
  const last12 = candles.slice(-12);
  const last8 = candles.slice(-8);
  const last6 = candles.slice(-6);
  const last20 = candles.slice(-20);
  const currentPrice = Number(last.close);
  const close24Ago = Number(last24[0]?.close || 0);
  const close12Ago = Number(last12[0]?.close || 0);
  const close6Ago = Number(last6[0]?.close || 0);
  if (!(currentPrice > 0) || !(close24Ago > 0) || !(close12Ago > 0) || !(close6Ago > 0)) {
    return { isMomentumContinuation: false, score: 0 };
  }

  const change24Pct = ((currentPrice - close24Ago) / close24Ago) * 100;
  const change12Pct = ((currentPrice - close12Ago) / close12Ago) * 100;
  const change6Pct = ((currentPrice - close6Ago) / close6Ago) * 100;
  const direction = change24Pct >= 0 ? 'LONG' : 'SHORT';
  const abs24 = Math.abs(change24Pct);
  const abs12 = Math.abs(change12Pct);
  const abs6 = Math.abs(change6Pct);
  const high20 = Math.max(...last20.map(k => Number(k.high)));
  const low20 = Math.min(...last20.map(k => Number(k.low)));
  const range20Pct = low20 > 0 ? ((high20 - low20) / low20) * 100 : 0;
  const avgVol20 = avg(last20.map(k => Number(k.volume || 0)));
  const avgVol8 = avg(last8.map(k => Number(k.volume || 0)));
  const pullbackCandles = last8.filter(k => direction === 'LONG'
    ? Number(k.close) < Number(k.open)
    : Number(k.close) > Number(k.open)
  ).length;
  const continuationCandles = last8.filter(k => direction === 'LONG'
    ? Number(k.close) > Number(k.open)
    : Number(k.close) < Number(k.open)
  ).length;
  const range = Math.max(Number(last.high) - Number(last.low), currentPrice * 0.0001);
  const body = Math.abs(Number(last.close) - Number(last.open));
  const upperWick = Number(last.high) - Math.max(Number(last.close), Number(last.open));
  const lowerWick = Math.min(Number(last.close), Number(last.open)) - Number(last.low);
  const wickTrapRisk = direction === 'LONG'
    ? upperWick > Math.max(body * 1.6, range * 0.45)
    : lowerWick > Math.max(body * 1.6, range * 0.45);

  const structureAligned = direction === 'LONG'
    ? structure?.trend === 'bullish' || structure?.bosDirection === 'bullish'
    : structure?.trend === 'bearish' || structure?.bosDirection === 'bearish';
  const slopeThreshold = fastLane ? 1.8 : 2.5;
  const sixCandleTolerance = fastLane ? 1.0 : 1.2;
  const slopeAligned = direction === 'LONG'
    ? change12Pct > slopeThreshold && change6Pct > -sixCandleTolerance
    : change12Pct < -slopeThreshold && change6Pct < sixCandleTolerance;
  const notOneCandlePump = abs6 <= Math.max(9, abs24 * 0.72);
  const breathingTrend = pullbackCandles >= 1 || structure?.phase === 'pullback';
  const volumeAlive = avgVol20 > 0 && avgVol8 >= avgVol20 * 0.75;
  const activeExpansion = fastLane
    ? abs24 >= 5.0 && abs12 >= 2.0 && range20Pct >= 5
    : abs24 >= 7.5 && abs12 >= 3.5 && range20Pct >= 8;
  const stillTradable = !wickTrapRisk && continuationCandles >= 3 && notOneCandlePump;

  const score = [
    activeExpansion,
    structureAligned || slopeAligned,
    volumeAlive,
    stillTradable,
    breathingTrend,
    abs24 <= 35
  ].filter(Boolean).length;

  return {
    isMomentumContinuation: score >= 4,
    score,
    direction,
    change24Pct,
    change12Pct,
    change6Pct,
    range20Pct,
    volumeAlive,
    breathingTrend,
    wickTrapRisk,
    fastLane,
    reason: direction === 'LONG'
      ? 'MOMENTUM_CONTINUATION_WATCH_LONG'
      : 'MOMENTUM_CONTINUATION_WATCH_SHORT'
  };
}

/**
 * Filtro de Estágio 0: Ticker (Volume e Variação)
 * Evita baixar candles para moedas sem liquidez.
 */
export function detectPrefilterTurningPoint(klines = [], structure = {}) {
  const candles = Array.isArray(klines) ? klines.filter(k =>
    [k.open, k.high, k.low, k.close].every(value => Number.isFinite(Number(value)))
  ) : [];
  const priorTrend = String(structure?.trend || '').toLowerCase();
  if (candles.length < 35 || !['bullish', 'bearish'].includes(priorTrend)) {
    return { isTurningPointCandidate: false, score: 0, direction: 'NEUTRAL', evidence: [] };
  }

  const closes = candles.map(k => Number(k.close));
  const volumes = candles.map(k => Number(k.volume || 0));
  const direction = priorTrend === 'bullish' ? 'SHORT' : 'LONG';
  const last = candles[candles.length - 1];
  const prior = candles[candles.length - 2];
  const range = Math.max(Number(last.high) - Number(last.low), Number(last.close) * 0.0001);
  const body = Math.abs(Number(last.close) - Number(last.open));
  const upperWick = Number(last.high) - Math.max(Number(last.open), Number(last.close));
  const lowerWick = Math.min(Number(last.open), Number(last.close)) - Number(last.low);
  const rejection = direction === 'SHORT' ? upperWick >= range * 0.42 : lowerWick >= range * 0.42;
  const counterResponse = direction === 'SHORT'
    ? Number(last.close) < Number(last.open) && body >= range * 0.2
    : Number(last.close) > Number(last.open) && body >= range * 0.2;

  const ema21Values = indicators.calcEMA(closes, 21) || [];
  const atrValues = indicators.calcATR(candles, 14, true) || [];
  const rsiValues = indicators.calcRSI(closes, 14, true) || [];
  const macdValues = indicators.calcMACD(closes, true)?.histogram || [];
  const ema21 = ema21Values[ema21Values.length - 1];
  const atr = [...atrValues].reverse().find(Number.isFinite) || 0;
  const rsi = [...rsiValues].reverse().find(Number.isFinite);
  const macd = [...macdValues].reverse().find(Number.isFinite);
  const previousMacd = [...macdValues.slice(0, -1)].reverse().find(Number.isFinite);
  const distanceFromEmaAtr = atr > 0 && Number.isFinite(ema21)
    ? Math.abs(Number(last.close) - ema21) / atr
    : 0;
  const extended = direction === 'SHORT'
    ? Number(last.close) > ema21 && distanceFromEmaAtr >= 1.1
    : Number(last.close) < ema21 && distanceFromEmaAtr >= 1.1;
  const rsiTired = direction === 'SHORT'
    ? Number.isFinite(rsi) && rsi >= 64
    : Number.isFinite(rsi) && rsi <= 36;
  const macdFading = direction === 'SHORT'
    ? Number.isFinite(macd) && Number.isFinite(previousMacd) && macd < previousMacd
    : Number.isFinite(macd) && Number.isFinite(previousMacd) && macd > previousMacd;
  const avgVolume20 = avg(volumes.slice(-20));
  const effortNoProgress = avgVolume20 > 0 &&
    Number(last.volume || 0) >= avgVolume20 * 1.45 &&
    (body <= range * 0.4 || rejection);
  const priorClose = Number(candles[Math.max(0, candles.length - 12)]?.close || last.close);
  const directionalStretch = atr > 0 && (
    direction === 'SHORT'
      ? (Number(last.close) - priorClose) / atr >= 2.4
      : (priorClose - Number(last.close)) / atr >= 2.4
  );
  const firstFailure = direction === 'SHORT'
    ? Number(last.close) < Number(prior.close) || rejection
    : Number(last.close) > Number(prior.close) || rejection;
  const evidence = [
    extended && 'preco_estendido',
    directionalStretch && 'movimento_esticado',
    rsiTired && 'rsi_cansando',
    macdFading && 'momentum_perdendo_forca',
    rejection && 'pavio_de_rejeicao',
    counterResponse && 'primeira_reacao_contraria',
    effortNoProgress && 'muito_esforco_sem_avanco'
  ].filter(Boolean);
  const isTurningPointCandidate = evidence.length >= 3 &&
    firstFailure &&
    (extended || directionalStretch || rsiTired || macdFading) &&
    (rejection || counterResponse || effortNoProgress);

  return {
    isTurningPointCandidate,
    score: Math.min(100, 28 + (evidence.length * 10)),
    direction,
    priorTrend,
    distanceFromEmaAtr: Number(distanceFromEmaAtr.toFixed(2)),
    evidence
  };
}

export function tickerPrefilter(asset, options = {}) {
  const fastDiscovery = options.fastDiscovery === true;
  const marketType = String(options.marketType || asset.marketType || 'spot').toLowerCase();
  const traditionalMarket = ['forex', 'stock', 'stocks', 'commodity', 'commodities'].includes(marketType);
  const spreadCeilings = { forex: 0.25, stock: 1.5, stocks: 1.5, commodity: 1.0, commodities: 1.0 };
  const defaultMaxSpreadPct = spreadCeilings[marketType] ?? (fastDiscovery ? 0.9 : 0.6);
  const configuredMaxSpreadPct = Number(options.maxSpreadPct ?? defaultMaxSpreadPct);
  const maxSpreadPct = Number.isFinite(configuredMaxSpreadPct) && configuredMaxSpreadPct >= 0
    ? configuredMaxSpreadPct
    : defaultMaxSpreadPct;
  const minVolume = Number(options.minVolume || (fastDiscovery ? 1000000 : 5000000));
  const compressionWatchVolume = Number(options.compressionWatchVolume || (fastDiscovery ? 750000 : 1500000));
  const hotMoverVolume = Number(options.hotMoverVolume || (fastDiscovery ? 750000 : 1000000));
  const hotMoverChangePct = Number(options.hotMoverChangePct || (fastDiscovery ? 1.2 : 4.0));
  const volume = parseFloat(asset.volume24h || 0);
  const price = Number(asset.price || 0);
  const absChange = Math.abs(Number(asset.change24h || 0));
  const explicitSpreadPct = asset.spreadPct === null || asset.spreadPct === undefined
    ? null
    : Number(asset.spreadPct);
  const bid = Number(asset.bid || 0);
  const ask = Number(asset.ask || 0);
  const midpoint = bid > 0 && ask > 0 ? (bid + ask) / 2 : 0;
  const computedSpreadPct = midpoint > 0 && ask >= bid ? ((ask - bid) / midpoint) * 100 : null;
  const spreadPct = Number.isFinite(explicitSpreadPct) && explicitSpreadPct >= 0
    ? explicitSpreadPct
    : computedSpreadPct;

  if (traditionalMarket && !(Number.isFinite(price) && price > 0)) {
    return { pass: false, reason: 'Preco tradicional indisponivel', hardBlocker: 'INVALID_OR_STALE_PRICE' };
  }

  if (Number.isFinite(spreadPct) && spreadPct > maxSpreadPct) {
    return {
      pass: false,
      reason: `Spread alto (${spreadPct.toFixed(2)}%)`,
      hardBlocker: 'SPREAD_TOO_WIDE',
      spreadPct,
      maxSpreadPct
    };
  }

  if (options.isFocused) return { pass: true };

  if (traditionalMarket && asset.volumeReliable === false) {
    return {
      pass: true,
      reason: 'Volume centralizado indisponivel; elegibilidade baseada em preco, spread e estrutura.',
      volumeUnavailable: true
    };
  }

  if (volume >= hotMoverVolume && absChange >= hotMoverChangePct) {
    return {
      pass: true,
      reason: `Movimento forte em andamento (${absChange.toFixed(1)}% em 24h)`,
      hotMomentumWatchCandidate: true
    };
  }
  
  if (volume < minVolume) {
    if (volume >= compressionWatchVolume) {
      return {
        pass: true,
        reason: `Volume abaixo do ideal, mas elegivel para watchlist de compressao ($${(volume/1e6).toFixed(1)}M)`,
        lowLiquidityWatchCandidate: true
      };
    }
    return { pass: false, reason: `Volume baixo ($${(volume/1e6).toFixed(1)}M)` };
  }
  return { pass: true };
}

/**
 * Filtro de Estágio 1: Estrutura e Volatilidade
 * Isolado de scanningService para maior performance.
 */
export function structurePrefilter(asset, klines, options = {}) {
  if (!klines || klines.length < 20) {
    return { pass: false, reason: 'Dados insuficientes' };
  }

  const mode = options.mode || 'safe';
  const forceDeepAnalysis = options.fixedCycleAsset === true;
  const marketType = String(options.marketType || asset.marketType || 'spot').toLowerCase();
  const volatilityPolicy = {
    forex: { minRangeRatio: 0.00035, rangeScoutRatio: 0.0005, chopRatio: 0.001, maxExpansionPct: 3 },
    stock: { minRangeRatio: 0.0015, rangeScoutRatio: 0.0025, chopRatio: 0.0035, maxExpansionPct: 20 },
    stocks: { minRangeRatio: 0.0015, rangeScoutRatio: 0.0025, chopRatio: 0.0035, maxExpansionPct: 20 },
    commodity: { minRangeRatio: 0.001, rangeScoutRatio: 0.0018, chopRatio: 0.0025, maxExpansionPct: 12 },
    commodities: { minRangeRatio: 0.001, rangeScoutRatio: 0.0018, chopRatio: 0.0025, maxExpansionPct: 12 }
  }[marketType] || { minRangeRatio: 0.0025, rangeScoutRatio: 0.0035, chopRatio: 0.005, maxExpansionPct: 15 };
  const timeframe = options.timeframe || (options.fastLane ? '15m' : '1h');
  const closedKlines = selectClosedCandles(klines);
  if (closedKlines.length < 20) return { pass: false, reason: 'Dados insuficientes' };
  const asOfTime = Number.isFinite(options.asOfTime) ? options.asOfTime : Date.now();
  if (closedKlines.some(candle => {
    const closeTime = getCandleCloseTime(candle, timeframe);
    return closeTime !== null && closeTime > asOfTime;
  })) return { pass: false, reason: 'Candle futuro', hardBlocker: 'FUTURE_CANDLE' };
  const structure = smartMoney.detectStructure(closedKlines, timeframe);
  const squeezeObj = smartMoney.calculateSqueeze(closedKlines);
  const compression = detectPrefilterCompression(closedKlines);
  const momentum = detectPrefilterMomentum(closedKlines, structure, { fastLane: options.fastLane === true });
  const turningPoint = detectPrefilterTurningPoint(closedKlines, structure);
  const isSqueeze = squeezeObj?.isSqueeze || compression.isCompression || false;
  const lastCandle = closedKlines[closedKlines.length - 1];
  const avgRange = closedKlines.slice(-10).reduce((sum, k) => sum + (k.high - k.low), 0) / 10;
  const low20 = Math.min(...closedKlines.slice(-20).map(k => k.low));
  const high20 = Math.max(...closedKlines.slice(-20).map(k => k.high));
  const maxExpansion = (high20 - low20) / low20 * 100;
  const rangePosition = high20 > low20 ? (lastCandle.close - low20) / (high20 - low20) : 0.5;
  const rangeEdgePressure = rangePosition >= 0.72 || rangePosition <= 0.28;
  const rangeScoutCandidate = !options.isFocused &&
    mode === 'safe' &&
    structure.trend === 'ranging' &&
    rangeEdgePressure &&
    avgRange >= lastCandle.close * volatilityPolicy.rangeScoutRatio &&
    maxExpansion <= volatilityPolicy.maxExpansionPct;

  // 1. Tendência (Pular se for focado ou candidato a Squeeze)
  if (!forceDeepAnalysis && !options.isFocused && mode === 'safe' && structure.trend === 'ranging' && !isSqueeze && !rangeScoutCandidate && !momentum.isMomentumContinuation && !turningPoint.isTurningPointCandidate) {
    return { pass: false, reason: 'Mercado lateral (SMC Neutral)' };
  }

  // 2. Volatilidade Mínima e Chop Filter (Pular se for Squeeze em compressão preparatória)
  // ✅ FIX V3.0: Exigir range maior para considerar mercado operável
  if (!forceDeepAnalysis && avgRange < lastCandle.close * volatilityPolicy.minRangeRatio && !isSqueeze && !turningPoint.isTurningPointCandidate) {
    return { pass: false, reason: 'Baixa volatilidade institucional' };
  }
  
  if (!forceDeepAnalysis && !options.isFocused && mode === 'safe' && structure.trend === 'ranging' && avgRange < lastCandle.close * volatilityPolicy.chopRatio && !isSqueeze && !rangeScoutCandidate && !momentum.isMomentumContinuation && !turningPoint.isTurningPointCandidate) {
    return { pass: false, reason: 'Mercado lateral com chop severo' };
  }

  // 3. Filtro Anti-FOMO
  if (!forceDeepAnalysis && maxExpansion > volatilityPolicy.maxExpansionPct && !compression.isCompression && !momentum.isMomentumContinuation && !turningPoint.isTurningPointCandidate) {
    return { pass: false, reason: `Movimento exaurido (Anti-FOMO > ${volatilityPolicy.maxExpansionPct}%)` };
  }

  const scoutCandidate = rangeScoutCandidate || momentum.isMomentumContinuation || turningPoint.isTurningPointCandidate;
  const scoutCandidateReason = rangeScoutCandidate
    ? 'Range em borda com volatilidade suficiente para monitorar rompimento/rejeicao.'
    : momentum.isMomentumContinuation
      ? 'MOMENTUM_CONTINUATION_WATCH'
      : turningPoint.isTurningPointCandidate
        ? 'PREFILTER_REVERSAL_FORMING_WATCH'
      : null;

  return {
    pass: true,
    structure,
    isSqueezeCandidate: isSqueeze,
    momentumCandidate: momentum.isMomentumContinuation,
    momentum,
    turningPointCandidate: turningPoint.isTurningPointCandidate,
    turningPoint,
    scoutCandidate,
    scoutCandidateReason,
    compression,
    rangePosition,
    timeframe,
    marketType,
    volatilityPolicy,
    maxExpansion,
    fixedCycleObservation: forceDeepAnalysis
  };
}
