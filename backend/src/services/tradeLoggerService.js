import { exchange } from './exchange.js';
import { TradeHistory } from '../models/TradeHistory.js';
import { Trade } from '../models/Trade.js';
import logger from '../utils/logger.js';

class TradeLoggerService {
  constructor() {
    this.isRunning = false;
  }

  async syncClosedTrades() {
    if (this.isRunning) return;
    this.isRunning = true;

    try {
      const client = exchange.binanceFutures;
      if (!client || !client.apiKey) {
        this.isRunning = false;
        return;
      }

      // We will look for closed trades using the Income endpoint to find all recent REALIZED_PNL events.
      // This allows us to detect manual trades on symbols the bot didn't even know about.
      let incomeEvents = [];
      try {
        if (client.has['fetchIncome']) {
          incomeEvents = await client.fetchIncome(undefined, undefined, 100, { incomeType: 'REALIZED_PNL' });
        } else if (client.fapiPrivateGetIncome) {
          const res = await client.fapiPrivateGetIncome({ incomeType: 'REALIZED_PNL', limit: 100 });
          incomeEvents = res.map(i => ({
            info: i,
            symbol: client.safeSymbol(i.symbol, undefined, undefined, 'swap'),
            amount: parseFloat(i.income),
            timestamp: parseInt(i.time),
            id: i.tranId,
            tradeId: i.tradeId
          }));
        }
      } catch (e) {
        logger.warn(`[TRADE LOGGER] Falha ao buscar income events: ${e.message}`);
      }

      if (!incomeEvents || incomeEvents.length === 0) {
        logger.debug(`[TRADE LOGGER] Nenhum evento de PnL recente encontrado.`);
        this.isRunning = false;
        return;
      }

      logger.info(`[TRADE LOGGER] Analisando ${incomeEvents.length} eventos de PnL recentes...`);

      // Obter os símbolos únicos que tiveram PnL realizado recentemente
      const symbolsWithPnl = [...new Set(incomeEvents.map(e => e.symbol || e.info?.symbol).filter(Boolean))];

      for (const rawSymbol of symbolsWithPnl) {
        const symbol = exchange.normalizeSymbol(rawSymbol, 'futures');
        if (!symbol) continue;

        try {
          // Busca os trades recentes para esse símbolo
          const trades = await client.fetchMyTrades(symbol, undefined, 50);
          
          for (const trade of trades) {
            // Verificar se o trade reduziu ou fechou posição
            const realizedPnl = parseFloat(trade.info?.realizedPnl || trade.info?.realised_pnl || 0);
            const isClosingTrade = trade.info?.reduceOnly === true || trade.info?.reduce_only === true || realizedPnl !== 0;

            if (isClosingTrade) {
              const tradeId = trade.id;
              logger.debug(`[TRADE LOGGER] Processando trade de fechamento: ${tradeId} (${symbol}) | PnL: ${realizedPnl}`);
              
              // Verificar se já registramos esse trade no TradeHistory
              const exists = await TradeHistory.findOne({ tradeId });
              if (exists) continue;

              const pnl = parseFloat(trade.info?.realizedPnl || trade.info?.realised_pnl || 0);
              
              // Evitar registrar eventos vazios se não for realmente um fechamento
              if (pnl === 0 && !trade.info?.reduceOnly) continue;

              const side = trade.side === 'buy' ? 'SHORT' : 'LONG'; // Se comprou para fechar, a posição era SHORT.
              const exitPrice = trade.price;
              const quantity = trade.amount;
              const exitTime = new Date(trade.timestamp);
              
              // Tentar vincular com uma ordem do Bot (Trade collection)
              const botTrade = await Trade.findOne({
                symbol: symbol,
                type: side,
                status: 'CLOSED', // O binanceExecutor já deve ter fechado, ou pode estar OPEN
              }).sort({ timestamp: -1 });

              let isManualTrade = true;
              let strategy = 'Manual';
              let entryPrice = exitPrice; // Fallback
              let entryTime = exitTime; // Fallback
              let exitType = 'MANUAL';

              if (botTrade) {
                isManualTrade = false;
                strategy = botTrade.reason || 'Bot Elite';
                entryPrice = botTrade.entryPrice;
                entryTime = botTrade.timestamp;

                // Determinar o tipo de saída baseado na ordem e no preço
                if (botTrade.takeProfit && (side === 'LONG' ? exitPrice >= botTrade.takeProfit * 0.99 : exitPrice <= botTrade.takeProfit * 1.01)) {
                  exitType = 'TP';
                } else if (botTrade.stopLoss && (side === 'LONG' ? exitPrice <= botTrade.stopLoss * 1.01 : exitPrice >= botTrade.stopLoss * 0.99)) {
                  exitType = 'SL';
                }
              }

              // Calcular a porcentagem do PnL
              let pnlPercentage = 0;
              if (entryPrice > 0) {
                if (side === 'LONG') {
                  pnlPercentage = ((exitPrice - entryPrice) / entryPrice) * 100;
                } else {
                  pnlPercentage = ((entryPrice - exitPrice) / entryPrice) * 100;
                }
              }

              // Levantar a alavancagem se possível (não é fácil obter por trade isolado, assumimos PnL % sem alavancagem ou usamos o PnL real vs tamanho da posição)
              // PnL real vs Valor total da posição
              const positionValue = quantity * entryPrice;
              if (positionValue > 0) {
                pnlPercentage = (pnl / positionValue) * 100;
              }

              let result = 'BREAKEVEN';
              if (pnl > 0) result = 'WIN';
              else if (pnl < 0) result = 'LOSS';

              const newHistoryRecord = new TradeHistory({
                tradeId: trade.id,
                orderId: trade.order,
                symbol,
                side,
                entryPrice,
                exitPrice,
                quantity,
                status: 'CLOSED',
                result,
                pnl,
                pnlPercentage,
                entryTime,
                exitTime,
                exitType,
                strategy,
                isManualTrade
              });

              await newHistoryRecord.save();
              logger.info(`[TRADE LOGGER] Novo histórico registrado: ${symbol} | PnL: $${pnl.toFixed(4)} | Tipo: ${exitType}`);
            }
          }

        } catch (symErr) {
          logger.error(`[TRADE LOGGER] Erro ao sincronizar trades para ${symbol}: ${symErr.message}`);
        }
      }

    } catch (err) {
      logger.error(`[TRADE LOGGER] Erro no syncClosedTrades: ${err.message}`);
    } finally {
      this.isRunning = false;
    }
  }
}

export const tradeLoggerService = new TradeLoggerService();
