/**
 * Market Intelligence Controller
 * Express controller for Market Intelligence REST operations
 */

import { analyzeMarketAsset } from '../services/analysis/marketIntelligenceService.js';

const VALID_MARKET_TYPES = ['crypto', 'stock', 'forex', 'commodity'];

/**
 * Handles GET /api/market-intelligence/analyze
 * 
 * Query Parameters:
 * - symbol (required)
 * - marketType (required)
 * - timeframe (optional)
 * - exchange (optional)
 * - region (optional)
 */
export async function getAnalyze(req, res, next) {
  try {
    const { symbol, marketType, timeframe, exchange, region } = req.query;

    // 1. Basic Parameter Validations
    if (!symbol || typeof symbol !== 'string' || !symbol.trim()) {
      return res.status(400).json({
        success: false,
        error: 'O parâmetro "symbol" é obrigatório e deve ser uma string válida.'
      });
    }

    if (!marketType || typeof marketType !== 'string' || !marketType.trim()) {
      return res.status(400).json({
        success: false,
        error: 'O parâmetro "marketType" é obrigatório.'
      });
    }

    const normalizedMarketType = marketType.toLowerCase().trim();

    if (!VALID_MARKET_TYPES.includes(normalizedMarketType)) {
      return res.status(400).json({
        success: false,
        error: `O tipo de mercado "${marketType}" não é suportado. Deve ser um de: ${VALID_MARKET_TYPES.join(', ')}`
      });
    }

    // 2. Execute Asset Analysis (Protected internally to avoid crashes)
    const options = {
      timeframe: timeframe ? String(timeframe).trim() : undefined,
      exchange: exchange ? String(exchange).trim() : undefined,
      region: region ? String(region).trim() : undefined
    };

    const result = await analyzeMarketAsset(symbol.trim(), normalizedMarketType, options);

    return res.status(200).json({
      success: true,
      data: result
    });

  } catch (error) {
    // 3. Log and respond to unexpected internal failures without crashing the Express server
    console.error('Erro inesperado no Market Intelligence Controller:', error);
    
    const payload = {
      success: false,
      error: 'Ocorreu um erro interno ao processar a análise do ativo.'
    };

    if (process.env.NODE_ENV !== 'production') {
      payload.details = error.message;
    }

    return res.status(500).json(payload);
  }
}
