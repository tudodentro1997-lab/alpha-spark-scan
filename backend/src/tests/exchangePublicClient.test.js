import test from 'node:test';
import assert from 'node:assert/strict';

test('ExchangeService keeps Binance market-data clients public even when env keys exist', async () => {
  process.env.BINANCE_API_KEY = 'invalid-key-for-public-client-test';
  process.env.BINANCE_API_SECRET = 'invalid-secret-for-public-client-test';

  const { exchange } = await import('../services/exchange.js');
  exchange.refreshClients();

  assert.equal(Boolean(exchange.binanceSpot.apiKey), false);
  assert.equal(Boolean(exchange.binanceFutures.apiKey), false);
  assert.equal(Boolean(exchange.binanceSpotPrivate.apiKey), true);
  assert.equal(Boolean(exchange.binanceFuturesPrivate.apiKey), true);
});
