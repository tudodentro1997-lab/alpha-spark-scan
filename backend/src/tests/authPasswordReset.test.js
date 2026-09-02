import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert';
import bcrypt from 'bcryptjs';
import { authService } from '../services/auth/index.js';
import { User } from '../models/User.js';

describe('Auth password reset', () => {
  const originalFindOne = User.findOne;

  afterEach(() => {
    User.findOne = originalFindOne;
  });

  test('resetPassword updates backend password and verifies account for email login', async () => {
    const fakeUser = {
      email: 'user@example.com',
      password: null,
      otpCode: '123456',
      otpExpires: new Date(Date.now() + 60_000),
      isVerified: false,
      refreshToken: 'old-refresh-token',
      tokenVersion: 2,
      saved: false,
      async save() {
        this.saved = true;
      }
    };

    User.findOne = async (query) => {
      assert.deepStrictEqual(query, { email: 'user@example.com' });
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
    User.findOne = async () => ({
      email: 'user@example.com',
      otpCode: '123456',
      otpExpires: new Date(Date.now() - 60_000),
      async save() {
        throw new Error('save should not be called');
      }
    });

    await assert.rejects(
      () => authService.resetPassword('user@example.com', '123456', 'novaSenha123'),
      /recupera/
    );
  });
});
