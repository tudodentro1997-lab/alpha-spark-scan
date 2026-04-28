import { macroService } from '../backend/src/services/analysis/macroService.js';
import logger from '../backend/src/utils/logger.js';

async function testMacro() {
  try {
    console.log("Iniciando teste de macroService...");
    const data = macroService.getMacroData();
    console.log("Dados iniciais (cache):", data);
    
    console.log("Aguardando atualização em background...");
    // MacroService disparou refreshCacheInBackground no getMacroData
    // Vamos esperar um pouco
    await new Promise(r => setTimeout(r, 8000));
    
    const updatedData = macroService.getMacroData();
    console.log("Dados atualizados:", updatedData);
  } catch (e) {
    console.error("Erro no teste:", e);
  }
}

testMacro();
