import { exchange } from '../backend/src/services/exchange.js';
import * as analysisService from '../backend/src/services/analysis/index.js';
import dotenv from 'dotenv';

dotenv.config({ path: './backend/.env' });

async function testScan() {
  console.log("🧪 Iniciando Teste de Varredura...");
  
  await exchange.initExchange();
  
  // Testar alguns símbolos conhecidos para ver por que falham
  const symbols = ['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BNB/USDT', 'XRP/USDT', 'ADA/USDT'];
  const exchangeSource = 'binance';
  const marketType = 'spot';
  const mode = 'aggressive'; // Testar no agressivo para ver se algo passa

  for (const symbol of symbols) {
    console.log(`\n-----------------------------------`);
    console.log(`🔍 Analisando ${symbol}...`);
    
    try {
      const ticker = await exchange.getClient(exchangeSource).fetchTicker(symbol);
      const k5m = await exchange.fetchOHLCV(symbol, '5m', 50, exchangeSource);
      const k15m = await exchange.fetchOHLCV(symbol, '15m', 50, exchangeSource);
      const k1h = await exchange.fetchOHLCV(symbol, '1h', 100, exchangeSource);
      const k4h = await exchange.fetchOHLCV(symbol, '4h', 100, exchangeSource);
      const k1d = await exchange.fetchOHLCV(symbol, '1d', 150, exchangeSource);

      const analysisData = {
        ticker: { lastPrice: ticker.last, change24h: ticker.percentage, quoteVolume: ticker.quoteVolume },
        klines5m: k5m, klines15m: k15m, klines1h: k1h, klines4h: k4h, klines1d: k1d,
        derivatives: { fundingRate: 0, openInterest: 0 }
      };

      const analysis = await analysisService.analyzeAsset(symbol, analysisData, exchangeSource, marketType, mode);
      
      console.log(`✅ Símbolo: ${analysis.symbol}`);
      console.log(`📊 Score Final: ${analysis.confidenceScore / 10}`);
      console.log(`🚦 Sinal: ${analysis.signal}`);
      console.log(`🏷️ Classificação: ${analysis.scanClassification}`);
      console.log(`📝 Razão: ${analysis.signalReason}`);
      
      if (analysis.reversalAnalysis && analysis.reversalAnalysis.isPreReversal) {
        console.log(`🎯 SNIPER DETECTADO! Score Reversão: ${analysis.reversalAnalysis.reversalScore}`);
      }

      console.log(`\n--- Breakdown de Scores ---`);
      // Simular a visualização do breakdown se possível ou logar campos relevantes
      if (analysis.signalJustification && analysis.signalJustification.filteredReasons) {
        console.log(`Motivos de Filtro:`, analysis.signalJustification.filteredReasons);
      }

    } catch (error) {
      console.error(`❌ Erro ao analisar ${symbol}:`, error.message);
    }
  }
}

testScan();
