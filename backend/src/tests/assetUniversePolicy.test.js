import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateAssetUniverse } from '../services/scanner/assetUniversePolicy.js';

test('asset universe rejects stablecoins and leveraged tokens', () => {
  assert.equal(evaluateAssetUniverse({ base: 'USDC', source: 'binance' }, { marketType: 'spot' }).reasonCode, 'STABLECOIN_BASE_ASSET');
  assert.equal(evaluateAssetUniverse({ base: 'BTCUP', source: 'binance' }, { marketType: 'spot' }).reasonCode, 'LEVERAGED_TOKEN');
});

test('asset universe rejects explicit recent listings and insufficient candles', () => {
  const recent = evaluateAssetUniverse({ base: 'NEW', listedAt: new Date().toISOString() }, { marketType: 'spot' });
  const insufficient = evaluateAssetUniverse({ base: 'SOL' }, { marketType: 'spot', candleCount: 19 });
  assert.equal(recent.allowed, false);
  assert.equal(recent.reasonCode, 'RECENTLY_LISTED_ASSET');
  assert.equal(insufficient.reasonCode, 'INSUFFICIENT_CANDLES');
});

test('asset universe preserves documented fixed assets and allows regular assets', () => {
  const btc = evaluateAssetUniverse({ base: 'BTC', source: 'binance' }, { marketType: 'spot' });
  const stock = evaluateAssetUniverse({ base: 'AAPL', source: 'yahoo' }, { marketType: 'stock' });
  assert.equal(btc.allowed, true);
  assert.equal(btc.reasonCode, 'FIXED_CORE_ASSET');
  assert.equal(stock.allowed, true);
  assert.equal(stock.reasonCode, 'ASSET_UNIVERSE_ALLOWED');
});

test('each policy decision includes auditable evidence fields', () => {
  const result = evaluateAssetUniverse({ base: 'USDT', source: 'binance' }, { marketType: 'spot' });
  for (const field of ['allowed', 'reasonCode', 'humanReason', 'severity', 'source', 'evaluatedAt', 'evidence']) {
    assert.ok(Object.hasOwn(result, field), `missing ${field}`);
  }
  assert.ok(Array.isArray(result.evidence));
});
