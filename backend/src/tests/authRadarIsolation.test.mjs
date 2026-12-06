import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { replicaMongo } from './securityFinance20261025/mongo.mjs';
import { harness } from './securityPrelaunch20261025/harness.mjs';

test('radar detail remains isolated between local fixture accounts', { timeout: 180000 }, async t => {
  const db = await replicaMongo();
  let server;
  try {
    const rt = await harness(db.connection, {
      'backend/src/services/scanner/radarStageObservation.js': { sanitizeRadarStageForRead: value => value },
      'backend/src/services/phase2ExperimentalResponse.js': { phase2AnnotateSnapshot: async value => value }
    });
    const { User } = await rt.ns('backend/src/models/User.js');
    const { NexusRadarDetection } = await rt.ns('backend/src/models/NexusRadarDetection.js');
    const router = (await rt.ns('backend/src/routes/radarRoutes.js')).default;
    const radarId = new Types.ObjectId();
    const detection = await NexusRadarDetection.create({ radarEntryId: radarId, market: 'spot', symbol: 'FIX/USDT',
      normalizedSymbol: 'FIXUSDT', direction: 'LONG', timeframe: '15m', detectedPrice: 100,
      detectedAt: new Date(), validUntil: new Date(Date.now() + 60000), expiresAt: new Date(Date.now() + 3600000), invalidationPrice: 95 });
    const owner = await User.create({ uid: 'isolation-owner', email: 'owner-fixture@example.invalid', unlockedSignals: [`radar_${radarId}`] });
    const other = await User.create({ uid: 'isolation-other', email: 'other-fixture@example.invalid' });
    const token = user => jwt.sign({ userId: String(user._id), email: user.email, tokenVersion: 0, tokenUse: 'access' }, rt.env.JWT_SECRET, { expiresIn: '5m' });
    const app = express(); app.use('/api/radar', router);
    server = http.createServer(app); server.listen(0, '127.0.0.1'); await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}/api/radar/detections/${detection._id}`;
    const request = credential => fetch(base, { headers: credential ? { Authorization: `Bearer ${credential}` } : {}, signal: AbortSignal.timeout(5000) });
    await t.test('anonymous request is denied', async () => assert.equal((await request()).status, 401));
    await t.test('other account cannot use the unlocked detection', async () => assert.equal((await request(token(other))).status, 403));
    await t.test('account owning the unlock can read it', async () => assert.equal((await request(token(owner))).status, 200));
    await t.test('revoked account token no longer authorizes access', async () => {
      const credential = token(owner);
      await User.updateOne({ _id: owner._id }, { $inc: { tokenVersion: 1 } });
      assert.equal((await request(credential)).status, 401);
    });
  } finally {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await db.close();
  }
});
