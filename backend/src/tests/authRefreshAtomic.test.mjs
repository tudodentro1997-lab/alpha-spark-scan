import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { harness } from './securityPrelaunch20261025/harness.mjs';

// In-memory model reproduces read/write interleavings; it is not a MongoDB test.
async function setup(options = {}) {
  const state = { _id: '507f1f77bcf86cd799439011', uid: 'fixture-user', email: 'user@example.invalid',
    name: 'Fixture', plano: 'free', tokenVersion: 0, isVerified: true, ...options };
  let beforeWrite = null;
  const clone = () => ({ ...state, async save() {
    if (beforeWrite) { const hook = beforeWrite; beforeWrite = null; await hook(); }
    state.refreshToken = this.refreshToken;
  } });
  const User = {
    async findById(id) { return String(id) === state._id ? clone() : null; },
    async findOneAndUpdate(query, update) {
      if (beforeWrite) { const hook = beforeWrite; beforeWrite = null; await hook(); }
      if (String(query._id) !== state._id || query.refreshToken !== state.refreshToken) return null;
      const matches = condition => condition.$or ? condition.$or.some(matches) :
        Object.entries(condition).every(([k, v]) => v?.$exists === false ? state[k] === undefined : state[k] === v);
      if (query.$and && !query.$and.every(matches)) return null;
      if (query.isVerified && !matches({ isVerified: query.isVerified })) return null;
      Object.assign(state, update.$set);
      return clone();
    }
  };
  const rt = await harness(null, { 'backend/src/models/User.js': { User },
    'backend/src/models/CreditTransaction.js': { CreditTransaction: {} } });
  const { authService } = await rt.ns('backend/src/services/auth/index.js');
  const initial = authService.generateTokens(state);
  state.refreshToken = initial.refreshToken;
  return { state, User, authService, initial, secret: rt.env.JWT_SECRET,
    beforeNextWrite(fn) { beforeWrite = fn; } };
}

test('refresh rotates a valid token once', async () => {
  const { state, authService, initial } = await setup();
  const next = await authService.refreshTokens(initial.refreshToken);
  assert.notEqual(next.refreshToken, initial.refreshToken);
  assert.equal(state.refreshToken, next.refreshToken);
  await assert.rejects(() => authService.refreshTokens(initial.refreshToken));
});

test('concurrent refreshes cannot both succeed with the same credential', async () => {
  const { authService, initial } = await setup();
  const results = await Promise.allSettled([authService.refreshTokens(initial.refreshToken), authService.refreshTokens(initial.refreshToken)]);
  assert.equal(results.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal(results.filter(x => x.status === 'rejected').length, 1);
});

test('logout between read and write prevents refresh and preserves revocation', async () => {
  const { state, authService, initial, beforeNextWrite } = await setup();
  beforeNextWrite(() => { state.tokenVersion++; state.refreshToken = null; });
  await assert.rejects(() => authService.refreshTokens(initial.refreshToken));
  assert.equal(state.refreshToken, null);
  assert.equal(state.tokenVersion, 1);
});

test('replaced refresh token cannot be overwritten by an older request', async () => {
  const { state, authService, initial, beforeNextWrite } = await setup();
  beforeNextWrite(() => { state.refreshToken = 'newer-session'; });
  await assert.rejects(() => authService.refreshTokens(initial.refreshToken));
  assert.equal(state.refreshToken, 'newer-session');
});

test('legacy absent tokenVersion permits valid rotation', async () => {
  const { state, authService, initial } = await setup();
  delete state.tokenVersion;
  const next = await authService.refreshTokens(initial.refreshToken);
  assert.equal(state.refreshToken, next.refreshToken);
});

test('refresh rejects a tampered token', async () => {
  const { authService, initial } = await setup();
  await assert.rejects(() => authService.refreshTokens(`${initial.refreshToken}bad`));
});

test('access token cannot be used to refresh', async () => {
  const { authService, initial } = await setup();
  await assert.rejects(() => authService.refreshTokens(initial.accessToken));
});

test('refresh rejects expired signed tokens', async () => {
  const { state, authService, secret } = await setup();
  state.refreshToken = jwt.sign({ userId: state._id, tokenVersion: 0, tokenUse: 'refresh' }, secret, { expiresIn: -1 });
  await assert.rejects(() => authService.refreshTokens(state.refreshToken));
});

test('missing refresh token is rejected', async () => {
  const { authService } = await setup();
  await assert.rejects(() => authService.refreshTokens(null));
});

test('storage failure propagates without issuing a successful response', async () => {
  const { authService, initial, User } = await setup();
  User.findById = async () => { throw new Error('TEST_STORAGE_UNAVAILABLE'); };
  await assert.rejects(() => authService.refreshTokens(initial.refreshToken), /TEST_STORAGE_UNAVAILABLE/);
});

test('storage failure during rotation propagates and preserves the old token', async () => {
  const { state, authService, initial, User } = await setup();
  User.findOneAndUpdate = async () => { throw new Error('TEST_WRITE_UNAVAILABLE'); };
  await assert.rejects(() => authService.refreshTokens(initial.refreshToken), /TEST_WRITE_UNAVAILABLE/);
  assert.equal(state.refreshToken, initial.refreshToken);
});

test('stale token version is rejected even when token matches', async () => {
  const { state, authService, initial } = await setup();
  state.tokenVersion = 1;
  await assert.rejects(() => authService.refreshTokens(initial.refreshToken));
});
