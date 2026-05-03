import { analyzeAsset } from '../backend/src/services/analysis/index.js';
import { exchange } from '../backend/src/services/exchange.js';
import mongoose from 'mongoose';
import { config } from '../backend/src/config/env.js';

async function validateRealtime() {
  try {
    await mongoose.connect(config.mongoUri);
    await exchange.initExchange();
    console.log("✅ Sistema Pronto. Testando Precisão...");

    const symbols = ['BTC/USDT', 'ETH/USDT'];
    
    for (const symbol of symbols) {
      console.log(`\n🔎 Analisando: ${symbol}`);
      
      const client = exchange.getClient('binance', 'futures');
      const [ticker, k1h, k4h, k1d] = await Promise.all([
        client.fetchTicker(symbol),
        exchange.fetchOHLCV(symbol, '1h', 150, 'binance', 'futures'),
        exchange.fetchOHLCV(symbol, '4h', 150, 'binance', 'futures'),
        exchange.fetchOHLCV(symbol, '1d', 150, 'binance', 'futures')
      ]);

      const analysisData = {
        ticker: { lastPrice: ticker.last, priceChangePercent: ticker.percentage },
        klines1h: k1h, klines4h: k4h, klines1d: k1d
      };

      const result = await analyzeAsset(symbol, analysisData, 'binance', 'futures', '1h', { skipAI: true });

      console.log(`   Sinal: ${result.signal}`);
      console.log(`   Preço Atual: ${result.price}`);
      console.log(`   Entry: ${result.tradeStrategy.entry}`);
      console.log(`   Stop Loss: ${result.tradeStrategy.stopLoss}`);
      console.log(`   TP1: ${result.tradeStrategy.takeProfit}`);
      console.log(`   R:R Real: ${result.tradeStrategy.riskReward}`);
      console.log(`   Fonte do Alvo: ${result.tradeStrategy.tpSource}`);
    }

    process.exit(0);
  } catch (err) {
    console.error("❌ Erro no Teste:", err.message);
    process.exit(1);
  }
}

validateRealtime();
