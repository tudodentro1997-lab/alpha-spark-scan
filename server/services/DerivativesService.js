import { exchangeManager } from '../exchanges/ExchangeManager.js';

/**
 * DerivativesService — Real-time Derivatives data with smart fallback
 * Uses ExchangeManager to handle 451 errors and exchange consistency
 */

/**
 * Main aggregator with Fallback and Normalization
 */
export async function getDerivativesData(symbol = 'BTCUSDT') {
  try {
    // Tenta buscar dados de derivativos normalizados através da rede de resiliência
    const data = await exchangeManager.smartFetch('fetchDerivativesNormalized', symbol);
    
    return {
      fundingRate: data.fundingRate,
      openInterest: data.openInterest,
      openInterestUsd: data.openInterestUsd,
      oiIncreasing: null, // Pode ser implementado com histórico no adaptador se necessário
      longShortRatio: null, // Binance específica, Bybit tem formatos diferentes
      source: data.source,
      fallbackActive: data.fallbackActive,
      isFallback: data.fallbackActive
    };
  } catch (error) {
    console.error(`[Derivatives] Erro crítico ao buscar dados de ${symbol}:`, error.message);
    return {
      fundingRate: null,
      openInterest: null,
      openInterestUsd: null,
      oiIncreasing: null,
      longShortRatio: null,
      isFallback: true,
      error: error.message
    };
  }
}

// Mantendo exportações para compatibilidade, mas redirecionando para a nova lógica
export async function fetchFundingRate(symbol) {
  const data = await getDerivativesData(symbol);
  return data.fundingRate;
}

export async function fetchOpenInterest(symbol) {
  const data = await getDerivativesData(symbol);
  return { value: data.openInterest, usd: data.openInterestUsd, increasing: null };
}

export async function fetchLongShortRatio() {
  return null; // Bybit/Binance ratio normalization complexo, desativado temporariamente
}
