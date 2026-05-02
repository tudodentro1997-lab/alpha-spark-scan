/**
 * 🧪 TESTE REAL DO NOVO MOTOR DE INTELIGÊNCIA
 * Alpha Spark Scan — V3 (SMC + Session + OrderBook)
 */

import 'dotenv/config';
import { exchange } from '../backend/src/services/exchange.js';
import { analyzeAsset } from '../backend/src/services/analysis/index.js';
import logger from '../backend/src/utils/logger.js';

async function runTest() {
  const symbol = 'BTC/USDT';
  const marketType = 'futures';
  
  console.log(`\n🚀 Iniciando Análise Profunda: ${symbol} (${marketType.toUpperCase()})`);
  console.log(`══════════════════════════════════════════════════════════════`);

  try {
    // 1. Inicializar exchange
    await exchange.initExchange();
    const client = exchange.getClient('binance', marketType);

    // 2. Buscar Dados Reais
    console.log(`📥 Coletando dados da Binance em tempo real...`);
    const ticker = await client.fetchTicker(symbol);
    const klines1h = await exchange.fetchOHLCV(symbol, '1h', 100, 'binance', marketType);
    const klines4h = await exchange.fetchOHLCV(symbol, '4h', 100, 'binance', marketType);
    const klines1d = await exchange.fetchOHLCV(symbol, '1d', 100, 'binance', marketType);
    const klines15m = await exchange.fetchOHLCV(symbol, '15m', 100, 'binance', marketType);
    const klines5m = await exchange.fetchOHLCV(symbol, '5m', 100, 'binance', marketType);

    // Dados de derivativos
    const derivatives = {
      oiHistory: [], // Mock simplificado para o teste
      fundingRate: await exchange.fetchFundingRate(symbol)
    };

    const data = {
      ticker,
      klines1h,
      klines4h,
      klines1d,
      klines15m,
      klines5m,
      derivatives,
      forceSignal: 'LONG' // Adicionando flag para o teste
    };

    // 3. Executar Análise com o Novo Motor
    console.log(`🧠 Processando 6 estágios SMC + Session + Order Flow...`);
    const result = await analyzeAsset(symbol, data, 'binance', marketType, '1h');

    // 4. Exibir Resultados Detalhados
    console.log(`\n📊 RESULTADO DA ANÁLISE:`);
    console.log(`──────────────────────────────────────────────────────────────`);
    console.log(`💎 Ativo: ${result.symbol} | Preço: $${result.price}`);
    console.log(`🚦 SINAL: ${result.signal.toUpperCase()} (Raw: ${result.rawSignal})`);
    console.log(`⭐ SCORE FINAL: ${result.confidenceScore.toFixed(2)}/100`);
    console.log(`🎯 TP1: $${result.potentialMove ? result.potentialMove : 'N/A'}`);
    
    console.log(`\n🕐 INFORMAÇÕES DE SESSÃO:`);
    console.log(`📍 Sessão: ${result.sessionInfo.emoji} ${result.sessionInfo.name}`);
    console.log(`🛡️ Qualidade: ${result.sessionInfo.quality.toUpperCase()}`);
    console.log(`⚖️ Ajuste de Score: ${result.sessionInfo.scoreAdj >= 0 ? '+' : ''}${result.sessionInfo.scoreAdj}`);

    if (result.institutionalFlow?.orderBook) {
      const ob = result.institutionalFlow.orderBook;
      console.log(`\n📚 ORDER BOOK (LIQUIDITY WALLS):`);
      console.log(`⚖️ Imbalance: ${(ob.imbalance * 100).toFixed(2)}% ${ob.imbalance > 0 ? '(Bulls dominant)' : '(Bears dominant)'}`);
      
      if (ob.strongestBuyWall) {
        console.log(`🟢 Maior Parede de Compra: $${ob.strongestBuyWall.price} (Distância: ${ob.strongestBuyWall.distance.toFixed(2)}%)`);
      }
      if (ob.strongestSellWall) {
        console.log(`🔴 Maior Parede de Venda: $${ob.strongestSellWall.price} (Distância: ${ob.strongestSellWall.distance.toFixed(2)}%)`);
      }
    }

    console.log(`\n🗺️ CENÁRIO SMC:`);
    console.log(`📈 Tendência: ${result.marketScenario.trend}`);
    console.log(`🏗️ Estrutura: ${result.marketScenario.situation}`);
    console.log(`📝 Narrativa: ${result.marketScenario.description}`);

    console.log(`══════════════════════════════════════════════════════════════`);
    console.log(`✅ Teste concluído com sucesso.\n`);

  } catch (error) {
    console.error(`❌ ERRO NO TESTE:`, error.message);
  }
}

runTest();
