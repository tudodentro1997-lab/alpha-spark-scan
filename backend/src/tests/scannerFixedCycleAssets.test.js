import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getFixedCycleAssets } from '../services/scanner/fixedCycleAssets.js';

test('scanner fixed cycle assets keeps traditional gold out of crypto futures cycles', () => {
  const fixed = getFixedCycleAssets([
    { source: 'binance', base: 'SOL', symbol: 'SOL/USDT:USDT' },
    { source: 'binance', base: 'BTC', symbol: 'BTC/USDT:USDT' },
    { source: 'binance', base: 'ETH', symbol: 'ETH/USDT:USDT' },
    { source: 'binance', base: 'XAU', symbol: 'XAU/USDT:USDT' },
  ], 'futures');

  assert.deepEqual(fixed.map(asset => asset.base), ['BTC', 'ETH']);
  assert.equal(fixed.every(asset => asset.fixedCycleAsset === true), true);
});

test('scanner fixed cycle assets maps XAU requirement to GOLD commodity instrument', () => {
  const fixed = getFixedCycleAssets([
    { source: 'yahoo', base: 'OIL', symbol: 'OIL' },
    { source: 'yahoo', base: 'GOLD', symbol: 'GOLD', id: 'GC=F' },
  ], 'commodity');

  assert.equal(fixed.length, 1);
  assert.equal(fixed[0].base, 'GOLD');
  assert.equal(fixed[0].fixedCycleReason, 'FIXED_CYCLE_ASSET');
});
