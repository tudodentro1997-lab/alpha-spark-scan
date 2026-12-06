// Starts only the repository's guarded disposable loopback replica set; no application env or external services.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { replicaMongo } from './securityFinance20261025/mongo.mjs';
import { harness } from './securityPrelaunch20261025/harness.mjs';

test('OTP compare-and-set races use a real disposable local MongoDB', { timeout: 180000 }, async t => {
  const db = await replicaMongo();
  try {
    let nextCode = 100000;
    const wallet = { getOrCreateWallet: async () => ({}), getBalance: async () => ({ total: 0 }) };
    const rt = await harness(db.connection, {
      'node:crypto': { ...crypto, randomInt: () => ++nextCode },
      'backend/src/services/saasManager.js': { saasManager: wallet }
    });
    const { User } = await rt.ns('backend/src/models/User.js');
    const { authService } = await rt.ns('backend/src/services/auth/index.js');
    const delivered = [];
    authService.sendOTPEmail = async (_email, code, recovery) => delivered.push({ code, recovery });
    let counter = 0;
    async function makeUser(extra = {}) {
      counter++;
      return User.create({ uid: `isolated-otp-${counter}`, email: `isolated-otp-${counter}@example.invalid`,
        password: await bcrypt.hash('fixture-password', 4), isVerified: false, ...extra });
    }
    async function synchronizeRead(email, action) {
      const original = User.findOne;
      let reads = 0, unblock;
      const barrier = new Promise(resolve => { unblock = resolve; });
      User.findOne = async function (...args) {
        const result = await original.apply(this, args);
        if (args[0]?.email === email) { if (++reads === 2) unblock(); await barrier; }
        return result;
      };
      try { return await action(); }
      finally { unblock(); User.findOne = original; }
    }
    await t.test('concurrent issuance commits and mails only one code', async () => {
      const user = await makeUser(); const start = delivered.length;
      await synchronizeRead(user.email, () => Promise.all([authService.sendOTP(user.email), authService.sendOTP(user.email)]));
      const current = await User.findById(user._id);
      assert.equal(delivered.length - start, 1);
      assert.equal(delivered.at(-1).code, current.otpCode);
      assert.equal(current.otpVersion, 1);
    });
    await t.test('concurrent verification consumes exactly once', async () => {
      const user = await makeUser(); await authService.sendOTP(user.email);
      const code = (await User.findById(user._id)).otpCode;
      const result = await synchronizeRead(user.email, () => Promise.allSettled([
        authService.verifyOTP(user.email, code), authService.verifyOTP(user.email, code)
      ]));
      assert.equal(result.filter(x => x.status === 'fulfilled').length, 1);
      assert.equal(result.filter(x => x.status === 'rejected').length, 1);
      const current = await User.findById(user._id);
      assert.equal(current.otpCode, null); assert.equal(current.otpVersion, 2);
    });
    await t.test('concurrent recovery resets the password exactly once', async () => {
      const user = await makeUser(); await authService.forgotPassword(user.email);
      const code = (await User.findById(user._id)).otpCode;
      const result = await Promise.allSettled([
        authService.resetPassword(user.email, code, 'fixture-password-one'),
        authService.resetPassword(user.email, code, 'fixture-password-two')
      ]);
      assert.equal(result.filter(x => x.status === 'fulfilled').length, 1);
      assert.equal(result.filter(x => x.status === 'rejected').length, 1);
      const current = await User.findById(user._id);
      assert.equal(current.otpCode, null); assert.equal(current.otpVersion, 2); assert.equal(current.tokenVersion, 1);
    });
    await t.test('legacy user without otpVersion starts at generation zero', async () => {
      const user = await makeUser();
      await User.collection.updateOne({ _id: user._id }, { $unset: { otpVersion: '' } });
      assert.equal((await User.collection.findOne({ _id: user._id })).otpVersion, undefined);
      await authService.sendOTP(user.email);
      let current = await User.findById(user._id); assert.equal(current.otpVersion, 1);
      await authService.verifyOTP(user.email, current.otpCode);
      current = await User.findById(user._id); assert.equal(current.otpVersion, 2);
    });
    await t.test('issue then consumption between read and write cannot recreate OTP', async () => {
      const user = await makeUser(); const original = User.findOneAndUpdate; let injected = false;
      const start = delivered.length;
      User.findOneAndUpdate = async function (query, update, options) {
        if (!injected) {
          injected = true;
          const snapshot = await User.findById(user._id);
          const competingCode = await authService.issueOTP(snapshot, 'verify', 60000);
          await authService.verifyOTP(user.email, competingCode);
        }
        return original.call(this, query, update, options);
      };
      try { await authService.sendOTP(user.email); }
      finally { User.findOneAndUpdate = original; }
      const current = await User.findById(user._id);
      assert.equal(current.otpCode, null); assert.equal(current.otpVersion, 2);
      assert.equal(delivered.length - start, 0);
    });
    await t.test('logout between read and issuance blocks saving and mail', async () => {
      const user = await makeUser(); const original = User.findOneAndUpdate; let injected = false;
      const start = delivered.length;
      User.findOneAndUpdate = async function (query, update, options) {
        if (!injected) { injected = true; await authService.logout(user.email); }
        return original.call(this, query, update, options);
      };
      try { await authService.sendOTP(user.email); }
      finally { User.findOneAndUpdate = original; }
      const current = await User.findById(user._id);
      assert.equal(current.otpCode, null); assert.equal(current.tokenVersion, 1);
      assert.equal(delivered.length - start, 0);
    });
  } finally {
    // The helper stops only the child it spawned; it retains the isolated dbpath/log for evidence.
    await db.close();
  }
});
