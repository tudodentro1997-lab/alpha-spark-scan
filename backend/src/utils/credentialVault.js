import crypto from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const VERSION = 'v1';
const IV_LENGTH = 12;

function readMasterSecret() {
  const raw = String(
    process.env.EXCHANGE_CREDENTIALS_KEY ||
    process.env.CREDENTIALS_MASTER_KEY ||
    ''
  ).trim();

  if (raw.length < 32) {
    const error = new Error('Cofre de credenciais nao configurado no servidor.');
    error.code = 'CREDENTIAL_VAULT_NOT_CONFIGURED';
    throw error;
  }

  return raw;
}

function buildKey() {
  return crypto.createHash('sha256').update(readMasterSecret()).digest();
}

export function isCredentialVaultConfigured() {
  try {
    readMasterSecret();
    return true;
  } catch {
    return false;
  }
}

export function encryptCredential(value) {
  const plaintext = String(value || '').trim();
  if (!plaintext) {
    throw new Error('Credencial vazia nao pode ser armazenada.');
  }

  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, buildKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    VERSION,
    iv.toString('base64'),
    tag.toString('base64'),
    encrypted.toString('base64')
  ].join(':');
}

export function decryptCredential(payload) {
  const parts = String(payload || '').split(':');
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error('Formato de credencial invalido.');
  }

  const [, ivText, tagText, encryptedText] = parts;
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    buildKey(),
    Buffer.from(ivText, 'base64')
  );
  decipher.setAuthTag(Buffer.from(tagText, 'base64'));

  return Buffer.concat([
    decipher.update(Buffer.from(encryptedText, 'base64')),
    decipher.final()
  ]).toString('utf8');
}
