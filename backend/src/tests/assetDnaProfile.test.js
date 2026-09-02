import test from 'node:test';
import assert from 'node:assert/strict';
import { AssetDna } from '../models/AssetDna.js';
import { Trade } from '../models/Trade.js';
import {
  calibrateAssetDna,
  isStopLossOutcome,
  resolveAssetDnaThreshold
} from '../services/analysis/assetDnaProfile.js';

test('asset DNA recognizes real stop outcomes without treating protection failures as stop hits', () => {
  assert.equal(isStopLossOutcome({ closeReason: 'Stop Loss atingido' }), true);
  assert.equal(isStopLossOutcome({ closeReason: 'STOP_LOSS' }), true);
  assert.equal(isStopLossOutcome({ monitor: { slHit: true } }), true);
  assert.equal(isStopLossOutcome({ closeReason: 'Falha no Stop Loss fisico. Posicao zerada.' }), false);
});

test('asset DNA never lowers the configured threshold and only raises it with enough risk evidence', () => {
  const positive = resolveAssetDnaThreshold({
    profile: { totalTrades: 50, winrate: 70, fakeoutRatio: 0.08 },
    userMinScore: 85
  });
  const risky = resolveAssetDnaThreshold({
    profile: { totalTrades: 20, winrate: 55, fakeoutRatio: 0.50 },
    userMinScore: 85
  });
  const tiny = resolveAssetDnaThreshold({
    profile: { totalTrades: 3, winrate: 100, fakeoutRatio: 0 },
    userMinScore: 85
  });

  assert.equal(positive.requiredMinScore, 85);
  assert.equal(positive.canRelaxThreshold, false);
  assert.equal(risky.requiredMinScore, 90);
  assert.equal(tiny.requiredMinScore, 85);
});

test('asset DNA calibration includes stop-loss trades in totals and fakeout ratio', async () => {
  const originalFind = Trade.find;
  const originalUpdate = AssetDna.findOneAndUpdate;
  let query = null;
  let persisted = null;

  try {
    Trade.find = async (receivedQuery) => {
      query = receivedQuery;
      return [
        { symbol: 'BTC/USDT:USDT', pnl: 2, closeReason: 'TP1', tradeContext: {} },
        { symbol: 'BTC/USDT:USDT', pnl: -1, closeReason: 'Stop Loss atingido', tradeContext: {} }
      ];
    };
    AssetDna.findOneAndUpdate = async (_filter, update) => {
      persisted = update;
      return update;
    };

    const result = await calibrateAssetDna('BTC/USDT:USDT');

    assert.equal(Object.prototype.hasOwnProperty.call(query, 'closeReason'), false);
    assert.equal(persisted.totalTrades, 2);
    assert.equal(persisted.lossTrades, 1);
    assert.equal(persisted.fakeoutRatio, 1);
    assert.equal(result.winrate, 50);
  } finally {
    Trade.find = originalFind;
    AssetDna.findOneAndUpdate = originalUpdate;
  }
});
