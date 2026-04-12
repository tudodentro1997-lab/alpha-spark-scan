import ccxt from 'ccxt';

async function test() {
  const publicBinance = new ccxt.binance({
    enableRateLimit: true,
    options: { defaultType: 'spot' }
  });

  const publicBinanceFutures = new ccxt.binance({
    enableRateLimit: true,
    options: { defaultType: 'future' }
  });

  console.log('--- SPOT TEST ---');
  try {
    await publicBinance.loadMarkets();
    const ticker = await publicBinance.fetchTicker('BTC/USDT');
    console.log('BTC/USDT Ticker:', ticker.last);
  } catch (e) {
    console.error('SPOT Error:', e.message);
  }

  console.log('\n--- FUTURES TEST ---');
  try {
    await publicBinanceFutures.loadMarkets();
    // Test 'BTC/USDT' (with defaultType: 'future')
    const ticker1 = await publicBinanceFutures.fetchTicker('BTC/USDT');
    console.log('BTC/USDT (defaultType: future) Ticker:', ticker1.last);

    // Test 'BTC/USDT:USDT'
    try {
      const ticker2 = await publicBinanceFutures.fetchTicker('BTC/USDT:USDT');
      console.log('BTC/USDT:USDT Ticker:', ticker2.last);
    } catch (e) {
      console.error('BTC/USDT:USDT Error:', e.message);
    }
  } catch (e) {
    console.error('FUTURES Error:', e.message);
  }
}

test();
