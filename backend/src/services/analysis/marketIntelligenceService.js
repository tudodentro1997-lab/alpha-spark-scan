/**
 * Market Intelligence Service
 * Orchestrator facade for multi-market asset analysis
 */

import { analyzeStock } from './stockIntelligenceService.js';
import { analyzeForex } from './forexIntelligenceService.js';
import { analyzeCommodity } from './commodityIntelligenceService.js';
import { analyzeCrypto } from './cryptoIntelligenceService.js';
import { normalizeAnalysis } from './marketAnalysisNormalizer.js';

/**
 * Main function of the Market Intelligence Engine.
 * Orchestrates multi-market asset analysis, weights calculation, bias, confidence and formatting.
 * 
 * @param {string} symbol - Asset symbol.
 * @param {string} marketType - Market type ('crypto', 'stock', 'forex', 'commodity').
 * @param {Object} options - Analysis options.
 * @returns {Object} The standardized, validated analysis response.
 */
export async function analyzeMarketAsset(symbol, marketType, options = {}) {
  if (!symbol || typeof symbol !== 'string') {
    throw new Error('Símbolo do ativo inválido ou ausentes');
  }
  if (!marketType || typeof marketType !== 'string') {
    throw new Error('Tipo de mercado inválido ou ausente');
  }

  let rawAnalysis;

  // 1. Identify the market type and call the correct service
  switch (marketType.toLowerCase()) {
    case 'stock':
      rawAnalysis = await analyzeStock(symbol, options);
      break;
    case 'forex':
      rawAnalysis = await analyzeForex(symbol, options);
      break;
    case 'commodity':
      rawAnalysis = await analyzeCommodity(symbol, options);
      break;
    case 'crypto':
      rawAnalysis = await analyzeCrypto(symbol, options);
      break;
    default:
      throw new Error(`Mercado não suportado: ${marketType}`);
  }

  // 2. Normalize response, calculate scores, finalBias and confidence level using the normalizer adapter
  const finalAnalysis = normalizeAnalysis(rawAnalysis);

  return finalAnalysis;
}
