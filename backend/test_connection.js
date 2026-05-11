
import ccxt from 'ccxt';
import dotenv from 'dotenv';
dotenv.config();

async function test() {
  const commonConfig = {
    enableRateLimit: true,
    timeout: 15000,
    options: { defaultType: 'spot' }
  };

  const binanceSpot = new ccxt.binance(commonConfig);
  const binanceFutures = new ccxt.binance({
    ...commonConfig,
    options: { defaultType: 'future' }
  });

  try {
    console.log('--- Initializing Exchanges (loadMarkets) ---');
    const tasks = [
      binanceSpot.loadMarkets(),
      binanceFutures.loadMarkets()
    ];
    const results = await Promise.allSettled(tasks);
    results.forEach((r, i) => {
        console.log(`Task ${i} (${i === 0 ? 'Spot' : 'Futures'}): ${r.status}`);
        if (r.status === 'rejected') console.error('Error:', r.reason.message);
    });

    // Mimic app's aggressive cleanup
    [binanceSpot, binanceFutures].forEach(client => {
        const allSymbols = Object.keys(client.markets || {});
        console.log(`Symbols before cleanup: ${allSymbols.length}`);
        allSymbols.forEach(s => {
          if (!s.includes('USDT')) {
            delete client.markets[s];
            const symIdx = client.symbols.indexOf(s);
            if (symIdx > -1) client.symbols.splice(symIdx, 1);
          }
        });
        console.log(`Symbols after cleanup: ${Object.keys(client.markets || {}).length}`);
    });

    console.log('\n--- Testing fetchTickers on Spot ---');
    const tickersSpot = await binanceSpot.fetchTickers();
    console.log(`Found ${Object.keys(tickersSpot).length} tickers.`);
    const filteredSpot = Object.values(tickersSpot).filter(t => t.symbol.includes('/USDT') && (t.quoteVolume || 0) >= 1000000);
    console.log(`Found ${filteredSpot.length} USDT tickers with vol >= 1M.`);

    console.log('\n--- Testing fetchTickers on Futures ---');
    const tickersFutures = await binanceFutures.fetchTickers();
    console.log(`Found ${Object.keys(tickersFutures).length} tickers.`);
    const filteredFutures = Object.values(tickersFutures).filter(t => t.symbol.includes('/USDT') && (t.quoteVolume || 0) >= 1000000);
    console.log(`Found ${filteredFutures.length} USDT tickers with vol >= 1M.`);

  } catch (error) {
    console.error('Global Error:', error.message);
  }
}

test();
