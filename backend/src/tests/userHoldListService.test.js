import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { UserHoldAsset } from '../models/UserHoldAsset.js';
import { listUserHoldAssets, removeUserHoldAsset, saveUserHoldAsset } from '../services/userHoldListService.js';
import { fundamentalService } from '../services/fundamentalService.js';

describe('userHoldListService tenant isolation', () => {
  it('nao sobrescreve observacao existente quando preco esta ausente', async () => {
    const originalFind = UserHoldAsset.find;
    const originalBulk = UserHoldAsset.bulkWrite;
    const originalPrices = fundamentalService.fetchSimplePrices;
    let writes = 0;
    UserHoldAsset.find = () => ({ sort: () => ({ lean: async () => [{ _id: 'asset-1', uid: 'user-a', coinGeckoId: 'bitcoin', priceWhenAdded: 100, lastObservedPrice: 110, lastObservedAt: new Date(0) }] }) });
    UserHoldAsset.bulkWrite = async () => { writes += 1; };
    fundamentalService.fetchSimplePrices = async () => ({ bitcoin: { price: null } });
    try {
      const [asset] = await listUserHoldAssets('user-a');
      assert.equal(asset.lastObservedPrice, 110);
      assert.equal(writes, 0);
    } finally { UserHoldAsset.find = originalFind; UserHoldAsset.bulkWrite = originalBulk; fundamentalService.fetchSimplePrices = originalPrices; }
  });
  it('lista somente ativos do usuario autenticado', async () => {
    const originalFind = UserHoldAsset.find;
    let receivedFilter = null;
    UserHoldAsset.find = (filter) => {
      receivedFilter = filter;
      return {
        sort: () => ({
          lean: async () => [{ uid: filter.uid, coinGeckoId: 'bitcoin' }]
        })
      };
    };

    try {
      const assets = await listUserHoldAssets('user-a');
      assert.deepEqual(receivedFilter, { uid: 'user-a' });
      assert.equal(assets[0].uid, 'user-a');
    } finally {
      UserHoldAsset.find = originalFind;
    }
  });

  it('salva por uid e CoinGecko ID normalizado sem misturar usuarios', async () => {
    const originalUpdate = UserHoldAsset.findOneAndUpdate;
    let received = null;
    UserHoldAsset.findOneAndUpdate = (filter, update, options) => {
      received = { filter, update, options };
      return { lean: async () => ({ ...filter, ...update.$set }) };
    };

    try {
      const saved = await saveUserHoldAsset('user-b', {
        coinGeckoId: 'BitCoin',
        symbol: 'btc',
        token: 'Bitcoin',
        price: 100,
        source: 'fundamental_scan'
      });
      assert.deepEqual(received.filter, { uid: 'user-b', coinGeckoId: 'bitcoin' });
      assert.equal(received.update.$set.symbol, 'BTC');
      assert.equal(received.options.upsert, true);
      assert.equal(saved.uid, 'user-b');
    } finally {
      UserHoldAsset.findOneAndUpdate = originalUpdate;
    }
  });

  it('remove somente o ativo pertencente ao usuario', async () => {
    const originalDelete = UserHoldAsset.findOneAndDelete;
    let receivedFilter = null;
    UserHoldAsset.findOneAndDelete = (filter) => {
      receivedFilter = filter;
      return { lean: async () => ({ ...filter }) };
    };

    try {
      await removeUserHoldAsset('user-c', 'ethereum');
      assert.deepEqual(receivedFilter, { uid: 'user-c', coinGeckoId: 'ethereum' });
    } finally {
      UserHoldAsset.findOneAndDelete = originalDelete;
    }
  });

  it('recusa ativo sem identidade canonica', async () => {
    await assert.rejects(
      () => saveUserHoldAsset('user-d', { symbol: 'BTC', token: 'Bitcoin' }),
      (error) => error?.code === 'INVALID_HOLD_ASSET' && error?.statusCode === 400
    );
  });

  it('preserva o preco e quantidade originais ao salvar novamente', async () => {
    const originalUpdate = UserHoldAsset.findOneAndUpdate;
    let received;
    UserHoldAsset.findOneAndUpdate = (filter, update) => {
      received = update;
      return { lean: async () => ({ ...filter }) };
    };
    try {
      await saveUserHoldAsset('user-a', { coinGeckoId: 'bitcoin', symbol: 'BTC', token: 'Bitcoin', price: 100, quantity: 2 });
      assert.equal(received.$set.priceWhenAdded, undefined);
      assert.equal(received.$set.quantity, undefined);
      assert.equal(received.$setOnInsert.priceWhenAdded, 100);
      assert.equal(received.$setOnInsert.quantity, 2);
    } finally {
      UserHoldAsset.findOneAndUpdate = originalUpdate;
    }
  });

  it('recusa preco e quantidade negativos', async () => {
    for (const value of [{ price: -1 }, { quantity: -2 }]) {
      await assert.rejects(() => saveUserHoldAsset('user-a', { coinGeckoId: 'bitcoin', symbol: 'BTC', token: 'Bitcoin', ...value }),
        (error) => error?.code === 'INVALID_HOLD_ASSET');
    }
  });
});
