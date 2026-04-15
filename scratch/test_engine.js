import axios from 'axios';

const BASE_URL = 'http://localhost:3001/api';

async function testEngine() {
  console.log('🚀 Iniciando diagnóstico do novo ENGINE...');

  try {
    console.log('\n--- Testando /market/score ---');
    const scoreRes = await axios.get(`${BASE_URL}/market/score`);
    console.log('Status:', scoreRes.status);
    console.log('Data:', JSON.stringify(scoreRes.data.data, null, 2));

    console.log('\n--- Testando /market/analyze/BTC-USDT ---');
    const analyzeRes = await axios.get(`${BASE_URL}/market/analyze/BTC-USDT?market=futures`);
    console.log('Status:', analyzeRes.status);
    console.log('Result Identification:', analyzeRes.data.data.identification);
    console.log('Result Score:', analyzeRes.data.data.signal.score);
    console.log('Result Management:', analyzeRes.data.data.management);

  } catch (error) {
    console.error('❌ Erro no teste:', error.response ? error.response.data : error.message);
  }
}

testEngine();
