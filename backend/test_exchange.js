import { exchange } from './src/services/exchange.js';
import logger from './src/utils/logger.js';
import * as dotenv from 'dotenv';

dotenv.config();

async function test() {
  console.log('Starting test...');
  await exchange.initExchange();
  console.log('Markets loaded');
  
  console.log('Fetching Binance Futures Overview...');
  const bncList = await exchange.fetchMarketOverview("binance", "futures");
  console.log(`Binance Futures: ${bncList.length} items found.`);
  if (bncList.length > 0) {
    console.log('Sample:', bncList[0]);
  }
  
  process.exit(0);
}

test().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
