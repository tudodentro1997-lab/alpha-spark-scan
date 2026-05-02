import { exchange } from '../exchange.js';
import logger from '../../utils/logger.js';

const FETCH_TIMEOUT_MS = 12000; // 12s por ativo — evita que um lento trave o chunk

/**
 * Busca de dados em paralelo controlado com timeout individual.
 * Evita sobrecarga de CPU e estouro de Rate Limit.
 */
export async function batchFetchOHLCV(assets, timeframe, limit, marketType) {
  const results = [];
  const CONCURRENCY = 5;

  for (let i = 0; i < assets.length; i += CONCURRENCY) {
    const chunk = assets.slice(i, i + CONCURRENCY);

    const chunkResults = await Promise.all(chunk.map(async (asset) => {
      try {
        const symbolFormatted = exchange.normalizeSymbol(asset.base, marketType);

        // ✅ FIX: timeout individual para não travar o chunk inteiro
        const fetchPromise = exchange.fetchOHLCV(symbolFormatted, timeframe, limit, asset.source, marketType);
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error(`Timeout (${FETCH_TIMEOUT_MS}ms)`)), FETCH_TIMEOUT_MS)
        );

        const klines = await Promise.race([fetchPromise, timeoutPromise]);
        return { asset, klines, success: true };
      } catch (err) {
        if (err.message.includes('Timeout')) {
          logger.warn(`[BATCH] ⏱️ Timeout em ${asset.base} — ignorando.`);
        }
        return { asset, success: false, error: err.message };
      }
    }));

    results.push(...chunkResults);
    if (i + CONCURRENCY < assets.length) {
      await new Promise(r => setTimeout(r, 100));
    }
  }

  return results;
}
