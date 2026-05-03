import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { Settings } from '../backend/src/models/Settings.js';

dotenv.config({ path: './backend/.env' });

async function setFocus() {
  const args = process.argv.slice(2);
  
  if (args.length === 0) {
    console.log("Uso: node set_focus.js <MOEDA1> <MOEDA2> ... ou node set_focus.js GLOBAL");
    process.exit(0);
  }

  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("✅ Conectado ao MongoDB.");

    let config;
    if (args[0].toUpperCase() === 'GLOBAL') {
      config = { mode: 'GLOBAL', focusedAssets: [] };
      console.log("🌐 Alternando para modo GLOBAL (Mercado Inteiro).");
    } else {
      const assets = args.map(a => a.toUpperCase());
      config = { mode: 'FOCUS', focusedAssets: assets };
      console.log(`🎯 Alternando para modo FOCUS (Alvos: ${assets.join(', ')}).`);
    }

    await Settings.findOneAndUpdate(
      { key: 'scan_config' },
      { value: config },
      { upsert: true, new: true }
    );

    console.log("🚀 Configuração aplicada com sucesso! O Scanner V2 atualizará no próximo ciclo.");
    process.exit(0);
  } catch (err) {
    console.error("❌ Erro:", err.message);
    process.exit(1);
  }
}

setFocus();
