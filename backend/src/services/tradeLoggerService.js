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
            // Verificar se o trade reduziu ou fechou posição.
            // Para futuros, a Binance não retorna o booleano 'reduceOnly' no endpoint userTrades,
            // mas qualquer transação de fechamento de posição ou redução (mesmo com PnL = 0 para breakevens)
            // é capturada permitindo que trades com matching botTrade sejam processados.
            const realizedPnl = parseFloat(trade.info?.realizedPnl || trade.info?.realised_pnl || trade.realizedPnl || 0);
            const isClosingTrade = true;

            if (isClosingTrade) {
              const tradeId = trade.id;
              logger.debug(`[TRADE LOGGER] Processando trade de fechamento: ${tradeId} (${symbol}) | PnL: ${realizedPnl}`);
              
              const side = trade.side === 'buy' ? 'SHORT' : 'LONG'; // Se comprou para fechar, a posição era SHORT.
              const exitPrice = trade.price;
              const quantity = trade.amount;
              const exitTime = new Date(trade.timestamp);
              
              const closeWindowStart = new Date(exitTime.getTime() - 10 * 60 * 1000);
              const closeWindowEnd = new Date(exitTime.getTime() + 10 * 60 * 1000);

              // Primeiro tenta vincular a uma ordem real do Nexus. Trade ja fechado so conta
              // se o fechamento do banco aconteceu perto do fechamento visto na exchange.
              let botTrade = await Trade.findOne({
                symbol,
                type: side,
                isManual: { $ne: true },
                timestamp: { $lte: exitTime },
                $or: [
                  { status: { $in: ['OPEN', 'PENDING'] } },
                  { status: 'CLOSED', closedAt: { $gte: closeWindowStart, $lte: closeWindowEnd } }
                ]
              }).sort({ timestamp: -1 });

              // Se nao foi aberto pelo Nexus, vincula como manual apenas para historico separado.
              if (!botTrade) {
                botTrade = await Trade.findOne({
                  symbol,
                  type: side,
                  isManual: true,
                  timestamp: { $lte: exitTime }
                }).sort({ timestamp: -1 });
              }

              if (!botTrade) {
                logger.debug(`[TRADE LOGGER] Fechamento externo/manual sem trade registrado: ${symbol}. Ignorado nas metricas do Nexus.`);
                continue;
              }

              // Prevenir que um botTrade muito antigo seja vinculado (ex: trade de 10 dias atrás)
              const hoursSinceEntry = (exitTime - new Date(botTrade.timestamp)) / (1000 * 60 * 60);
              if (hoursSinceEntry > 72) {
                 logger.debug(`[TRADE LOGGER] Fechamento ignorado para ${symbol}: trade vinculado muito antigo.`);
                 continue;
              }

              const pnl = parseFloat(trade.info?.realizedPnl || trade.info?.realised_pnl || trade.realizedPnl || 0);
              // Permite PnL igual a 0 para registrar breakevens no histórico operacional

              const historySource = botTrade.isManual === true ? 'manual' : 'Nexus';
              const strategy = botTrade.reason || (botTrade.isManual === true ? 'Manual/Exchange' : 'Bot Elite');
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
                logger.info(`[TRADE LOGGER] Historico ${historySource} criado para ${symbol} (Trade: ${botTrade._id}) | PnL: $${pnl.toFixed(4)} | Tipo: ${exitType}`);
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
                logger.info(`[TRADE LOGGER] Agregacao de parcial ${historySource} para ${symbol} | PnL Acumulado: $${newPnl.toFixed(4)} | Qtd Total: ${newQuantity}`);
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
