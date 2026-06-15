import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { UserHoldAsset } from '../models/UserHoldAsset.js';
import { listUserHoldAssets, removeUserHoldAsset, saveUserHoldAsset } from '../services/userHoldListService.js';

describe('userHoldListService tenant isolation', () => {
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
});
