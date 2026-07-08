import mongoose from 'mongoose';
import logger from '../utils/logger.js';
import { config } from './env.js';
import { setLastDbWriteError } from '../utils/dbErrorTracker.js';

// Registra plugin global para capturar erros de escrita do MongoDB
mongoose.plugin((schema) => {
  const handleError = (error, doc, next) => {
    if (error) {
      setLastDbWriteError(error);
    }
    next(error);
  };
  
  schema.post('save', handleError);
  schema.post('insertMany', handleError);
  schema.post('updateOne', handleError);
  schema.post('updateMany', handleError);
  schema.post('findOneAndUpdate', handleError);
  schema.post('findOneAndDelete', handleError);
  schema.post('deleteOne', handleError);
  schema.post('deleteMany', handleError);
});

export const connectDB = async () => {
  const uri = config.mongoUri;
  
  if (!uri) {
    logger.error('❌ [DATABASE] Erro: MONGO_URI não está definida nas variáveis de ambiente!');
    return;
  }

  // Diagnóstico de Segurança (Mascara a senha para o log ser seguro)
  const maskedUri = uri.replace(/:([^:@/]+)@/, ':****@');
  logger.info(`🚀 [DATABASE] Tentando conectar ao MongoDB...`);
  logger.info(`   Formato Detectado: ${uri.startsWith('mongodb+srv') ? 'SRV (Modern)' : 'Standard'} [${maskedUri.substring(0, 20)}...]`);

  try {
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000, // Aumentado para 10s para resiliência na nuvem
      autoIndex: true,
      connectTimeoutMS: 15000,
    });
    
    logger.info(`✅ [DATABASE] Conexão estabelecida com sucesso: ${conn.connection.host}`);
  } catch (err) {
    logger.error(`❌ [DATABASE] FALHA CRÍTICA NA CONEXÃO:`);
    logger.error(`   Erro: ${err.message}`);

    if (err.message.includes('alert number 80') || err.message.includes('SSL')) {
      logger.warn('⚠️  SUSPEITA DE BLOQUEIO DE REDE OU TLS:');
      logger.warn('   1. Verifique se a senha no Render NÃO tem caracteres especiais sem codificar.');
      logger.warn('   2. Certifique-se que o IP 0.0.0.0/0 está ativo no Atlas -> Network Access.');
    }

    // Tenta reconectar em caso de falha inicial (mais espaçado para evitar spam)
    setTimeout(connectDB, 10000);
  }
};

mongoose.connection.on('disconnected', () => {
  logger.warn('⚠️ [DATABASE] MongoDB desconectado. Tentando reconectar...');
});

mongoose.connection.on('error', (err) => {
  if (err.message.includes('buffering timed out')) {
    logger.error(`❌ [DATABASE] Timeout de buffer: O banco demorou demais para responder.`);
  }
});
