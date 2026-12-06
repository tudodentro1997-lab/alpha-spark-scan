import test from 'node:test';
import assert from 'node:assert/strict';
import { replicaMongo } from './securityFinance20261025/mongo.mjs';
import { harness } from './securityPrelaunch20261025/harness.mjs';

test('Google fixture login respects a concurrent local logout', { timeout: 180000 }, async t => {
  const db = await replicaMongo();
  try {
    const wallet = { getOrCreateWallet: async () => ({}), getBalance: async () => ({ total: 0 }) };
    const rt = await harness(db.connection, { 'backend/src/services/saasManager.js': { saasManager: wallet } });
    const { User } = await rt.ns('backend/src/models/User.js');
    const { authService } = await rt.ns('backend/src/services/auth/index.js');
    let n = 0;
    async function setup() {
      n++;
      const user = await User.create({ uid: `google-fixture-${n}`, email: `google-${n}@example.invalid`, isVerified: true });
      const token = `google-token-fixture-${n}`;
      rt.firebaseTokens.set(token, { uid: user.uid, email: user.email, email_verified: true,
        auth_time: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300 });
      return { user, token };
    }
    await t.test('linked verified Google identity signs in', async () => {
      const { user, token } = await setup();
      const result = await authService.googleLogin(user.uid, user.email, 'Fixture', null, token);
      assert.equal((await User.findById(user._id)).refreshToken, result.refreshToken);
    });
    await t.test('configured service account requests provider revocation check', async () => {
      const { user, token } = await setup();
      await authService.googleLogin(user.uid, user.email, 'Fixture', null, token);
      assert.equal(rt.calls.filter(call => call.op === 'firebase.verifyIdToken').at(-1).checkRevoked, true);
    });
    await t.test('project-only configuration also requests provider revocation check', async () => {
      const { user, token } = await setup();
      const previous = rt.env.FIREBASE_SERVICE_ACCOUNT;
      rt.env.FIREBASE_SERVICE_ACCOUNT = '';
      try {
        await authService.googleLogin(user.uid, user.email, 'Fixture', null, token);
        assert.equal(rt.calls.filter(call => call.op === 'firebase.verifyIdToken').at(-1).checkRevoked, true);
      } finally { rt.env.FIREBASE_SERVICE_ACCOUNT = previous; }
    });
    await t.test('unverified provider email does not sign in', async () => {
      const { user, token } = await setup();
      rt.firebaseTokens.get(token).email_verified = false;
      await assert.rejects(() => authService.googleLogin(user.uid, user.email, 'Fixture', null, token));
      assert.equal((await User.findById(user._id)).refreshToken, undefined);
    });
    for (const [code, unavailable] of [['auth/id-token-revoked', false], ['app/invalid-credential', true], ['app/network-error', true]]) {
      await t.test(`provider ${code} fails closed without disclosing details`, async () => {
        const { user, token } = await setup();
        const firebase = rt.mocks.get('firebase-admin').default;
        const original = firebase.auth;
        firebase.auth = () => ({ verifyIdToken: async (_token, checkRevoked) => {
          assert.equal(checkRevoked, true);
          throw Object.assign(new Error('sensitive fixture detail'), { code });
        } });
        try {
          await assert.rejects(() => authService.googleLogin(user.uid, user.email, 'Fixture', null, token), error => {
            assert.doesNotMatch(error.message, /sensitive fixture detail/);
            assert.equal(error.code === 'AUTH_PROVIDER_UNAVAILABLE', unavailable);
            return true;
          });
          assert.equal((await User.findById(user._id)).refreshToken, undefined);
        } finally { firebase.auth = original; }
      });
    }
    await t.test('logout between identity check and session write is preserved', async () => {
      const { user, token } = await setup();
      const originalSave = User.prototype.save;
      const originalUpdate = User.findOneAndUpdate;
      let injected = false;
      async function logoutOnce() { if (!injected) { injected = true; await authService.logout(user.email); } }
      User.prototype.save = async function (...args) {
        if (this.isModified('refreshToken')) await logoutOnce();
        return originalSave.apply(this, args);
      };
      User.findOneAndUpdate = async function (...args) {
        if (args[1]?.$set?.refreshToken) await logoutOnce();
        return originalUpdate.apply(this, args);
      };
      try { await assert.rejects(() => authService.googleLogin(user.uid, user.email, 'Fixture', null, token)); }
      finally { User.prototype.save = originalSave; User.findOneAndUpdate = originalUpdate; }
      const current = await User.findById(user._id);
      assert.equal(current.refreshToken, null); assert.equal(current.tokenVersion, 1);
    });
  } finally { await db.close(); }
});
