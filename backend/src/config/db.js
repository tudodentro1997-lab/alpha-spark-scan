import mongoose from 'mongoose';
import logger from '../utils/logger.js';
import { config } from './env.js';
import { setLastDbWriteError } from '../utils/dbErrorTracker.js';

const DATABASE_STATE_NAMES = Object.freeze({
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting'
});

let reconnectTimer = null;
let connectInFlight = null;
let lastConnectionError = null;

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

export function isDatabaseReady() {
  return mongoose.connection.readyState === 1;
}

export function getDatabaseStatus() {
  const state = mongoose.connection.readyState;
  return {
    ready: state === 1,
    state,
    stateName: DATABASE_STATE_NAMES[state] || 'unknown',
    lastErrorName: lastConnectionError?.name || null,
    lastErrorAt: lastConnectionError?.timestamp || null
  };
}

export function createDatabaseUnavailableError() {
  const error = new Error('Serviço temporariamente indisponível. Tente novamente em instantes.');
  error.code = 'DATABASE_UNAVAILABLE';
  error.status = 503;
  return error;
}

export function isDatabaseError(error) {
  const message = String(error?.message || error || '').toLowerCase();
  const name = String(error?.name || '').toLowerCase();

  const isMongooseConnectionError = name.includes('mongoose')
    && (name.includes('serverselection') || name.includes('network'));
  const isMongoSessionClientMismatch = message.includes('clientsession must be from the same mongoclient');

  return error?.code === 'DATABASE_UNAVAILABLE'
    || isMongooseConnectionError
    || isMongoSessionClientMismatch
    || message.includes('buffering timed out')
    || message.includes('could not connect to any servers')
    || message.includes('failed to connect');
}

function scheduleReconnect() {
  if (reconnectTimer) return;

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void connectDB();
  }, 10000);
  reconnectTimer.unref?.();
}

export const connectDB = async () => {
  if (isDatabaseReady()) return true;
  if (connectInFlight) return connectInFlight;

  const uri = config.mongoUri;
  
  if (!uri) {
    logger.error('❌ [DATABASE] Erro: MONGO_URI não está definida nas variáveis de ambiente!');
    return false;
  }

  // Diagnóstico de Segurança (Mascara a senha para o log ser seguro)
  const maskedUri = uri.replace(/:([^:@/]+)@/, ':****@');
  logger.info(`🚀 [DATABASE] Tentando conectar ao MongoDB...`);
  logger.info(`   Formato Detectado: ${uri.startsWith('mongodb+srv') ? 'SRV (Modern)' : 'Standard'} [${maskedUri.substring(0, 20)}...]`);

  connectInFlight = (async () => {
    try {
      const conn = await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 10000,
        autoIndex: true,
        connectTimeoutMS: 15000,
      });

      lastConnectionError = null;
      logger.info(`✅ [DATABASE] Conexão estabelecida com sucesso: ${conn.connection.host}`);
      return true;
    } catch (err) {
      lastConnectionError = {
        name: err.name,
        timestamp: new Date().toISOString()
      };
      logger.error('❌ [DATABASE] FALHA CRÍTICA NA CONEXÃO:');
      logger.error(`   Erro: ${err.message}`);

      if (err.message.includes('alert number 80') || err.message.includes('SSL')) {
        logger.warn('⚠️  SUSPEITA DE BLOQUEIO DE REDE OU TLS:');
        logger.warn('   1. Verifique se a senha no Render NÃO tem caracteres especiais sem codificar.');
        logger.warn('   2. Certifique-se que o IP de origem do servidor está liberado no Atlas -> Network Access.');
      }

      scheduleReconnect();
      return false;
    } finally {
      connectInFlight = null;
    }
  })();

  return connectInFlight;
};

mongoose.connection.on('disconnected', () => {
  logger.warn('⚠️ [DATABASE] MongoDB desconectado. Tentando reconectar...');
  scheduleReconnect();
});

mongoose.connection.on('error', (err) => {
  if (err.message.includes('buffering timed out')) {
    logger.error(`❌ [DATABASE] Timeout de buffer: O banco demorou demais para responder.`);
  }
});
