
import ccxt from 'ccxt';

async function test() {
  const binance = new ccxt.binance();
  // We do NOT call loadMarkets()
  try {
    console.log('--- Testing Binance fetchTickers WITHOUT loadMarkets ---');
    const tickers = await binance.fetchTickers(['BTC/USDT', 'ETH/USDT']);
    console.log('Symbols returned:', Object.keys(tickers));
  } catch (e) {
    console.log('Error (expected if it needs markets):', e.message);
    
    console.log('Trying fetchTickers() without arguments...');
    try {
        const allTickers = await binance.fetchTickers();
        const keys = Object.keys(allTickers);
        console.log('Found', keys.length, 'tickers.');
        console.log('First 5 keys:', keys.slice(0, 5));
        const hasSlash = keys.some(k => k.includes('/'));
        console.log('Has slashes:', hasSlash);
    } catch (e2) {
        console.error('Error 2:', e2.message);
    }
  }
}

test();
