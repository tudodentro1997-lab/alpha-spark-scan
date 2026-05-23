import mongoose from 'mongoose';
import { AssetDna } from '../src/models/AssetDna.js';
import { config } from '../src/config/env.js';
import { calibrateAssetDna } from '../src/services/analysis/assetDnaProfile.js';

async function run() {
  console.log('🚀 Calibrando todos os ativos no banco com as novas camadas de winrate...');
  try {
    await mongoose.connect(config.mongoUri);
    console.log('✅ Conectado ao MongoDB.');

    const dnas = await AssetDna.find({});
    console.log(`🔍 Encontrados ${dnas.length} ativos para calibração.`);

    for (const dna of dnas) {
      console.log(`⚙️ Calibrando ${dna.symbol}...`);
      await calibrateAssetDna(dna.symbol);
    }

    console.log('✨ Todos os ativos foram calibrados com sucesso! ✨');
  } catch (err) {
    console.error('❌ Erro durante calibração geral:', err);
  } finally {
    await mongoose.disconnect();
    console.log('🔌 Desconectado do MongoDB.');
    process.exit(0);
  }
}

run();
