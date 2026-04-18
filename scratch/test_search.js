import { exchange } from './backend/src/services/exchange.js';
import logger from './backend/src/utils/logger.js';

async function test() {
  try {
    console.log("--- Testing Market Initialization ---");
    await exchange.initExchange();
    
    const testSymbols = ["BTC", "ETH", "SOL", "SIREN", "ARIA"];
    
    for (const s of testSymbols) {
      const normalized = exchange.normalizeSymbol(s);
      console.log(`Searching for: ${s} -> ${normalized}`);
      
      try {
        const ticker = await exchange.binance.fetchTicker(normalized);
        console.log(`✅ Found on Binance: ${ticker.last}`);
      } catch (e) {
        console.log(`❌ Not on Binance: ${e.message}`);
        try {
          const ticker = await exchange.bybit.fetchTicker(normalized);
          console.log(`✅ Found on Bybit: ${ticker.last}`);
        } catch (e2) {
          console.log(`❌ Not on Bybit: ${e2.message}`);
        }
      }
    }
  } catch (e) {
    console.error("Critical Test Error:", e);
  }
}

test();
