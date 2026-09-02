import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { fundamentalService } from '../src/services/fundamentalService.js';
import { geminiService } from '../src/services/analysis/geminiService.js';

const coinsToTest = [
  'BTC', 'ETH', 'SOL', 'BNB', 'LINK',
  'ARB', 'OP', 'INJ', 'NEAR', 'AVAX',
  'PEPE', 'FLOKI', 'BONK', 'WIF', 'MOG' // Added MOG as random microcap
];

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function runTests() {
  console.log("Iniciando testes de Análise Fundamentalista...");
  const results = [];
  
  for (const coin of coinsToTest) {
    console.log(`\n================================`);
    console.log(`Analisando ${coin}...`);
    try {
      // Usar a flag { light: false } para coletar dados completos
      const startTime = Date.now();
      const analysis = await fundamentalService.analyze(coin, { light: false });
      const duration = Date.now() - startTime;
      
      console.log(`✅ Sucesso para ${coin} em ${duration}ms`);
      console.log(`Score Total: ${analysis.score?.total} | Nivel Risco: ${analysis.score?.nivel}`);
      console.log(`Conclusão: ${analysis.conclusion?.tipoAtivo} | Recomendação: ${analysis.conclusion?.estrategia}`);
      console.log(`Dados Faltantes: ${analysis.missingData?.length > 0 ? analysis.missingData.join(', ') : 'Nenhum'}`);
      
      results.push({
        coin,
        status: 'success',
        data: analysis,
        duration
      });
      
    } catch (error) {
      console.error(`❌ Falha ao analisar ${coin}:`, error.message);
      results.push({
        coin,
        status: 'error',
        error: error.message
      });
    }
    
    // Esperar um pouco entre requests para evitar Rate Limit
    console.log("Aguardando 3s antes da próxima requisição...");
    await sleep(3000);
  }
  
  // Salvar resultados brutos para uso pelo agente
  const outPath = path.resolve(__dirname, 'raw_test_results.json');
  fs.writeFileSync(outPath, JSON.stringify(results, null, 2));
  console.log(`\n\nTestes concluídos. Resultados salvos em ${outPath}`);
  
  // O processo precisará ser encerrado porque algumas instâncias podem manter conexões ativas
  process.exit(0);
}

runTests();
