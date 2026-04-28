import { exchange } from '../backend/src/services/exchange.js';
import logger from '../backend/src/utils/logger.js';

async function testMovers() {
  try {
    console.log("Iniciando teste de movers...");
    await exchange.initExchange();
    const movers = await exchange.fetchTopMovers('binance', 10);
    console.log("Movers retornados:", movers.length);
    movers.forEach(m => console.log(`${m.symbol}: ${m.change}%`));
  } catch (e) {
    console.error("Erro no teste:", e);
  }
}

testMovers();
