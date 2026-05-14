import * as smartMoney from '../analysis/smartMoney.js';

/**
 * Filtro de Estágio 0: Ticker (Volume e Variação)
 * Evita baixar candles para moedas sem liquidez.
 */
export function tickerPrefilter(asset, options = {}) {
  if (options.isFocused) return { pass: true };
  
  const minVolume = 5000000; // $5M volume mínimo
  const volume = parseFloat(asset.volume24h || 0);
  
  if (volume < minVolume) {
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
  const isSqueeze = squeezeObj?.isSqueeze || false;

  // 1. Tendência (Pular se for focado ou candidato a Squeeze)
  if (!options.isFocused && mode === 'safe' && structure.trend === 'ranging' && !isSqueeze) {
    return { pass: false, reason: 'Mercado lateral (SMC Neutral)' };
  }

  // 2. Volatilidade Mínima e Chop Filter (Pular se for Squeeze em compressão preparatória)
  const lastCandle = closedKlines[closedKlines.length - 1];
  const avgRange = closedKlines.slice(-10).reduce((sum, k) => sum + (k.high - k.low), 0) / 10;
  
  // ✅ FIX V3.0: Exigir range maior para considerar mercado operável
  if (avgRange < lastCandle.close * 0.0025 && !isSqueeze) {
    return { pass: false, reason: 'Baixa volatilidade institucional' };
  }
  
  if (!options.isFocused && mode === 'safe' && structure.trend === 'ranging' && avgRange < lastCandle.close * 0.005 && !isSqueeze) {
    return { pass: false, reason: 'Mercado lateral com chop severo' };
  }

  // 3. Filtro Anti-FOMO
  const low20 = Math.min(...closedKlines.slice(-20).map(k => k.low));
  const high20 = Math.max(...closedKlines.slice(-20).map(k => k.high));
  const maxExpansion = (high20 - low20) / low20 * 100;
  
  if (maxExpansion > 15.0) {
    return { pass: false, reason: 'Movimento exaurido (Anti-FOMO > 15%)' };
  }

  return { pass: true, structure, isSqueezeCandidate: isSqueeze };
}
