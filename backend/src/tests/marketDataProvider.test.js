import test from 'node:test';
import assert from 'node:assert/strict';
import { CoinPaprikaProvider } from '../services/external/marketDataProvider.js';

test('CoinPaprika resolve um simbolo sem ambiguidade e marca fallback', async () => {
  let searchCalls = 0;
  const provider = new CoinPaprikaProvider({
    fetchJson: async (url) => url.includes('/search?')
      ? (searchCalls += 1, { coins: [{ id: 'btc-bitcoin', symbol: 'BTC', name: 'Bitcoin', rank: 1 }] })
      : null,
  });
  const result = await provider.resolve('BTC');
  await provider.resolve('BTC');
  assert.equal(result.id, 'btc-bitcoin');
  assert.equal(result.provider, 'coinpaprika');
  assert.equal(result.fallbackUsed, true);
  assert.equal(result.isEstimated, true);
  assert.equal(searchCalls, 1);
});

test('CoinPaprika rejeita payload de busca invalido e normaliza detalhe', async () => {
  const invalid = new CoinPaprikaProvider({ fetchJson: async () => ({ invalid: true }) });
  assert.equal(await invalid.resolve('BTC'), null);

  const provider = new CoinPaprikaProvider({
    fetchJson: async (url) => url.includes('/coins/')
      ? { id: 'btc-bitcoin', symbol: 'BTC', name: 'Bitcoin', description: 'Projeto', links: { website: ['https://bitcoin.org'], source_code: [] }, tags: [] }
      : { id: 'btc-bitcoin', quotes: { USD: { price: 100, market_cap: 1000, volume_24h: 20, percent_change_24h: 1 } }, circulating_supply: 10, total_supply: 21, max_supply: 21 },
  });
  const detail = await provider.fetchDetail({ id: 'btc-bitcoin', symbol: 'btc', name: 'Bitcoin' });
  assert.equal(detail.market_data.current_price.usd, 100);
  assert.equal(detail.market_data.market_cap.usd, 1000);
  assert.equal(detail._providerMeta.fallbackUsed, true);
});

test('CoinPaprika offline retorna null sem fabricar dados', async () => {
  const provider = new CoinPaprikaProvider({ fetchJson: async () => null });
  assert.equal(await provider.resolve('UNKNOWN'), null);
  assert.equal(await provider.fetchDetail({ id: 'unknown-coin' }), null);
});
