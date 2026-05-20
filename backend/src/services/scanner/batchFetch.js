import { exchange } from '../exchange.js';
import logger from '../../utils/logger.js';
import { webSocketService } from '../websocket/index.js';

const FETCH_TIMEOUT_MS = 20000; // 20s por ativo — permite o enfileiramento seguro no CCXT rate limiter

/**
 * Busca de dados em paralelo controlado com timeout individual.
 * Evita sobrecarga de CPU e estouro de Rate Limit.
 */
export async function batchFetchOHLCV(assets, timeframe, limit, marketType, options = {}) {
  const results = [];
  const CONCURRENCY = 10; // Aumentado para 10 para acelerar a leitura dos 268 ativos sem travar
  const label = options.label || timeframe.toUpperCase();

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

    // 📢 Transmitir progresso via WebSocket para atualizar a UI em tempo real e evitar a sensação de travamento
    const processedCount = Math.min(i + CONCURRENCY, assets.length);
    const progressPercent = Math.min(34, Math.round(15 + (processedCount / assets.length) * 19));

    webSocketService.broadcast('SCAN_UPDATE', {
      status: 'PROGRESSO',
      detail: `Leitura ${label} em andamento: ${processedCount}/${assets.length} ativos processados...`,
      stats: {
        analyzed: assets.length,
        total: assets.length,
        routeSize: assets.length,
        candidates: assets.length,
        finalists: 0,
        signals: 0,
        executable: 0,
        avgQuality: 0,
        progressPercent
      }
    }, 'scans');

    if (i + CONCURRENCY < assets.length) {
      await new Promise(r => setTimeout(r, 50)); // Reduzido o intervalo entre chunks de 100ms para 50ms
    }
  }

  return results;
}
