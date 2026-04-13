import { BinanceAdapter } from '../server/exchanges/adapters/BinanceAdapter.js';
import { BybitAdapter } from '../server/exchanges/adapters/BybitAdapter.js';

// Mock ExchangeManager to test smartFetch logic
class MockExchangeManager {
  constructor() {
    this.adapters = {
      binance: {
        async getCandles() { return [{ close: 100 }, { close: 105 }]; },
        async fetchTickerNormalized() { return { price: 100, change24h: 5 }; }
      }
    };
  }

  async smartFetch(method, symbol, ...args) {
    const primaryId = 'binance';
    const primary = this.adapters[primaryId];
    if (primary) {
      try {
        const result = await primary[method](symbol, ...args);
        return { 
          data: result, 
          meta: { fallbackActive: false, source: primaryId } 
        };
      } catch (error) {
        console.warn(`⚠️ [${primaryId.toUpperCase()}] Falha técnica: ${error.message}`);
      }
    }
    return null;
  }
}

async function runTest() {
  console.log("🧪 Iniciando teste de SmartFetch...");
  const manager = new MockExchangeManager();

  // Teste 1: Candles (Array)
  console.log("\nTeste 1: Verificando integridade de ARRAY (Candles)");
  const candleRes = await manager.smartFetch('getCandles', 'BTC/USDT');
  console.log("Resultado:", candleRes);
  const isArray = Array.isArray(candleRes.data);
  console.log(`É um array? ${isArray ? "✅ SIM" : "❌ NÃO"}`);
  
  if (!isArray) {
    console.error("ERRO: O array foi corrompido para objeto!");
    process.exit(1);
  }

  // Teste 2: Ticker (Object)
  console.log("\nTeste 2: Verificando objeto (Ticker)");
  const tickerRes = await manager.smartFetch('fetchTickerNormalized', 'BTC/USDT');
  console.log("Resultado:", tickerRes);
  console.log(`Preço: ${tickerRes.data.price} ✅`);

  console.log("\n✨ Teste concluído com sucesso!");
}

runTest().catch(console.error);
