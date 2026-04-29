import { exchange } from './src/services/exchange.js';
import * as analysisService from './src/services/analysis/index.js';
import * as dotenv from 'dotenv';

dotenv.config();

async function test() {
  await exchange.initExchange();
  const marketType = 'futures';
  const bncList = await exchange.fetchMarketOverview("binance", marketType);
  
  console.log(`Analyzing ${bncList.length} assets...`);
  
  let passed = 0;
  for (let i = 0; i < Math.min(10, bncList.length); i++) {
    const asset = bncList[i];
    const symbol = exchange.normalizeSymbol(asset.base, marketType);
    console.log(`Testing ${symbol}...`);
    const klines = await exchange.fetchOHLCV(symbol, '1h', 50, asset.source, marketType);
    const result = analysisService.stageOneQuickScan(asset, klines, { mode: 'safe' });
    console.log(`Result for ${symbol}: ${result.pass ? 'PASS' : 'FAIL'} - ${result.reason}`);
    if (result.pass) passed++;
  }
  
  console.log(`Total passed: ${passed}`);
  process.exit(0);
}

test().catch(err => {
  console.error(err);
  process.exit(1);
});
