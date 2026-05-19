import * as smartMoney from '../analysis/smartMoney.js';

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

/**
 * Filtro de Estágio 0: Ticker (Volume e Variação)
 * Evita baixar candles para moedas sem liquidez.
 */
export function tickerPrefilter(asset, options = {}) {
  if (options.isFocused) return { pass: true };
  
  const minVolume = 5000000; // $5M volume mínimo
  const compressionWatchVolume = Number(options.compressionWatchVolume || 2500000);
  const volume = parseFloat(asset.volume24h || 0);
  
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
  const closedKlines = klines.length > 1 ? klines.slice(0, -1) : klines;
  const structure = smartMoney.detectStructure(closedKlines, '1h');
  const squeezeObj = smartMoney.calculateSqueeze(closedKlines);
  const compression = detectPrefilterCompression(closedKlines);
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
    avgRange >= lastCandle.close * 0.0035 &&
    maxExpansion <= 12;

  // 1. Tendência (Pular se for focado ou candidato a Squeeze)
  if (!options.isFocused && mode === 'safe' && structure.trend === 'ranging' && !isSqueeze && !rangeScoutCandidate) {
    return { pass: false, reason: 'Mercado lateral (SMC Neutral)' };
  }

  // 2. Volatilidade Mínima e Chop Filter (Pular se for Squeeze em compressão preparatória)
  // ✅ FIX V3.0: Exigir range maior para considerar mercado operável
  if (avgRange < lastCandle.close * 0.0025 && !isSqueeze) {
    return { pass: false, reason: 'Baixa volatilidade institucional' };
  }
  
  if (!options.isFocused && mode === 'safe' && structure.trend === 'ranging' && avgRange < lastCandle.close * 0.005 && !isSqueeze && !rangeScoutCandidate) {
    return { pass: false, reason: 'Mercado lateral com chop severo' };
  }

  // 3. Filtro Anti-FOMO
  if (maxExpansion > 15.0 && !compression.isCompression) {
    return { pass: false, reason: 'Movimento exaurido (Anti-FOMO > 15%)' };
  }

  return {
    pass: true,
    structure,
    isSqueezeCandidate: isSqueeze,
    scoutCandidate: rangeScoutCandidate || false,
    scoutCandidateReason: rangeScoutCandidate ? 'Range em borda com volatilidade suficiente para monitorar rompimento/rejeicao.' : null,
    compression,
    rangePosition,
    maxExpansion
  };
}
