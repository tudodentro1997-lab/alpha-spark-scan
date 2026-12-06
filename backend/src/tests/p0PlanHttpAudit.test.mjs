import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import { harness } from './securityPrelaunch20261025/harness.mjs';
import { disposableMongo } from './securityPrelaunch20261025/mongo.mjs';

test('HTTP plan isolation includes every representation of signal data', async () => {
  const db = await disposableMongo();
  let server;
  try {
    const item = { id: 'fixture-locked', symbol: 'BTC/USDT', direction: 'LONG', entry: 12345, stopLoss: 12000, takeProfit1: 13000, score: 85, stage: 'ENTRY', readyToTrade: true, detectedAt: new Date().toISOString(), timeframe: '15m', market: 'spot', signalTier: 'ELITE' };
    const items = Array.from({ length: 12 }, (_, i) => ({ ...item, id: `fixture-${i}` }));
    const feed = { market: 'spot', mode: 'safe', status: 'ACTIVE', signals: items, watchlist: items, history: items, tiers: { elite: items, highConfidence: [], aggressiveRadar: [] } };
    const rt = await harness(db.connection, {
      'backend/src/services/autoSignalFeedService.js': { getAutoSignalFeed: async () => structuredClone(feed) },
      'backend/src/services/overviewMoversCache.js': { createOverviewMoversCache: () => () => [] },
    }, ['backend/src/services/entitlementService.js', 'backend/src/services/creditOperations.js']);
    const { User } = await rt.ns('backend/src/models/User.js');
    const app = express();
    const { requireAuth } = await rt.ns('backend/src/middlewares/auth.js');
    const { apiLimiter } = await rt.ns('backend/src/middlewares/rateLimiter.js');
    const { getAutoSignals } = await rt.ns('backend/src/controllers/marketController.js');
    app.get('/api/market/auto-signals', requireAuth, apiLimiter, getAutoSignals);
    server = http.createServer(app); server.listen(0, '127.0.0.1'); await once(server, 'listening');
    const url = `http://127.0.0.1:${server.address().port}/api/market/auto-signals?market=spot`;
    assert.equal((await fetch(url)).status, 401);
    const forged = jwt.sign({ userId: 'fixture', tokenUse: 'access' }, 'invalid-fixture-secret');
    assert.equal((await fetch(url, { headers: { Authorization: `Bearer ${forged}` } })).status, 401);
    for (const plan of ['free', 'plus', 'pro']) {
      const user = await User.create({ uid: `p0-${plan}`, email: `${plan}@example.invalid`, plano: plan, autoSignalsEnabled: true, unlockedSignals: ['fixture-1'] });
      const token = jwt.sign({ userId: String(user._id), email: user.email, tokenUse: 'access', tokenVersion: 0 }, rt.env.JWT_SECRET, { expiresIn: '5m' });
      const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (plan === 'free') { assert.equal(response.status, 403); continue; }
      assert.equal(response.status, 200);
      const body = await response.json();
      const output = body.data;
      for (const list of [output.signals, output.watchlist, output.history, output.tiers.elite]) {
        assert.equal(list[0].entry, null, `${plan}: locked entry must not escape in any representation`);
        assert.equal(list[1].entry, 12345, `${plan}: legitimately unlocked item remains visible`);
        assert.equal(list.length, plan === 'plus' ? 10 : 12, `${plan}: plan limit applies`);
      }
      const concurrent = await Promise.all(Array.from({ length: 3 }, () => fetch(url, { headers: { Authorization: `Bearer ${token}` } })));
      for (const result of concurrent) {
        assert.equal(result.status, 200);
        assert.equal((await result.json()).data.tiers.elite[0].entry, null);
      }
    }
    const canceled = await User.create({ uid: 'p0-canceled', email: 'canceled@example.invalid', plano: 'plus', planStatus: 'canceled', subscriptionRenewsAt: new Date('2020-01-01T00:00:00Z'), autoSignalsEnabled: true });
    const canceledToken = jwt.sign({ userId: String(canceled._id), email: canceled.email, tokenUse: 'access', tokenVersion: 0 }, rt.env.JWT_SECRET, { expiresIn: '5m' });
    const canceledResponse = await fetch(url, { headers: { Authorization: `Bearer ${canceledToken}` } });
    // Characterization, not an approval: the legacy gate ignores a canceled, expired subscription.
    assert.equal(canceledResponse.status, 200);
  } finally {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await db.close();
  }
});
