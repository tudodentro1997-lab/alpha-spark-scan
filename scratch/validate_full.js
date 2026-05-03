import { analyzeAsset } from '../backend/src/services/analysis/index.js';
import { exchange } from '../backend/src/services/exchange.js';
import mongoose from 'mongoose';
import { config } from '../backend/src/config/env.js';

async function validateFull() {
  try {
    await mongoose.connect(config.mongoUri);
    await exchange.initExchange();
    console.log("✅ Sistema Pronto. Testando análise COM IA...");

    const symbol = 'BTC/USDT';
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

    // Desta vez SEM pular a IA
    const result = await analyzeAsset(symbol, analysisData, 'binance', 'futures', '1h', { skipAI: false });

    console.log(`✅ Análise concluída com sucesso para ${symbol}`);
    console.log(`AI Result: ${result.aiAnalysis ? 'Gerado' : 'Vazio'}`);
    
    process.exit(0);
  } catch (err) {
    console.error("❌ ERRO CAPTURADO:", err.message);
    console.error(err.stack);
    process.exit(1);
  }
}

validateFull();
