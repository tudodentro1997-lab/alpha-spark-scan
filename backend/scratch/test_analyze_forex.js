import { exchange } from '../src/services/exchange.js';
import logger from '../src/utils/logger.js';

async function run() {
  try {
    let symbol = 'EUR/USD';
    let marketType = 'forex';
    
    await exchange.initExchange();
    
    symbol = exchange.normalizeSymbol(symbol, marketType);
    console.log('Símbolo normalizado:', symbol); // Deve ser EURUSD=X ou EUR/USD
    
    const symbolFormats = [
      symbol,
      symbol.replace('/', ''),
      symbol.includes(':') ? symbol.split(':')[0] : symbol,
      `${symbol.split(':')[0]}:USDT`
    ];
    
    console.log('Formatos gerados:', symbolFormats);
    
    let ticker = null;
    let activeExchange = 'binance';
    let finalSymbol = symbol;
    
    tickerSearch: for (const exchangeId of ['binance', 'bybit']) {
      const client = exchange.getClient(exchangeId, marketType);
      console.log(`Testando exchangeId: ${exchangeId}. Client ID: ${client.id}`);
      
      for (const format of symbolFormats) {
        try {
          console.log(`Tentando ${exchangeId}: ${format}`);
          const foundTicker = await client.fetchTicker(format);
          console.log('foundTicker retornado:', foundTicker ? 'Sim' : 'Não', 'Last Price:', foundTicker?.last);
          if (foundTicker && foundTicker.last) {
            ticker = foundTicker;
            activeExchange = exchangeId;
            finalSymbol = foundTicker.symbol || format;
            console.log(`✅ Ativo encontrado! [${exchangeId}] format: ${format} -> symbol: ${finalSymbol}`);
            break tickerSearch;
          }
        } catch (e) {
          console.error(`Erro ao buscar ticker para ${format} na exchange ${exchangeId}:`, e.message);
        }
      }
    }
    
    if (!ticker) {
      console.log('❌ Ativo não encontrado!');
    } else {
      console.log('✅ Sucesso!', ticker);
    }
  } catch (error) {
    console.error('Erro no script:', error);
  }
}

run();
