import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { runPeriodicEvaluation } from '../src/services/periodicEvaluator.js';

async function main() {
  console.log('🚀 [MANUAL RUN] Iniciando avaliacao periodica de sinais...');
  try {
    await runPeriodicEvaluation();
    console.log('✅ [MANUAL RUN] Execucao concluida.');
  } catch (error) {
    console.error('❌ [MANUAL RUN] Erro na execucao:', error);
  }
  process.exit(0);
}

main();
