import test from 'node:test';
import assert from 'node:assert/strict';
import { replicaMongo } from './securityFinance20261025/mongo.mjs';
import { harness } from './securityPrelaunch20261025/harness.mjs';

test('refresh rotation is atomic in a disposable local Mongo replica', { timeout: 180000 }, async t => {
  const db = await replicaMongo();
  try {
    const rt = await harness(db.connection);
    const { User } = await rt.ns('backend/src/models/User.js');
    const { authService } = await rt.ns('backend/src/services/auth/index.js');
    let count = 0;
    async function makeUser() {
      count++;
      const user = await User.create({ uid: `refresh-fixture-${count}`, email: `refresh-${count}@example.invalid`, isVerified: true });
      const tokens = authService.generateTokens(user);
      await User.updateOne({ _id: user._id }, { $set: { refreshToken: tokens.refreshToken } });
      return { user, tokens };
    }
    await t.test('two requests using one token have exactly one winner', async () => {
      const { user, tokens } = await makeUser();
      const original = User.findById;
      let reads = 0, release;
      const barrier = new Promise(resolve => { release = resolve; });
      User.findById = async function (...args) {
        const result = await original.apply(this, args);
        if (String(args[0]) === String(user._id)) { if (++reads === 2) release(); await barrier; }
        return result;
      };
      let results;
      try { results = await Promise.allSettled([authService.refreshTokens(tokens.refreshToken), authService.refreshTokens(tokens.refreshToken)]); }
      finally { release(); User.findById = original; }
      assert.equal(results.filter(x => x.status === 'fulfilled').length, 1);
      assert.equal(results.filter(x => x.status === 'rejected').length, 1);
      assert.equal((await User.findById(user._id)).refreshToken, results.find(x => x.status === 'fulfilled').value.refreshToken);
    });
    await t.test('logout committed before rotation cannot be overwritten', async () => {
      const { user, tokens } = await makeUser();
      const original = User.findOneAndUpdate;
      let injected = false;
      User.findOneAndUpdate = async function (...args) {
        if (!injected) { injected = true; await authService.logout(user.email); }
        return original.apply(this, args);
      };
      try { await assert.rejects(() => authService.refreshTokens(tokens.refreshToken)); }
      finally { User.findOneAndUpdate = original; }
      const current = await User.findById(user._id);
      assert.equal(current.refreshToken, null);
      assert.equal(current.tokenVersion, 1);
    });
  } finally { await db.close(); }
});
