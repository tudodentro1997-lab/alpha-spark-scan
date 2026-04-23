import axios from 'axios';

const testAnalyze = async () => {
  const symbol = 'BTC';
  const market = 'spot';
  const timeframe = '1h';
  const url = `http://localhost:3001/api/market/analyze?symbol=${symbol}&market=${market}&timeframe=${timeframe}`;

  console.log(`🚀 Testando análise manual para: ${symbol} em ${url}`);

  try {
    const response = await axios.get(url, {
      headers: {
        'Bypass-Tunnel-Reminder': 'true'
      }
    });

    if (response.data.success) {
      console.log('✅ SUCESSO!');
      console.log('Dados recebidos:', JSON.stringify(response.data.data.smartMoneyData, null, 2));
    } else {
      console.log('❌ FALHA:', response.data.error);
    }
  } catch (error) {
    console.log('❌ ERRO DE CONEXÃO:', error.message);
    if (error.response) {
      console.log('Resposta do servidor:', error.response.data);
    }
  }
};

testAnalyze();
