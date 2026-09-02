import { Worker } from 'bullmq';
import { redisConnection } from './tradeQueue.js';
import { Trade } from '../../models/Trade.js';
import logger from '../../utils/logger.js';
import { nexusTradeQueue } from './tradeQueue.js';

// Usaremos dynamic import no worker para não causar circular dependency na carga
let tradeMonitorEngineInstance = null;

export const nexusWorker = new Worker('NexusTradeMonitor', async job => {
  try {
    if (!tradeMonitorEngineInstance) {
      const { tradeMonitorEngine } = await import('../TradeMonitorEngine.js');
      tradeMonitorEngineInstance = tradeMonitorEngine;
    }

    if (job.name === 'fanOutTrades') {
      // 1. O Scheduler pediu para varrer a base. Vamos pegar os Trades OPEN e criar sub-jobs.
      const openTrades = await Trade.find({ status: 'OPEN' }).select('_id');
      
      if (openTrades.length === 0) {
        return { action: 'skip', reason: 'No open trades' };
      }

      // Adiciona um job específico para CADA trade, pulverizando a carga
      const jobs = openTrades.map(t => ({
        name: 'processSingleTrade',
        data: { tradeId: t._id.toString() },
        opts: { removeOnComplete: true }
      }));

      await nexusTradeQueue.addBulk(jobs);
      logger.info(`[BULLMQ] FanOut gerou ${jobs.length} jobs para trades individuais.`);
      return { action: 'fanned_out', count: jobs.length };

    } else if (job.name === 'processSingleTrade') {
      // 2. Processar apenas UM trade específico
      const { tradeId } = job.data;
      if (!tradeId) throw new Error('tradeId is missing in processSingleTrade job');

      const trade = await Trade.findById(tradeId);
      if (!trade || trade.status !== 'OPEN') {
        return { action: 'skip', reason: 'Trade not found or already closed' };
      }

      // O TradeMonitorEngine agora precisará ter essa função processSingleTrade!
      await tradeMonitorEngineInstance.processSingleTrade(trade);
      return { action: 'processed', tradeId: trade._id.toString() };
    }

  } catch (error) {
    logger.error(`[BULLMQ] Erro ao processar job ${job.id} (${job.name}): ${error.message}`);
    throw error;
  }
}, {
  connection: redisConnection,
  concurrency: 5, // Processa até 5 trades em paralelo. Ajuste para não estourar rate limit.
  limiter: {
    max: 10, // Máximo de 10 jobs por...
    duration: 1000 // ...segundo. Previne Weight Limit agressivo da Binance.
  }
});

nexusWorker.on('completed', job => {
  if (job.name !== 'processSingleTrade') {
     logger.debug(`[BULLMQ] Job ${job.name} concluído.`);
  }
});

nexusWorker.on('failed', (job, err) => {
  logger.error(`[BULLMQ] Job ${job?.name || 'unknown'} falhou. Erro: ${err.message}`);
});
