import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../backend/.env') });

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/alpha-spark';

async function resetBebelHistory() {
  try {
    console.log('🚀 Iniciando reset do histórico da Bebel...');
    await mongoose.connect(MONGO_URI);
    console.log('✅ Conectado ao MongoDB.');

    // 1. Limpar Coleção de Trades
    const tradesResult = await mongoose.connection.db.collection('trades').deleteMany({});
    console.log(`✅ Trades removidos: ${tradesResult.deletedCount}`);

    // 2. Limpar Coleção de BotLogs
    const logsResult = await mongoose.connection.db.collection('botlogs').deleteMany({});
    console.log(`✅ Logs do sistema removidos: ${logsResult.deletedCount}`);

    // 3. Limpar Coleção de TradeHistory (Performance)
    const historyResult = await mongoose.connection.db.collection('tradehistories').deleteMany({});
    console.log(`✅ Histórico de performance removido: ${historyResult.deletedCount}`);

    // 4. Limpar arquivo TXT legado
    const logPath = path.join(__dirname, '../simulacao_ao_vivo.txt');
    if (fs.existsSync(logPath)) {
      fs.writeFileSync(logPath, '');
      console.log('✅ Arquivo de simulação legado (TXT) zerado.');
    }

    console.log('✨ Reset concluído com sucesso!');
    process.exit(0);
  } catch (err) {
    console.error('❌ Erro ao resetar histórico:', err.message);
    process.exit(1);
  }
}

resetBebelHistory();
