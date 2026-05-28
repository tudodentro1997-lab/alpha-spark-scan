import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import logger from '../../utils/logger.js';
import dotenv from 'dotenv';
dotenv.config({ path: '../../../../.env' }); // Adjust if needed

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

// Conexão unificada do Redis para reutilização
export const redisConnection = new IORedis(redisUrl, {
  maxRetriesPerRequest: null,
  retryStrategy(times) {
    logger.warn(`[REDIS] Tentativa de reconexão: ${times}`);
    return Math.min(times * 50, 2000);
  }
});

redisConnection.on('error', (err) => {
  logger.error(`[REDIS] Erro de conexão: ${err.message}`);
});

redisConnection.on('connect', () => {
  logger.info(`[REDIS] Conectado ao servidor BullMQ.`);
});

// Inicializando a Fila principal da Nexus
export const nexusTradeQueue = new Queue('NexusTradeMonitor', {
  connection: redisConnection,
  defaultJobOptions: {
    removeOnComplete: true,
    removeOnFail: 1000,
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 2000
    }
  }
});
