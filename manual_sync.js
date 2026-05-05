import dotenv from 'dotenv';
dotenv.config({ path: './backend/.env' });

import mongoose from 'mongoose';
import { tradeLoggerService } from './backend/src/services/tradeLoggerService.js';
import { exchange } from './backend/src/services/exchange.js';

async function manualSync() {
  console.log('Conectando ao MongoDB (Timeout 30s)...');
  await mongoose.connect(process.env.MONGO_URI, { 
    serverSelectionTimeoutMS: 30000,
    connectTimeoutMS: 30000 
  });
  
  console.log('Inicializando Exchange...');
  exchange.refreshClients();
  await exchange.initExchange();
  
  console.log('🚀 Iniciando sincronização de trades...');
  await tradeLoggerService.syncClosedTrades();
  console.log('✅ Sincronização concluída.');
  
  await mongoose.disconnect();
}

manualSync().catch(err => {
  console.error('❌ Erro:', err);
  process.exit(1);
});
