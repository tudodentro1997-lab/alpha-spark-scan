
import { exchange } from './src/services/exchange.js';
import logger from './src/utils/logger.js';

async function test() {
  console.log('--- Testing Exchange Service Object ---');
  
  await exchange.initExchange();
  
  console.log('Testing Spot Overview...');
  const spot = await exchange.fetchMarketOverview("binance", "spot");
  console.log(`Spot: ${spot.length} coins found.`);
  if (spot.length > 0) console.log('First spot:', spot[0].symbol);

  console.log('\nTesting Futures Overview...');
  const futures = await exchange.fetchMarketOverview("binance", "futures");
  console.log(`Futures: ${futures.length} coins found.`);
  if (futures.length > 0) console.log('First futures:', futures[0].symbol);

  if (spot.length === 0 && futures.length === 0) {
      console.log('\nERROR: Both Spot and Futures returned 0 coins.');
      
      // Try to debug why
      const client = exchange.getClient("binance", "spot");
      try {
          const tickers = await client.fetchTickers();
          console.log(`Raw fetchTickers Spot count: ${Object.keys(tickers).length}`);
          const usdt = Object.values(tickers).filter(t => t.symbol.includes('USDT'));
          console.log(`Raw USDT count: ${usdt.length}`);
          if (usdt.length > 0) {
              console.log('Sample ticker:', usdt[0].symbol, 'Volume:', usdt[0].quoteVolume);
          }
      } catch (e) {
          console.error('Raw Spot Fetch Error:', e.message);
      }
  }
}

test();
