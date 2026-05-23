import { exchangeRegistry } from './ExchangeRegistry.js';
import { Trade } from '../../models/Trade.js';
import logger from '../../utils/logger.js';

/**
 * ═══════════════════════════════════════════════════════
 *   ORDER RECONCILIATION SERVICE — Alpha Spark
 *   Sincronização de preenchimentos, parciais e taxas
 * ═══════════════════════════════════════════════════════
 */
class OrderReconciliationService {
  /**
   * Reconcilia preenchimentos parciais físicos de forma síncrona
   */
  async reconcilePartialFills(trade, exchangeName) {
    if (trade.mode !== 'REAL') return;

    try {
      const adapter = exchangeRegistry.getAdapter(exchangeName);
      const symbol = trade.symbol;
      
      const position = await adapter.fetchPosition(symbol);
      const physicalContracts = position.contracts;
      const initialAmount = Math.abs(parseFloat(trade.actualEntryAmount || trade.requestedAmount || trade.amount || 0));

      if (physicalContracts > 0 && physicalContracts < initialAmount * 0.98 && !trade.partialApplied) {
        const diffAmount = initialAmount - physicalContracts;
        
        trade.partialApplied = true;
        trade.amount = physicalContracts;
        trade.remainingAmount = physicalContracts;
        trade.executionEvents = [
          ...(trade.executionEvents || []),
          {
            type: 'RECONCILIATION_PARTIAL_FILL_DETECTED',
            at: new Date(),
            remainingAmount: physicalContracts,
            initialAmount,
            diffAmount
          }
        ].slice(-20);

        await trade.save();
        logger.info(`[RECONCILIATION] 💰 Parcial físico detectado via sincronizador na exchange ${exchangeName} para ${symbol}. Restante: ${physicalContracts} contratos.`);
      }
    } catch (err) {
      logger.error(`[RECONCILIATION] Falha ao reconciliar preenchimentos parciais de ${trade.symbol} em ${exchangeName}: ${err.message}`);
    }
  }

  /**
   * Captura exata e dedução de taxas de corretagem reais pós-trade
   */
  async auditTradeFees(trade, exchangeName) {
    if (trade.mode !== 'REAL') return 0;

    try {
      const adapter = exchangeRegistry.getAdapter(exchangeName);
      const since = Math.max(0, new Date(trade.timestamp || Date.now()).getTime() - 5 * 60 * 1000);
      const fills = await adapter.fetchMyTradesNormalized(trade.symbol, since);
      
      let totalFees = 0;
      for (const fill of fills) {
        totalFees += Math.abs(fill.fee || 0);
      }

      if (totalFees > 0) {
        trade.feesPaid = totalFees;
        await trade.save();
        logger.info(`[RECONCILIATION] 🧾 Auditoria de taxas para ${trade.symbol}: $${totalFees.toFixed(4)} debitados.`);
      }

      return totalFees;
    } catch (err) {
      logger.warn(`[RECONCILIATION] Falha na auditoria de taxas para ${trade.symbol}: ${err.message}`);
      return 0;
    }
  }

  /**
   * Resolução unificada de P&L de fechamento real via Adaptador
   */
  async resolveClosedTradePnl(trade, exchangeName, fallbackPrice) {
    try {
      const adapter = exchangeRegistry.getAdapter(exchangeName);
      const since = Math.max(0, new Date(trade.timestamp || Date.now()).getTime() - 5 * 60 * 1000);
      
      const pnlResult = await adapter.fetchClosedTradePnl(trade.symbol, trade, since, fallbackPrice);
      
      logger.info(`[RECONCILIATION] P&L resolvido para ${trade.symbol} em ${exchangeName}: $${pnlResult.pnl.toFixed(4)} | Fonte: ${pnlResult.source}`);
      return pnlResult;
    } catch (err) {
      logger.error(`[RECONCILIATION] Falha ao resolver PnL final de ${trade.symbol}: ${err.message}`);
      return { pnl: 0, fees: 0, source: 'ERROR_FALLBACK', reliable: false };
    }
  }
}

export const orderReconciliationService = new OrderReconciliationService();
export default orderReconciliationService;
