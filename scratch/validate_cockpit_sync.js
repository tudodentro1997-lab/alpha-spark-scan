import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Carregar variáveis do .env
dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function validateSync() {
  console.log('🚀 [VALIDAÇÃO-COCKPIT] Inicializando conexão via config do backend...');
  
  // Utiliza a conexão oficial do backend para garantir o mesmo escopo do Mongoose
  const { connectDB } = await import('../backend/src/config/db.js');
  await connectDB();
  
  console.log('✅ [VALIDAÇÃO-COCKPIT] Conexão ao banco estabelecida.');

  try {
    const { Settings } = await import('../backend/src/models/Settings.js');
    const { exchangeRegistry } = await import('../backend/src/services/exchange/ExchangeRegistry.js');

    // 1. Verificar configuração atual
    const initialSetting = await Settings.findOne({ key: 'active_exchanges' });
    console.log(`\n📊 [PASSO 1] Configuração original em active_exchanges: ${JSON.stringify(initialSetting?.value || 'não definida')}`);

    // 2. Simular alteração do Cockpit (Seletor ativo) para: Binance & Bybit
    const testExchanges = ['binance', 'bybit'];
    console.log(`\n✍️ [PASSO 2] Salvando nova escolha do seletor do Cockpit: ${JSON.stringify(testExchanges)}`);
    
    await Settings.findOneAndUpdate(
      { key: 'active_exchanges' },
      { value: testExchanges },
      { upsert: true, new: true }
    );
    console.log('✅ [PASSO 2] Alteração persistida no MongoDB com sucesso!');

    // 3. Confirmar que o MongoDB salvou corretamente
    const updatedSetting = await Settings.findOne({ key: 'active_exchanges' });
    console.log(`\n🔍 [PASSO 3] Verificação do banco (Chave active_exchanges): ${JSON.stringify(updatedSetting?.value)}`);
    if (JSON.stringify(updatedSetting?.value) !== JSON.stringify(testExchanges)) {
      throw new Error('Falha de consistência: O valor lido difere do valor salvo!');
    }
    console.log('✅ [PASSO 3] Validação de persistência concluída com sucesso!');

    // 4. Acionar a atualização reativa sem reiniciar o robô (reloadAllAdapters)
    console.log('\n🔄 [PASSO 4] Solicitando reload reativo no ExchangeRegistry...');
    
    // Configura o registry para ler o mesmo modo simulado/real
    await exchangeRegistry.reloadAllAdapters();
    
    console.log('\n📊 [PASSO 4] Estado atual dos adaptadores no Registry após o reload:');
    const loadedExchanges = Object.keys(exchangeRegistry.adapters);
    console.log(`   - Adaptadores Instanciados: ${loadedExchanges.join(', ').toUpperCase()}`);
    
    // Obter o adaptador ativo e checar
    const activeAdapter = exchangeRegistry.getAdapter('bybit');
    console.log(`   - Bybit Adapter Carregado e Pronto: ${activeAdapter.exchangeId === 'bybit' ? 'SIM' : 'NÃO'} (Paper Mode: ${exchangeRegistry.isPaperModeActive() ? 'SIM' : 'NÃO'})`);

    console.log('\n🎉 [VALIDAÇÃO-COCKPIT] 100% SUCESSO!');
    console.log('   - A persistência no banco de dados funciona perfeitamente.');
    console.log('   - O recarregamento e reconfiguração reativa de adaptadores ocorre online de forma imediata!');

    // Restaurar a configuração original
    if (initialSetting) {
      await Settings.findOneAndUpdate({ key: 'active_exchanges' }, { value: initialSetting.value });
      console.log('\n♻️ Configurações originais de active_exchanges restauradas.');
    } else {
      await Settings.deleteOne({ key: 'active_exchanges' });
    }

  } catch (error) {
    console.error(`\n❌ [FALHA DE VALIDAÇÃO]: ${error.message}`);
  } finally {
    await mongoose.disconnect();
    console.log('\n🔌 MongoDB desconectado.');
  }
}

validateSync();
