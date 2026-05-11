
import ccxt from 'ccxt';

async function test() {
  console.log('--- Testing Bybit without loadMarkets ---');
  const bybit = new ccxt.bybit({ enableRateLimit: true });
  
  try {
    const tickers = await bybit.fetchTickers();
    console.log(`Bybit found ${Object.keys(tickers).length} tickers.`);
  } catch (e) {
    console.error('Bybit Error:', e.message);
  }

  console.log('\n--- Testing Bybit Futures without loadMarkets ---');
  const bybitFutures = new ccxt.bybit({ enableRateLimit: true, options: { defaultType: 'swap' } });
  try {
    const tickers = await bybitFutures.fetchTickers();
    console.log(`Bybit Futures found ${Object.keys(tickers).length} tickers.`);
  } catch (e) {
    console.error('Bybit Futures Error:', e.message);
  }
}

test();
