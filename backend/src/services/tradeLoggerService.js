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
              
              const side = trade.side === 'buy' ? 'SHORT' : 'LONG'; // Se comprou para fechar, a posição era SHORT.
              const exitPrice = trade.price;
              const quantity = trade.amount;
              const exitTime = new Date(trade.timestamp);
              
              // Tentar vincular com a última ordem do Bot (independente de estar OPEN ou CLOSED)
              // Devemos garantir que o trade não seja obsoleto (ex: muito antigo em relação ao exitTime)
              const botTrade = await Trade.findOne({
                symbol: symbol,
                type: side,
                timestamp: { $lte: exitTime }
              }).sort({ timestamp: -1 });

              // Se não encontrou o trade correspondente do bot, é um trade manual. Ignorar!
              if (!botTrade) {
                logger.debug(`[TRADE LOGGER] Trade manual detectado e ignorado: ${symbol}`);
                continue;
              }

              // Prevenir que um botTrade muito antigo seja vinculado (ex: trade de 10 dias atrás)
              const hoursSinceEntry = (exitTime - new Date(botTrade.timestamp)) / (1000 * 60 * 60);
              if (hoursSinceEntry > 72) {
                 logger.debug(`[TRADE LOGGER] Trade manual ignorado (botTrade muito antigo): ${symbol}`);
                 continue;
              }

              const pnl = parseFloat(trade.info?.realizedPnl || trade.info?.realised_pnl || 0);
              if (pnl === 0 && !trade.info?.reduceOnly) continue;

              const strategy = botTrade.reason || 'Bot Elite';
              const entryPrice = botTrade.entryPrice;
              const entryTime = botTrade.timestamp;

              // Determinar o tipo de saída
              let exitType = 'TP'; // Padrão
              if (botTrade.stopLoss && (side === 'LONG' ? exitPrice <= botTrade.stopLoss * 1.01 : exitPrice >= botTrade.stopLoss * 0.99)) {
                exitType = 'SL';
              }

              // Buscar ou criar o histórico consolidado
              let history = await TradeHistory.findOne({ botTradeId: botTrade._id.toString() });

              if (!history) {
                // Criar novo registro
                let pnlPercentage = 0;
                if (entryPrice > 0) {
                  pnlPercentage = side === 'LONG' ? ((exitPrice - entryPrice) / entryPrice) * 100 : ((entryPrice - exitPrice) / entryPrice) * 100;
                  const positionValue = quantity * entryPrice;
                  if (positionValue > 0) pnlPercentage = (pnl / positionValue) * 100;
                }

                history = new TradeHistory({
                  botTradeId: botTrade._id.toString(),
                  binanceTradeIds: [trade.id],
                  tradeId: trade.id,
                  symbol,
                  side,
                  entryPrice,
                  exitPrice: exitPrice, 
                  quantity,
                  status: botTrade.status,
                  result: pnl > 0 ? 'WIN' : pnl < 0 ? 'LOSS' : 'BREAKEVEN',
                  pnl,
                  pnlPercentage,
                  entryTime,
                  exitTime,
                  exitType,
                  strategy,
                  isManualTrade: botTrade.isManual === true
                });
                await history.save();
                logger.info(`[TRADE LOGGER] Histórico base criado para ${symbol} (BotTrade: ${botTrade._id}) | PnL: $${pnl.toFixed(4)} | Tipo: ${exitType}`);
              } else {
                // Atualizar o registro existente (Agregação de Parciais)
                if (history.binanceTradeIds.includes(trade.id)) {
                   continue; // Prevenir duplicidade do mesmo evento de execução
                }

                const prevQuantity = history.quantity;
                const newQuantity = prevQuantity + quantity;
                
                // Média ponderada do preço de saída: (P1*Q1 + P2*Q2) / (Q1+Q2)
                const newExitPrice = ((history.exitPrice * prevQuantity) + (exitPrice * quantity)) / newQuantity;
                const newPnl = history.pnl + pnl;

                let pnlPercentage = 0;
                if (entryPrice > 0) {
                  const positionValue = newQuantity * entryPrice;
                  if (positionValue > 0) pnlPercentage = (newPnl / positionValue) * 100;
                }

                history.binanceTradeIds.push(trade.id);
                history.exitPrice = newExitPrice;
                history.quantity = newQuantity;
                history.pnl = newPnl;
                history.pnlPercentage = pnlPercentage;
                history.result = newPnl > 0 ? 'WIN' : newPnl < 0 ? 'LOSS' : 'BREAKEVEN';
                history.exitTime = exitTime; 
                history.exitType = exitType;
                history.status = botTrade.status;
                history.isManualTrade = botTrade.isManual === true;

                await history.save();
                logger.info(`[TRADE LOGGER] Agregação de parcial para ${symbol} | PnL Acumulado: $${newPnl.toFixed(4)} | Qtd Total: ${newQuantity}`);
              }

              // Sincronização de fechamento forçado
              // Se o botTrade foi marcado como fechado pelo Executor, o history acompanha
              if (botTrade.status === 'CLOSED' && history.status === 'OPEN') {
                 history.status = 'CLOSED';
                 await history.save();
              }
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
