import test, { mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import admin from 'firebase-admin';
import jwt from 'jsonwebtoken';
import { initializeFirebaseVerification } from '../config/firebaseInitialization.js';

const sendMail = mock.fn(async () => ({ accepted: ['fixture@example.com'] }));
let transportOptions;
mock.method(nodemailer, 'createTransport', options => { transportOptions = options; return { sendMail }; });
const { authService } = await import('../services/auth/index.js');
const { User } = await import('../models/User.js');
const { saasManager } = await import('../services/saasManager.js');
const { config } = await import('../config/env.js');
const silent = { info() {}, warn() {}, error() {} };
afterEach(() => { mock.restoreAll(); });

test('missing Firebase configuration never permits a development login bypass', async () => {
  const find = mock.method(User, 'findOne', () => { throw new Error('database must not be reached'); });
  await assert.rejects(() => authService.googleLogin('fake', 'fixture@example.com', 'Fixture', null, 'forged-token'), { code: 'AUTH_PROVIDER_UNAVAILABLE' });
  assert.equal(find.mock.callCount(), 0);
});
test('verification-only initialization and invalid configuration fail closed', () => {
  let options;
  const sdk = { apps: [], initializeApp(value) { options = value; }, credential: { cert() { throw new Error('invalid'); } } };
  assert.equal(initializeFirebaseVerification(sdk, {}, silent), false);
  assert.equal(initializeFirebaseVerification(sdk, { FIREBASE_PROJECT_ID: 'audit-fixture' }, silent), true);
  assert.deepEqual(options, { projectId: 'audit-fixture' });
  options = null;
  assert.equal(initializeFirebaseVerification(sdk, { FIREBASE_SERVICE_ACCOUNT: '{broken', FIREBASE_PROJECT_ID: 'audit-fixture' }, silent), false);
  assert.equal(options, null);
});
test('the installed Firebase SDK rejects malformed ID tokens with project-only configuration', async () => {
  admin.initializeApp({ projectId: 'audit-fixture' });
  await assert.rejects(() => authService.googleLogin('fake', 'fixture@example.com', 'Fixture', null, 'not-a-jwt'), /Credenciais/);
});
test('Google identity comes from the verified token and refresh credentials are returned', async () => {
  mock.method(admin.auth(), 'verifyIdToken', async () => ({ uid: 'verified-uid', email: 'verified@example.com', email_verified: true, name: 'Verified' }));
  const user = { _id: '507f1f77bcf86cd799439011', uid: 'verified-uid', email: 'verified@example.com', plano: 'free', async save() {} };
  mock.method(User, 'findOne', async query => { assert.deepEqual(query, { email: 'verified@example.com' }); return user; });
  mock.method(saasManager, 'getOrCreateWallet', async () => ({}));
  mock.method(saasManager, 'getBalance', async () => ({ total: 0 }));
  const r = await authService.googleLogin('forged-uid', 'attacker@example.com', 'Forged', null, 'fixture-token');
  assert.equal(r.user.email, 'verified@example.com');
  assert.equal(r.refreshToken, user.refreshToken);
  assert.equal(r.user.refreshToken, undefined);
  assert.equal(jwt.verify(r.refreshToken, config.jwtSecret).tokenUse, 'refresh');
});
test('unverified Google e-mail is rejected before database access', async () => {
  mock.method(admin.auth(), 'verifyIdToken', async () => ({ uid: 'uid', email: 'fixture@example.com', email_verified: false }));
  const find = mock.method(User, 'findOne', async () => null);
  await assert.rejects(() => authService.googleLogin('uid', 'fixture@example.com', 'Fixture', null, 'fixture'), /Credenciais/);
  assert.equal(find.mock.callCount(), 0);
});
test('new tokens have distinct purposes and unique rotation IDs', () => {
  const u = { _id: '507f1f77bcf86cd799439011', email: 'fixture@example.com' };
  const a = authService.generateTokens(u), b = authService.generateTokens(u);
  assert.notEqual(a.refreshToken, b.refreshToken);
  assert.equal(jwt.verify(a.accessToken, config.jwtSecret).tokenUse, 'access');
  assert.equal(jwt.verify(a.refreshToken, config.jwtSecret).tokenUse, 'refresh');
});
test('database failure during refresh is not rewritten as invalid credentials', async () => {
  const t = authService.generateTokens({ _id: '507f1f77bcf86cd799439011', email: 'fixture@example.com' });
  const error = new Error('database fixture offline');
  mock.method(User, 'findById', async () => { throw error; });
  await assert.rejects(() => authService.refreshTokens(t.refreshToken), err => err === error);
});
test('SMTP is certificate-verified and never reports failed delivery as success', async () => {
  assert.notEqual(transportOptions.tls?.rejectUnauthorized, false);
  assert.equal(transportOptions.socketTimeout, 8000);
  const consoleLog = mock.method(console, 'log', () => {});
  sendMail.mock.mockImplementation(async () => { throw new Error('fixture SMTP failure'); });
  await assert.rejects(() => authService.sendOTPEmail('fixture@example.com', '123456'), /temporariamente/);
  assert.equal(consoleLog.mock.callCount(), 0);
});

test('protected auth reports a database outage as 503, not an invalid session', async () => {
  const { requireAuth, verifyAuthToken } = await import('../middlewares/auth.js');
  const tokens = authService.generateTokens({ _id: '507f1f77bcf86cd799439011', email: 'fixture@example.com' });
  assert.equal(await verifyAuthToken(tokens.refreshToken), null);
  mock.method(User, 'findOne', async () => { throw new Error('fixture database offline'); });
  let status, body;
  const res = { status(value) { status = value; return this; }, json(value) { body = value; return this; } };
  await requireAuth({ headers: { authorization: `Bearer ${tokens.accessToken}` } }, res, () => assert.fail('must not authorize'));
  assert.equal(status, 503);
  assert.doesNotMatch(JSON.stringify(body), /fixture database/);
});

test('an ordinary user cannot authorize an administrative action', async () => {
  const { requireAdmin } = await import('../middlewares/auth.js');
  let status;
  const res = { status(value) { status = value; return this; }, json() { return this; } };
  await requireAdmin({ user: { uid: 'fixture', email: 'ordinary@example.com', isAdmin: true } }, res, () => assert.fail('must not authorize'));
  assert.equal(status, 403);
});
