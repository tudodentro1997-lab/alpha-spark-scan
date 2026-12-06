import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert';
import bcrypt from 'bcryptjs';
import { authService } from '../services/auth/index.js';
import { User } from '../models/User.js';

describe('Auth password reset', () => {
  const originalFindOneAndUpdate = User.findOneAndUpdate;

  afterEach(() => {
    User.findOneAndUpdate = originalFindOneAndUpdate;
  });

  test('resetPassword creates a local password for an account that originally had no password', async () => {
    const fakeUser = {
      email: 'user@example.com',
      password: null,
      otpCode: '123456',
      otpExpires: new Date(Date.now() + 60_000),
      otpPurpose: 'recovery',
      isVerified: false,
      refreshToken: 'old-refresh-token',
      tokenVersion: 2,
      saved: false,
      async save() {
        this.saved = true;
      }
    };

    User.findOneAndUpdate = async (query, update) => {
      assert.strictEqual(query.email, 'user@example.com');
      assert.strictEqual(query.otpPurpose, 'recovery');
      assert.strictEqual(query.otpCode, fakeUser.otpCode);
      assert.ok(fakeUser.otpExpires > query.otpExpires.$gt);
      Object.assign(fakeUser, update.$set);
      fakeUser.tokenVersion += update.$inc.tokenVersion;
      fakeUser.saved = true;
      return fakeUser;
    };

    const result = await authService.resetPassword('user@example.com', '123456', 'novaSenha123');

    assert.deepStrictEqual(result, { success: true });
    assert.strictEqual(fakeUser.saved, true);
    assert.strictEqual(fakeUser.isVerified, true);
    assert.strictEqual(fakeUser.otpCode, null);
    assert.strictEqual(fakeUser.otpExpires, null);
    assert.strictEqual(fakeUser.refreshToken, null);
    assert.strictEqual(fakeUser.tokenVersion, 3);
    assert.notStrictEqual(fakeUser.password, null);
    assert.strictEqual(await bcrypt.compare('novaSenha123', fakeUser.password), true);
  });

  test('resetPassword rejects invalid or expired recovery code', async () => {
    User.findOneAndUpdate = async () => null;

    await assert.rejects(
      () => authService.resetPassword('user@example.com', '123456', 'novaSenha123'),
      /recupera/
    );
  });
});
