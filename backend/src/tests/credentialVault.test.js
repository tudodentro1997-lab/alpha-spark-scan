import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decryptCredential,
  encryptCredential,
  isCredentialVaultConfigured
} from '../utils/credentialVault.js';

test('credential vault encrypts customer keys without retaining plaintext', () => {
  const previousKey = process.env.EXCHANGE_CREDENTIALS_KEY;
  process.env.EXCHANGE_CREDENTIALS_KEY = 'test-master-key-with-more-than-thirty-two-characters';

  try {
    const secret = 'binance-customer-secret-123456789';
    const encrypted = encryptCredential(secret);

    assert.equal(isCredentialVaultConfigured(), true);
    assert.notEqual(encrypted, secret);
    assert.equal(encrypted.includes(secret), false);
    assert.equal(decryptCredential(encrypted), secret);
  } finally {
    if (previousKey === undefined) delete process.env.EXCHANGE_CREDENTIALS_KEY;
    else process.env.EXCHANGE_CREDENTIALS_KEY = previousKey;
  }
});

test('credential vault refuses customer credentials without a dedicated server key', () => {
  const previousKey = process.env.EXCHANGE_CREDENTIALS_KEY;
  const previousFallbackKey = process.env.CREDENTIALS_MASTER_KEY;
  delete process.env.EXCHANGE_CREDENTIALS_KEY;
  delete process.env.CREDENTIALS_MASTER_KEY;

  try {
    assert.equal(isCredentialVaultConfigured(), false);
    assert.throws(
      () => encryptCredential('never-save-unprotected'),
      (error) => error.code === 'CREDENTIAL_VAULT_NOT_CONFIGURED'
    );
  } finally {
    if (previousKey === undefined) delete process.env.EXCHANGE_CREDENTIALS_KEY;
    else process.env.EXCHANGE_CREDENTIALS_KEY = previousKey;
    if (previousFallbackKey === undefined) delete process.env.CREDENTIALS_MASTER_KEY;
    else process.env.CREDENTIALS_MASTER_KEY = previousFallbackKey;
  }
});
