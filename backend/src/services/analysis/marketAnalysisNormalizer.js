/**
 * Market Analysis Normalizer
 * Adapter for validateAndFormatAnalysis to standardized service scope
 */

import { validateAndFormatAnalysis } from './marketIntelligenceEngine.js';

/**
 * Normalizes a raw analysis response into the standardized multi-market contract.
 * 
 * @param {Object} rawData - The raw input analysis data.
 * @returns {Object} The cleansed, formatted analysis.
 */
export function normalizeAnalysis(rawData) {
  return validateAndFormatAnalysis(rawData);
}
