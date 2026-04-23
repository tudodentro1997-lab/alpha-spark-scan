import axios from 'axios';

const testScan = async () => {
  const url = `http://localhost:3001/api/market/scan`;

  console.log(`📡 Iniciando Varredura Automática de Teste em: ${url}`);

  try {
    const response = await axios.get(url, {
      headers: { 'Bypass-Tunnel-Reminder': 'true' }
    });

    if (response.data.success) {
      console.log(`✅ VARREDURA CONCLUÍDA!`);
      console.log(`📈 Moedas Analisadas: ${response.data.data.length}`);
      console.log(`🏆 Top Signal: ${response.data.data[0]?.symbol} com Score ${response.data.data[0]?.confidenceScore}`);
    } else {
      console.log('❌ FALHA NA VARREDURA:', response.data.error);
    }
  } catch (error) {
    console.log('❌ ERRO NO SCANNER:', error.message);
  }
};

testScan();
