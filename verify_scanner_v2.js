import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { runRotatingScanner } from './backend/src/services/scanner/scannerV2.js';
import { Settings } from './backend/src/models/Settings.js';
import logger from './backend/src/utils/logger.js';

dotenv.config();

async function runTest() {
  try {
    console.log('🚀 Iniciando Teste do Scanner V2...');
    
    // Conectar ao MongoDB
    await mongoose.connect(process.env.MONGO_URI);
    console.log('✅ MongoDB Conectado.');

    // Configurar modo TESTE
    await Settings.findOneAndUpdate(
      { key: 'trading_mode' },
      { value: 'TEST', updatedAt: new Date() },
      { upsert: true }
    );
    await Settings.findOneAndUpdate(
      { key: 'bot_active' },
      { value: true, updatedAt: new Date() },
      { upsert: true }
    );
    console.log('✅ Modo Paper Trading Ativado.');

    const startTime = Date.now();
    
    // Rodar Scanner
    await runRotatingScanner({ mode: 'safe', market: 'futures' });
    
    const duration = (Date.now() - startTime) / 1000;
    console.log(`\n⏱️ Tempo Total do Scan: ${duration.toFixed(2)}s`);
    
    if (duration < 90) {
      console.log('🎯 META ATINGIDA: Scan em menos de 90s!');
    } else {
      console.log('⚠️ ALERTA: Scan demorou mais que 90s.');
    }

    process.exit(0);
  } catch (err) {
    console.error('❌ Erro no teste:', err);
    process.exit(1);
  }
}

runTest();
