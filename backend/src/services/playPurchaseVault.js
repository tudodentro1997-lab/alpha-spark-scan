import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { getPlayBillingProduct } from './playBillingCatalog.js';

// Server-only preparation. Keys come from the server's secret manager; callers
// must store envelopes atomically with the claim and never expose them to users.
const invalid = () => Object.assign(new Error('PLAY_VAULT_INVALID'), { code: 'PLAY_VAULT_INVALID' });
const keyIdPattern = /^[a-zA-Z0-9_-]{1,32}$/;
const idPattern = /^[a-f0-9]{24}$/;
const claimPattern = /^[a-f0-9]{64}$/;
const tokenOk = value => typeof value === 'string' && value.length > 0 && value.length <= 4096 &&
  value !== '.' && value !== '..' && !/[\s\x00-\x1f\x7f]/.test(value);
const hashToken = token => createHash('sha256').update('andros-play-token-v1\0').update(token).digest('hex');
const aad = (userId, productId, claimId) => Buffer.from(JSON.stringify(['andros-play-vault-v1', userId, productId, claimId]));

function context(userId, productId, claimId) {
  if (typeof userId !== 'string' || !idPattern.test(userId) || !getPlayBillingProduct(productId) ||
      typeof claimId !== 'string' || !claimPattern.test(claimId)) throw invalid();
}
function bytes(value, min, max) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value) || value.length > Math.ceil(max * 4 / 3)) throw invalid();
  const result = Buffer.from(value, 'base64url');
  if (result.length < min || result.length > max || result.toString('base64url') !== value) throw invalid();
  return result;
}

export function createPlayPurchaseVault({ activeKeyId, keys } = {}) {
  if (typeof activeKeyId !== 'string' || !keyIdPattern.test(activeKeyId) || !keys || typeof keys !== 'object' || Array.isArray(keys)) throw invalid();
  const copied = new Map();
  for (const [id, key] of Object.entries(keys)) {
    if (!keyIdPattern.test(id) || !Buffer.isBuffer(key) || key.length !== 32) throw invalid();
    copied.set(id, Buffer.from(key));
  }
  if (!copied.has(activeKeyId)) throw invalid();
  return Object.freeze({
    seal({ userId, productId, purchaseToken } = {}) {
      try {
        if (!tokenOk(purchaseToken)) throw invalid();
        const claimId = hashToken(purchaseToken);
        context(userId, productId, claimId);
        const iv = randomBytes(12);
        const cipher = createCipheriv('aes-256-gcm', copied.get(activeKeyId), iv);
        cipher.setAAD(aad(userId, productId, claimId));
        const encrypted = Buffer.concat([cipher.update(purchaseToken, 'utf8'), cipher.final()]);
        return { version: 1, keyId: activeKeyId, iv: iv.toString('base64url'), ciphertext: encrypted.toString('base64url'), tag: cipher.getAuthTag().toString('base64url') };
      } catch { throw invalid(); }
    },
    open({ userId, productId, claimId, envelope } = {}) {
      try {
        context(userId, productId, claimId);
        if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope) ||
            Object.keys(envelope).sort().join(',') !== 'ciphertext,iv,keyId,tag,version' || envelope.version !== 1 ||
            typeof envelope.keyId !== 'string' || !copied.has(envelope.keyId)) throw invalid();
        const iv = bytes(envelope.iv, 12, 12);
        const encrypted = bytes(envelope.ciphertext, 1, 16384);
        const tag = bytes(envelope.tag, 16, 16);
        const decipher = createDecipheriv('aes-256-gcm', copied.get(envelope.keyId), iv);
        decipher.setAAD(aad(userId, productId, claimId));
        decipher.setAuthTag(tag);
        const token = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat([decipher.update(encrypted), decipher.final()]));
        if (!tokenOk(token) || hashToken(token) !== claimId) throw invalid();
        return token;
      } catch { throw invalid(); }
    },
  });
}
