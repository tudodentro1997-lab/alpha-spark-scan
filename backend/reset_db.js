import { config } from './src/config/env.js';
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function reset() {
  try {
    const uri = config.mongoUri;
    if (!uri) throw new Error('MONGO_URI não encontrado no config');

    await mongoose.connect(uri);
    console.log('Conectado ao MongoDB.');

    const db = mongoose.connection.db;

    // 1. Apagar todas as execuções/trades da coleção de histórico
    const collections = await db.listCollections().toArray();
    for (const c of collections) {
      if (c.name.toLowerCase().includes('trade') || 
          c.name.toLowerCase().includes('nexus') || 
          c.name.toLowerCase().includes('bebel') || 
          c.name.toLowerCase().includes('history') || 
          c.name.toLowerCase().includes('bot')) {
         
         const count = await db.collection(c.name).countDocuments();
         if (count > 0) {
           await db.collection(c.name).deleteMany({});
           console.log(`🧹 Coleção [${c.name}] limpa (${count} registros apagados).`);
         } else {
           console.log(`✔️ Coleção [${c.name}] já estava vazia.`);
         }
      }
    }

    // 2. Resetar o Risk Guard (Settings)
    const settingsColl = db.collection('settings');
    const risk = await settingsColl.findOne({ key: 'risk_guard' });
    if (risk && risk.value) {
      await settingsColl.updateOne(
        { key: 'risk_guard' },
        { 
          $set: { 
            'value.dailyPnL': 0,
            'value.weeklyPnL': 0,
            'value.tradesToday': 0,
            'value.consecutiveLosses': 0
          } 
        }
      );
      console.log('🛡️  Estatísticas do Risk Guard zeradas (PnL e contagem de trades).');
    }

    // 3. Limpar o Signal Journal (signal_journal.json)
    const journalPath = path.join(__dirname, 'data', 'signal_journal.json');
    if (fs.existsSync(journalPath)) {
      fs.writeFileSync(journalPath, '[]', 'utf8');
      console.log('📝 Signal Journal (signal_journal.json) limpo com sucesso.');
    }

    console.log('✅ Tudo resetado com sucesso! Saldo e Histórico limpos.');
  } catch(e) {
    console.error('Erro:', e.message);
  } finally {
    await mongoose.disconnect();
    process.exit(0);
  }
}

reset();
