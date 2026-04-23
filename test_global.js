import axios from 'axios';

const API_BASE = 'http://localhost:3001/api';

const runTests = async () => {
  console.log('🧪 INICIANDO TESTE GLOBAL DE ESTABILIDADE (Aguardando servidor 5s)...');
  await new Promise(r => setTimeout(r, 5000));

  // TESTE 1: ANALISE DEEP + FUNDAMENTOS
  try {
    console.log('🔍 [TESTE 1] Validando Análise Deep + Fundamentos (BTC)...');
    const res = await axios.get(`${API_BASE}/market/analyze?symbol=BTC&market=spot&timeframe=1h`);
    if (res.data.success && res.data.data.fundamentals) {
      console.log('   ✅ SUCESSO: Fundamentos carregados!');
      console.log(`   📝 Projeto: ${res.data.data.fundamentals.token}`);
      console.log(`   💰 Market Cap: $${(res.data.data.fundamentals.tokenomics.marketCap / 1e9).toFixed(2)}B`);
    } else {
      console.log('   ❌ FALHA: Dados fundamentalistas ausentes.');
    }
  } catch (e) { 
    console.log(`   ❌ ERRO TESTE 1: ${e.message}`); 
    if (e.response) console.log('      Status:', e.response.status, 'Data:', JSON.stringify(e.response.data));
  }

  // TESTE 2: SCANNER DE ICOs & GEMS
  try {
    console.log('\n💎 [TESTE 2] Validando Radar de ICOs & Gems (Filtro Anti-Scam)...');
    const res = await axios.get(`${API_BASE}/market/scan-icos`);
    if (res.data.success) {
      const projects = res.data.data;
      console.log(`   ✅ SUCESSO: ${projects.length} projetos encontrados.`);
      
      const gems = projects.filter(p => p.verdict === 'GEMA DETECTADA');
      const opps = projects.filter(p => p.verdict === 'OPORTUNIDADE');
      
      console.log(`   ✨ Gemas: ${gems.length} | Oportunidades: ${opps.length}`);
      if (projects.length > 3) {
        console.log('   🚀 MELHORIA CONFIRMADA: O radar encontrou mais de 3 moedas!');
      }
    } else {
      console.log('   ❌ FALHA: Erro na varredura de ICOs.');
    }
  } catch (e) { 
    console.log(`   ❌ ERRO TESTE 2: ${e.message}`); 
    if (e.response) console.log('      Status:', e.response.status, 'Data:', JSON.stringify(e.response.data));
  }

  console.log('\n🏁 TODOS OS TESTES CONCLUÍDOS!');
};

runTests();
