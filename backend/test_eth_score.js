import { exchange } from './src/services/exchange.js';
import * as analysisService from './src/services/analysis/index.js';
import * as dotenv from 'dotenv';

dotenv.config();

async function test() {
  await exchange.initExchange();
  const symbol = 'ETH/USDT:USDT';
  const marketType = 'futures';
  
  console.log(`Analyzing ${symbol}...`);
  
  const [ticker, k5m, k15m, k1h, k4h, k1d] = await Promise.all([
    exchange.binanceFutures.fetchTicker(symbol),
    exchange.fetchOHLCV(symbol, '5m', 50, 'binance', marketType),
    exchange.fetchOHLCV(symbol, '15m', 50, 'binance', marketType),
    exchange.fetchOHLCV(symbol, '1h', 50, 'binance', marketType),
    exchange.fetchOHLCV(symbol, '4h', 100, 'binance', marketType),
    exchange.fetchOHLCV(symbol, '1d', 150, 'binance', marketType)
  ]);

  const analysisData = {
    ticker: { lastPrice: ticker.last, percentage: ticker.percentage },
    klines5m: k5m, klines15m: k15m, klines1h: k1h, klines4h: k4h, klines1d: k1d,
    derivatives: { fundingRate: 0.0001 }
  };

  const analysis = await analysisService.analyzeAsset(symbol, analysisData, 'binance', marketType, '1h', { skipAI: true });
  console.log(`Score for ${symbol}: ${analysis.confidenceScore}`);
  console.log(`Reason: ${analysis.reason}`);
  
  process.exit(0);
}

test().catch(err => {
  console.error(err);
  process.exit(1);
});
