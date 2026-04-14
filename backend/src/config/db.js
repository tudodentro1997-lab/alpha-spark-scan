import mongoose from 'mongoose';
import logger from '../utils/logger.js';
import { config } from './env.js';

export const connectDB = async () => {
  try {
    const conn = await mongoose.connect(config.mongoUri, {
      serverSelectionTimeoutMS: 5000,
      autoIndex: true,
    });
    
    logger.info(`✅ [DATABASE] MongoDB Conectado: ${conn.connection.host}`);
  } catch (err) {
    logger.error(`❌ [DATABASE] Erro na conexão: ${err.message}`);
    // Tenta reconectar em caso de falha inicial
    setTimeout(connectDB, 5000);
  }
};

mongoose.connection.on('disconnected', () => {
  logger.warn('⚠️ [DATABASE] MongoDB desconectado. Tentando reconectar...');
  connectDB();
});

mongoose.connection.on('error', (err) => {
  logger.error(`❌ [DATABASE] Erro na conexão: ${err.message}`);
});
