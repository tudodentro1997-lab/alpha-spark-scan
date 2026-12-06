import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import { replicaMongo } from './securityFinance20261025/mongo.mjs';
import { harness } from './securityPrelaunch20261025/harness.mjs';

test('personal hold list is scoped to authenticated local fixture accounts', { timeout: 180000 }, async t => {
  const db = await replicaMongo();
  let server;
  try {
    const rt = await harness(db.connection);
    const { User } = await rt.ns('backend/src/models/User.js');
    const { UserHoldAsset } = await rt.ns('backend/src/models/UserHoldAsset.js');
    await UserHoldAsset.createIndexes();
    const router = (await rt.ns('backend/src/routes/holdListRoutes.js')).default;
    const alice = await User.create({ uid: 'hold-fixture-a', email: 'hold-a@example.invalid' });
    const bob = await User.create({ uid: 'hold-fixture-b', email: 'hold-b@example.invalid' });
    const token = user => jwt.sign({ userId: String(user._id), email: user.email, tokenVersion: 0, tokenUse: 'access' }, rt.env.JWT_SECRET, { expiresIn: '5m' });
    const app = express(); app.use(express.json()); app.use('/api/hold-list', router);
    server = http.createServer(app); server.listen(0, '127.0.0.1'); await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}/api/hold-list`;
    const request = async (credential, method = 'GET', suffix = '', body) => {
      const response = await fetch(base + suffix, { method, headers: { ...(credential ? { Authorization: `Bearer ${credential}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(5000) });
      return { status: response.status, body: await response.json() };
    };
    const a = token(alice), b = token(bob);
    const asset = { coinGeckoId: 'fixture-asset', symbol: 'FIX', token: 'Fixture', note: 'private-a' };
    await t.test('anonymous list is denied', async () => assert.equal((await request()).status, 401));
    await t.test('owner creates an asset', async () => assert.equal((await request(a, 'POST', '', asset)).status, 201));
    await t.test('other account cannot list owner asset', async () => assert.deepEqual((await request(b)).body.data, []));
    await t.test('other account cannot delete owner asset', async () => assert.equal((await request(b, 'DELETE', '/fixture-asset')).status, 404));
    await t.test('owner still sees original private note', async () => assert.equal((await request(a)).body.data[0].note, 'private-a'));
    await t.test('same symbol in another account creates independent record', async () => {
      assert.equal((await request(b, 'POST', '', { ...asset, note: 'private-b', uid: alice.uid })).status, 201);
      assert.equal((await request(a)).body.data[0].note, 'private-a');
      assert.equal((await request(b)).body.data[0].note, 'private-b');
    });
    await t.test('deleting own asset leaves other account unchanged', async () => {
      assert.equal((await request(b, 'DELETE', '/fixture-asset')).status, 200);
      assert.equal((await request(a)).body.data[0].note, 'private-a');
    });
    await t.test('malformed asset is rejected', async () => assert.equal((await request(a, 'POST', '', { symbol: 'FIX' })).status, 400));
    await t.test('token with old session version is rejected', async () => {
      await User.updateOne({ _id: alice._id }, { $inc: { tokenVersion: 1 } });
      assert.equal((await request(a)).status, 401);
    });
  } finally {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await db.close();
  }
});
