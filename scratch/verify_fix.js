async function verifyScan() {
  const API_BASE = 'http://localhost:3001/api';
  
  console.log('🧪 Iniciando Verificação do Backend...');
  
  // Test 1: Manual Analysis (Spot)
  console.log('\n--- Teste 1: Análise Manual (Spot: BTC) ---');
  try {
    const res = await fetch(`${API_BASE}/market/analyze/BTC?market=spot`);
    if (res.ok) {
      const data = await res.json();
      console.log(`✅ Sucesso! Símbolo: ${data.symbol}, Preço: ${data.price}, Score: ${data.confidenceScore}`);
    } else {
      console.error(`❌ Erro no Teste 1: Status ${res.status}`);
      const err = await res.json().catch(() => ({}));
      console.error('Erro:', err);
    }
  } catch (e) {
    console.error(`❌ Falha na conexão: ${e.message}`);
  }

  // Test 2: Manual Analysis (Futures)
  console.log('\n--- Teste 2: Análise Manual (Futures: ETH) ---');
  try {
    const res = await fetch(`${API_BASE}/market/analyze/ETH?market=futures`);
    if (res.ok) {
      const data = await res.json();
      console.log(`✅ Sucesso! Símbolo: ${data.symbol}, Preço: ${data.price}, Score: ${data.confidenceScore}`);
    } else {
      console.error(`❌ Erro no Teste 2: Status ${res.status}`);
      const err = await res.json().catch(() => ({}));
      console.error('Erro:', err);
    }
  } catch (e) {
    console.error(`❌ Falha na conexão: ${e.message}`);
  }

  // Test 3: Full Scan (Spot) - This might take a while
  console.log('\n--- Teste 3: Varredura de Mercado (Spot) ---');
  console.log('(Aguardando análise de 20 ativos...)');
  try {
    const res = await fetch(`${API_BASE}/market/scan`);
    if (res.ok) {
      const data = await res.json();
      console.log(`✅ Sucesso! Encontrados ${data.length} ativos.`);
      if (data.length > 0) {
        console.log(`Top ativo: ${data[0].symbol} com score ${data[0].confidenceScore}`);
      }
    } else {
      console.error(`❌ Erro no Teste 3: Status ${res.status}`);
    }
  } catch (e) {
    console.error(`❌ Falha na conexão: ${e.message}`);
  }
}

verifyScan();
