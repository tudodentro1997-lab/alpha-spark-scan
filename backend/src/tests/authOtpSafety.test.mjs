import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import * as crypto from 'node:crypto';
import { harness } from './securityPrelaunch20261025/harness.mjs';

// The fake model only exercises the query/update contract; it is not a MongoDB integration test.
function fixture(initial = {}) {
  const state = { _id: 'fixture-id', email: 'person@example.invalid', uid: 'fixture-uid',
    plano: 'free', tokenVersion: 0, isVerified: false, ...initial };
  const clone = () => ({ ...state, async save() { Object.assign(state, this); } });
  const User = {
    async create(value) { Object.assign(state, value); return clone(); },
    async findOne(query) { return query.email === state.email ? clone() : null; },
    async findOneAndUpdate(query, update) {
      if (query._id && query._id !== state._id) return null;
      if (query.email && query.email !== state.email) return null;
      if ((query.otpCode ?? null) !== (state.otpCode ?? null) || (query.otpPurpose ?? null) !== (state.otpPurpose ?? null)) return null;
      if (query.otpExpires?.$gt) {
        if (!(state.otpExpires instanceof Date) || !(state.otpExpires > query.otpExpires.$gt)) return null;
      } else if ((query.otpExpires?.getTime?.() ?? null) !== (state.otpExpires?.getTime?.() ?? null)) return null;
      const matches = condition => condition.$or
        ? condition.$or.some(matches)
        : Object.entries(condition).every(([key, value]) => value?.$exists === false
          ? state[key] === undefined : state[key] === value);
      if (query.$and && !query.$and.every(matches)) return null;
      if (query.$or && !query.$or.some(matches)) return null;
      Object.assign(state, update.$set || {});
      for (const [key, increment] of Object.entries(update.$inc || {})) state[key] = (state[key] || 0) + increment;
      return clone();
    }
  };
  return { state, User };
}

async function setup(initial, generatedCodes = [222222, 333333]) {
  const { state, User } = fixture(initial);
  const wallet = { getOrCreateWallet: async () => ({}), getBalance: async () => ({ total: 0 }) };
  const rt = await harness(null, { 'backend/src/models/User.js': { User },
    'backend/src/models/CreditTransaction.js': { CreditTransaction: {} },
    'node:crypto': { ...crypto, randomInt: () => generatedCodes.shift() ?? 444444 },
    'backend/src/services/saasManager.js': { saasManager: wallet } });
  const { authService } = await rt.ns('backend/src/services/auth/index.js');
  authService.sendOTPEmail = async () => {};
  return { state, User, authService, wallet };
}

test('recovery OTP must not issue verification tokens', async () => {
  const { state, authService } = await setup();
  await authService.forgotPassword(state.email);
  await assert.rejects(() => authService.verifyOTP(state.email, state.otpCode), /inválido|expirado/);
});

test('a recovery OTP cannot reset password twice concurrently', async () => {
  const { state, authService } = await setup();
  await authService.forgotPassword(state.email);
  const code = state.otpCode;
  const results = await Promise.allSettled([
    authService.resetPassword(state.email, code, 'password-one'),
    authService.resetPassword(state.email, code, 'password-two')
  ]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.filter(r => r.status === 'rejected').length, 1);
  assert.equal(state.tokenVersion, 1);
  assert.equal(await bcrypt.compare('password-one', state.password) || await bcrypt.compare('password-two', state.password), true);
});

test('verification OTP cannot change password', async () => {
  const { state, authService } = await setup();
  await authService.sendOTP(state.email);
  await assert.rejects(() => authService.resetPassword(state.email, state.otpCode, 'new-password'), /recuperação/);
  assert.equal(state.password, undefined);
});

test('verification OTP authenticates once, including concurrent attempts', async () => {
  const { state, authService } = await setup();
  await authService.sendOTP(state.email);
  const code = state.otpCode;
  const results = await Promise.allSettled([authService.verifyOTP(state.email, code), authService.verifyOTP(state.email, code)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.filter(r => r.status === 'rejected').length, 1);
  assert.equal(state.isVerified, true);
  assert.ok(state.refreshToken);
  assert.equal(state.otpCode, null);
});

test('legacy code without purpose is rejected until it is reissued', async () => {
  const { state, authService } = await setup({ otpCode: '123456', otpExpires: new Date(Date.now() + 60000) });
  await assert.rejects(() => authService.verifyOTP(state.email, '123456'), /inválido/);
  await authService.sendOTP(state.email);
  const response = await authService.verifyOTP(state.email, state.otpCode);
  assert.ok(response.tokens.accessToken);
});

test('expired, null and missing expiry are rejected', async () => {
  for (const expiry of [new Date(Date.now() - 1), null, undefined]) {
    const { state, authService } = await setup({ otpCode: '123456', otpPurpose: 'verify', otpExpires: expiry });
    await assert.rejects(() => authService.verifyOTP(state.email, '123456'), /inválido/);
  }
});

test('missing and non-string code are rejected', async () => {
  const { state, authService } = await setup({ otpCode: '123456', otpPurpose: 'recovery', otpExpires: new Date(Date.now() + 60000) });
  for (const value of [undefined, null, { $ne: null }, '12']) {
    await assert.rejects(() => authService.resetPassword(state.email, value, 'password'), /recuperação/);
  }
});

test('failed atomic write leaves password, token and code unchanged', async () => {
  const { state, User, authService } = await setup({ password: 'old-hash', refreshToken: 'old-token' });
  await authService.forgotPassword(state.email);
  const code = state.otpCode;
  User.findOneAndUpdate = async () => { throw new Error('DB_UNAVAILABLE'); };
  await assert.rejects(() => authService.resetPassword(state.email, code, 'new-password'), /DB_UNAVAILABLE/);
  assert.equal(state.password, 'old-hash');
  assert.equal(state.refreshToken, 'old-token');
  assert.equal(state.otpCode, code);
});

test('password reset atomically revokes existing sessions and clears code', async () => {
  const { state, authService } = await setup({ refreshToken: 'old-token', tokenVersion: 4 });
  await authService.forgotPassword(state.email);
  assert.equal(state.otpVersion, 1);
  await authService.resetPassword('  PERSON@EXAMPLE.INVALID ', state.otpCode, 'new-password');
  assert.equal(state.otpVersion, 2);
  assert.equal(state.refreshToken, null);
  assert.equal(state.tokenVersion, 5);
  assert.ok(state.sessionRevokedAt instanceof Date);
  assert.equal(state.otpCode, null);
  assert.equal(state.otpPurpose, null);
  assert.equal(await bcrypt.compare('new-password', state.password), true);
});

test('a newly issued different OTP invalidates the previous code', async () => {
  const { state, authService } = await setup({ otpCode: '111111', otpPurpose: 'verify', otpExpires: new Date(Date.now() + 60000) });
  await authService.sendOTP(state.email);
  const issuedCode = state.otpCode;
  assert.equal(issuedCode, '222222');
  await assert.rejects(() => authService.verifyOTP(state.email, '111111'), /inválido/);
  assert.ok((await authService.verifyOTP(state.email, issuedCode)).tokens.accessToken);
});

test('a concurrent session revocation prevents use of a stale verification snapshot', async () => {
  const { state, User, authService } = await setup();
  await authService.sendOTP(state.email);
  const code = state.otpCode;
  const original = User.findOneAndUpdate;
  User.findOneAndUpdate = async (...args) => { state.tokenVersion++; return original(...args); };
  await assert.rejects(() => authService.verifyOTP(state.email, code), /inválido/);
  assert.equal(state.refreshToken, undefined);
});

test('verification fails closed when atomic write fails', async () => {
  const { state, User, authService } = await setup();
  await authService.sendOTP(state.email);
  const code = state.otpCode;
  User.findOneAndUpdate = async () => { throw new Error('DB_UNAVAILABLE'); };
  await assert.rejects(() => authService.verifyOTP(state.email, code), /DB_UNAVAILABLE/);
  assert.equal(state.otpCode, code);
  assert.equal(state.refreshToken, undefined);
});

test('concurrent issuance mails only the successfully stored code', async () => {
  const { state, authService } = await setup();
  const delivered = [];
  authService.sendOTPEmail = async (_email, code) => delivered.push(code);
  await Promise.all([authService.sendOTP(state.email), authService.sendOTP(state.email)]);
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0], state.otpCode);
  const invalid = state.otpCode === '222222' ? '333333' : '222222';
  await assert.rejects(() => authService.verifyOTP(state.email, invalid), /inválido/);
  assert.ok((await authService.verifyOTP(state.email, state.otpCode)).tokens.accessToken);
});

test('failure after consuming verification code requires a fresh code', async () => {
  const { state, authService, wallet } = await setup();
  await authService.sendOTP(state.email);
  const previous = state.otpCode;
  wallet.getBalance = async () => { throw new Error('CREDIT_UNAVAILABLE'); };
  await assert.rejects(() => authService.verifyOTP(state.email, previous), /CREDIT_UNAVAILABLE/);
  assert.equal(state.otpCode, null);
  await assert.rejects(() => authService.verifyOTP(state.email, previous), /inválido/);
  wallet.getBalance = async () => ({ total: 0 });
  await authService.sendOTP(state.email);
  assert.ok((await authService.verifyOTP(state.email, state.otpCode)).tokens.accessToken);
});

test('registration issues a verification-purpose code', async () => {
  const { state, User, authService } = await setup();
  User.findOne = async () => null;
  const result = await authService.register(state.email, 'new-password', 'Fixture');
  assert.equal(result.silentDuplicate, false);
  assert.equal(state.otpPurpose, 'verify');
  assert.equal(state.otpCode, '222222');
  assert.equal(state.otpVersion, 1);
  assert.equal(state.isVerified, false);
});

test('unverified password login issues a verification-purpose code', async () => {
  const password = await bcrypt.hash('fixture-password', 4);
  const { state, authService } = await setup({ password });
  const result = await authService.login(state.email, 'fixture-password');
  assert.equal(result.requireOTP, true);
  assert.equal(state.otpPurpose, 'verify');
  assert.equal(state.otpCode, '222222');
});

for (const operation of ['sendOTP', 'forgotPassword', 'login']) {
  test(`${operation} does not write or mail an OTP after session revocation`, async () => {
    const password = await bcrypt.hash('fixture-password', 4);
    const { state, User, authService } = await setup({ password });
    let sent = 0, revoked = false;
    authService.sendOTPEmail = async () => { sent++; };
    const revoke = () => { if (!revoked) { revoked = true; state.tokenVersion++; state.refreshToken = null; } };
    const find = User.findOne, update = User.findOneAndUpdate;
    User.findOne = async (...args) => {
      const result = await find(...args);
      if (result) { const save = result.save; result.save = async function () { revoke(); return save.call(this); }; }
      return result;
    };
    User.findOneAndUpdate = async (...args) => { revoke(); return update(...args); };
    if (operation === 'login') await authService.login(state.email, 'fixture-password').catch(() => {});
    else await authService[operation](state.email);
    assert.equal(sent, 0);
    assert.equal(state.otpCode, undefined);
    assert.equal(state.tokenVersion, 1);
  });
}

test('code issuance does not overwrite concurrent verification consumption', async () => {
  const { state, User, authService } = await setup({ otpCode: '123456', otpPurpose: 'verify', otpExpires: new Date(Date.now() + 60000) });
  let sent = 0, consumed = false;
  authService.sendOTPEmail = async () => { sent++; };
  const consume = () => { if (!consumed) { consumed = true; state.otpCode = null; state.otpPurpose = null; state.otpExpires = null; state.isVerified = true; } };
  const find = User.findOne, update = User.findOneAndUpdate;
  User.findOne = async (...args) => { const result = await find(...args); const save = result.save; result.save = async function () { consume(); return save.call(this); }; return result; };
  User.findOneAndUpdate = async (...args) => { consume(); return update(...args); };
  await authService.sendOTP(state.email);
  assert.equal(sent, 0);
  assert.equal(state.otpCode, null);
});

test('logout clears pending OTP alongside session revocation', async () => {
  const { User, authService } = await setup();
  let write;
  User.findOneAndUpdate = async (_query, change) => { write = change; return {}; };
  await authService.logout('person@example.invalid');
  assert.equal(write.$set.otpCode, null);
  assert.equal(write.$set.otpExpires, null);
  assert.equal(write.$set.otpPurpose, null);
  assert.equal(write.$inc.tokenVersion, 1);
  assert.equal(write.$inc.otpVersion, 1);
});

test('OTP issuance database failure does not send mail', async () => {
  const { state, User, authService } = await setup();
  let delivered = 0;
  authService.sendOTPEmail = async () => { delivered++; };
  User.findOneAndUpdate = async () => { throw new Error('DB_UNAVAILABLE'); };
  await assert.rejects(() => authService.sendOTP(state.email), /DB_UNAVAILABLE/);
  assert.equal(delivered, 0);
  assert.equal(state.otpCode, undefined);
});

test('revocation after issuance but before mail delivery invalidates delivered code', async () => {
  const { state, authService } = await setup();
  let deliveredCode;
  authService.sendOTPEmail = async (_email, code) => {
    state.tokenVersion++;
    state.otpCode = null;
    state.otpPurpose = null;
    state.otpExpires = null;
    deliveredCode = code;
  };
  await authService.sendOTP(state.email);
  assert.ok(deliveredCode);
  await assert.rejects(() => authService.verifyOTP(state.email, deliveredCode), /inválido/);
});

test('issue and consumption between read and write cannot restore the original OTP state', async () => {
  const { state, User, authService } = await setup({ otpCode: null, otpPurpose: null, otpExpires: null, otpVersion: 0 });
  const update = User.findOneAndUpdate;
  let injected = false, sent = 0;
  authService.sendOTPEmail = async () => { sent++; };
  User.findOneAndUpdate = async (...args) => {
    if (!injected) {
      injected = true;
      // Another request issued and consumed an OTP after this request read nulls.
      state.otpVersion += 2;
      state.otpCode = null;
      state.otpPurpose = null;
      state.otpExpires = null;
      state.isVerified = true;
    }
    return update(...args);
  };
  await authService.sendOTP(state.email);
  assert.equal(state.otpCode, null);
  assert.equal(state.otpVersion, 2);
  assert.equal(sent, 0);
});

test('legacy user with no OTP version gets a version on issuance and consumption', async () => {
  const { state, authService } = await setup();
  assert.equal(state.otpVersion, undefined);
  await authService.sendOTP(state.email);
  assert.equal(state.otpVersion, 1);
  await authService.verifyOTP(state.email, state.otpCode);
  assert.equal(state.otpVersion, 2);
});
