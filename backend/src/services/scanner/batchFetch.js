import { exchange } from '../exchange.js';
import logger from '../../utils/logger.js';

/**
 * Busca de dados em paralelo controlado.
 * Evita sobrecarga de CPU e estouro de Rate Limit.
 */
export async function batchFetchOHLCV(assets, timeframe, limit, marketType) {
  const results = [];
  const CONCURRENCY = 5; // Máximo de 5 requisições simultâneas

  for (let i = 0; i < assets.length; i += CONCURRENCY) {
    const chunk = assets.slice(i, i + CONCURRENCY);
    
    const chunkResults = await Promise.all(chunk.map(async (asset) => {
      try {
        const symbolFormatted = exchange.normalizeSymbol(asset.base, marketType);
        const klines = await exchange.fetchOHLCV(symbolFormatted, timeframe, limit, asset.source, marketType);
        return { asset, klines, success: true };
      } catch (err) {
        return { asset, success: false, error: err.message };
      }
    }));

    results.push(...chunkResults);
    // Pequeno delay entre chunks para respirar a API
    if (i + CONCURRENCY < assets.length) {
      await new Promise(r => setTimeout(r, 100));
    }
  }

  return results;
}
