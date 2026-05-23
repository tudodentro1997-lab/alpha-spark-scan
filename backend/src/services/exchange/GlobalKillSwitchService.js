import { exchangeRegistry } from './ExchangeRegistry.js';
import { exchangeHealthService } from './ExchangeHealthService.js';
import { Trade } from '../../models/Trade.js';
import { Settings } from '../../models/Settings.js';
import { telegramService } from '../telegramService.js';
import logger from '../../utils/logger.js';

/**
 * ═══════════════════════════════════════════════════════
 *   GLOBAL KILL SWITCH SERVICE — Alpha Spark NEXUS
 *   Fechamento Atômico em Paralelo de Posições
 * ═══════════════════════════════════════════════════════
 */
class GlobalKillSwitchService {
  /**
   * Executa o encerramento emergencial em todas as exchanges ativas nas configurações
   */
  async executeAll() {
    logger.error('[KILL-SWITCH] 🚨 DISPARO GLOBAL DE FECHAMENTO DE EMERGÊNCIA ACIONADO!');
    
    const results = {
      exchangesProcessed: [],
      positionsClosed: 0,
      ordersCancelled: 0,
      tradesMarked: 0,
      errors: []
    };

    try {
      // 1. Carregar as exchanges ativas de Settings
      let activeExchanges = ['binance', 'bybit', 'okx'];
      try {
        const setting = await Settings.findOne({ key: 'active_exchanges' });
        const val = setting?.value || 'all';
        if (val !== 'all' && val !== 'todas' && val !== 'todos') {
          if (Array.isArray(val)) {
            activeExchanges = val.map(v => String(v).toLowerCase().trim());
          } else if (typeof val === 'string') {
            activeExchanges = val.split(',').map(v => v.toLowerCase().trim()).filter(Boolean);
          }
        }
      } catch (err) {
        logger.warn(`[KILL-SWITCH] Erro ao carregar active_exchanges de Settings, assumindo defaults: ${err.message}`);
      }

      // 2. Desligar o bot de automação imediatamente para parar novos scans
      await Settings.findOneAndUpdate(
        { key: 'bot_active' },
        { value: false, updatedAt: new Date() },
        { upsert: true }
      );
      logger.warn('[KILL-SWITCH] ⛔ Automação do Bot desligada de forma atômica no MongoDB.');

      // 3. Loop em paralelo assíncrono para varrer e liquidar cada exchange
      const promises = activeExchanges.map(async (exId) => {
        try {
          const adapter = exchangeRegistry.getAdapter(exId);
          if (!adapter || !adapter.apiKey) return;

          results.exchangesProcessed.push(exId.toUpperCase());
          
          // A. Buscar posições reais abertas nesta exchange
          const client = adapter.ccxt;
          const positions = await client.fetchPositions().catch(() => []);
          const openPositions = (positions || []).filter(p => {
            const amount = Math.abs(parseFloat(p?.contracts ?? p?.size ?? p?.info?.positionAmt ?? p?.info?.size ?? 0));
            return amount > 0;
          });

          // B. Fechar cada posição com market order reversa unificada
          for (const pos of openPositions) {
            try {
              const symbol = pos.symbol;
              const amount = Math.abs(parseFloat(pos.contracts ?? pos.size ?? pos.info?.positionAmt ?? pos.info?.size ?? 0));
              const contractsSide = parseFloat(pos.contracts ?? pos.info?.positionAmt ?? 0) > 0 ? 'LONG' : 'SHORT';
              const closingSide = contractsSide === 'LONG' ? 'sell' : 'buy';
              
              const precisionAmount = parseFloat(client.amountToPrecision(symbol, amount));
              
              if (precisionAmount > 0) {
                // Bybit e OKX requerem reduceOnly para fechar posições
                const params = { reduceOnly: true };
                await client.createOrder(symbol, 'market', closingSide, precisionAmount, null, params);
                results.positionsClosed++;
                logger.warn(`[KILL-SWITCH] 🚨 Posição liquidada na exchange ${exId.toUpperCase()}: ${symbol} | ${closingSide.toUpperCase()} ${precisionAmount}`);
              }
            } catch (e) {
              results.errors.push(`Exchange ${exId.toUpperCase()} Fechar ${pos.symbol}: ${e.message}`);
              logger.error(`[KILL-SWITCH] Erro ao liquidar ${pos.symbol} em ${exId.toUpperCase()}: ${e.message}`);
            }
          }

          // C. Cancelar TODAS as ordens abertas em todos os símbolos ativos
          const openDbTrades = await Trade.find({
            status: { $in: ['PENDING', 'OPEN'] },
            exchange: exId
          });
          const symbolsToClean = new Set([
            ...openPositions.map(p => p.symbol),
            ...openDbTrades.map(t => t.symbol)
          ]);

          for (const symbol of symbolsToClean) {
            try {
              if (client.has['cancelAllOrders']) {
                await client.cancelAllOrders(symbol).catch(() => null);
              } else {
                const orders = await client.fetchOpenOrders(symbol).catch(() => []);
                for (const order of orders) {
                  await client.cancelOrder(order.id, symbol).catch(() => null);
                }
              }
              results.ordersCancelled++;
            } catch (e) {
              if (!e.message?.includes('Unknown order') && !e.message?.includes('not found')) {
                results.errors.push(`Exchange ${exId.toUpperCase()} Cancelar Ordens ${symbol}: ${e.message}`);
              }
            }
          }

          // D. Marcar trades desta exchange como CLOSED no MongoDB
          for (const trade of openDbTrades) {
            try {
              trade.status = 'CLOSED';
              trade.orderState = 'CLOSED_BY_KILL_SWITCH';
              trade.closeReason = 'EMERGENCY_CLOSE_ALL (Kill Switch Global)';
              trade.closedAt = new Date();
              trade.lastSyncAt = new Date();
              trade.remainingAmount = 0;
              await trade.save();
              results.tradesMarked++;
            } catch (e) {
              results.errors.push(`Mongo Trade ${trade.symbol}: ${e.message}`);
            }
          }

        } catch (exErr) {
          results.errors.push(`Erro geral na exchange ${exId.toUpperCase()}: ${exErr.message}`);
          logger.error(`[KILL-SWITCH] Falha operacional na exchange ${exId.toUpperCase()}: ${exErr.message}`);
        }
      });

      // Aguarda o término da liquidação paralela de todas as exchanges com timeout de 8 segundos
      await Promise.race([
        Promise.allSettled(promises),
        new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT_KILL_SWITCH')), 8000))
      ]);

      // 4. Notificar Telegram consolidado
      const emojis = results.errors.length === 0 ? '✅' : '⚠️';
      await telegramService.sendMessage(
        `🚨 <b>KILL SWITCH GLOBAL ATIVADO — NEXUS</b>\n\n` +
        `📥 Exchanges Varridas: <code>${results.exchangesProcessed.join(', ') || 'NENHUMA'}</code>\n` +
        `🔴 Posições Liquidadas: <b>${results.positionsClosed}</b>\n` +
        `🧹 Símbolos com Ordens Canceladas: <b>${results.ordersCancelled}</b>\n` +
        `📊 Trades MongoDB atualizados: <b>${results.tradesMarked}</b>\n` +
        `⛔ Automação do Bot: <b>DESLIGADA</b>\n` +
        (results.errors.length > 0 ? `\n${emojis} <b>Inconsistências detectadas (${results.errors.length}):</b>\n<code>${results.errors[0].substring(0, 100)}</code>` : '\n✅ Encerramento executado com 100% de sucesso.')
      ).catch(() => {});

      logger.error(`[KILL-SWITCH] Fechamento emergencial completo. Liquidados: ${results.positionsClosed} posições, canceladas ordens em ${results.ordersCancelled} símbolos.`);
      return { success: true, ...results };
    } catch (err) {
      const isTimeout = err.message === 'TIMEOUT_KILL_SWITCH';
      logger.error(`[KILL-SWITCH] FALHA CRÍTICA NO KILL SWITCH: ${err.message}`);
      await telegramService.sendMessage(
        `🚨 <b>FALHA CRÍTICA — KILL SWITCH</b>\n\n` +
        `O encerramento emergencial encontrou um erro grave:\n` +
        `❌ Erro: <code>${isTimeout ? 'Tempo limite de 8s esgotado' : err.message}</code>\n` +
        `⚠️ Verifique manualmente os books de ordens na exchange!`
      ).catch(() => {});
      return { success: false, error: err.message };
    }
  }
}

export const globalKillSwitchService = new GlobalKillSwitchService();
export default globalKillSwitchService;
