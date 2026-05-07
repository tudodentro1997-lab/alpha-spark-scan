import { runRotatingScanner } from './src/services/scanner/scannerV2.js';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config();

async function test() {
  console.log("=== INICIANDO TESTE DO SCANNER V5 ===");
  try {
    await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI);
    console.log("MongoDB conectado.");
    
    // Roda o scanner no modo 'futures'
    await runRotatingScanner({ market: 'futures', mode: 'safe' });
    
    console.log("=== VARREDURA CONCLUÍDA SEM ERROS CRÍTICOS ===");
  } catch (err) {
    console.error("ERRO DURANTE A VARREDURA:", err);
  } finally {
    process.exit(0);
  }
}

test();
