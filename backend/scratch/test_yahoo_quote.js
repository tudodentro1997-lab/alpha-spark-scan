import YahooFinance from 'yahoo-finance2';
const yahooFinance = new YahooFinance();

async function run() {
  try {
    console.log('Buscando EURUSD=X...');
    const result = await yahooFinance.quote('EURUSD=X');
    console.log('Resultado:', JSON.stringify(result, null, 2));
  } catch (error) {
    console.error('Erro ao buscar quote:', error);
  }
}

run();
