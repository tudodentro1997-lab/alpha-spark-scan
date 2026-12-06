import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createPlayPurchaseVault } from '../services/playPurchaseVault.js';

const key = Buffer.alloc(32, 7);
const input = { userId: 'aaaaaaaaaaaaaaaaaaaaaaaa', productId: 'nexus_credits_100', purchaseToken: 'fixture/token?private' };
const claimId = createHash('sha256').update('andros-play-token-v1\0').update(input.purchaseToken).digest('hex');
const vault = () => createPlayPurchaseVault({ activeKeyId: 'v1', keys: { v1: key } });

test('encrypted token survives restart without exposing it in storage', () => {
  const stored = vault().seal(input);
  assert.equal(JSON.stringify(stored).includes(input.purchaseToken), false);
  assert.equal(vault().open({ ...input, claimId, purchaseToken: undefined, envelope: stored }), input.purchaseToken);
});
test('fresh nonce produces different ciphertext for the same purchase', () => {
  assert.notDeepEqual(vault().seal(input), vault().seal(input));
});
test('owner and product are authenticated and cannot be swapped', () => {
  const envelope = vault().seal(input);
  for (const patch of [{ userId: 'bbbbbbbbbbbbbbbbbbbbbbbb' }, { productId: 'nexus_credits_300' }]) {
    assert.throws(() => vault().open({ ...input, claimId, ...patch, envelope }), /PLAY_VAULT_INVALID/);
  }
});
test('corrupt ciphertext, nonce, tag, version and unknown keys are rejected', () => {
  const envelope = vault().seal(input);
  for (const patch of [{ ciphertext: 'AA' }, { iv: 'AA' }, { tag: 'AA' }, { version: 2 }, { keyId: 'missing' }, { extra: true }]) {
    assert.throws(() => vault().open({ ...input, claimId, envelope: { ...envelope, ...patch } }), /PLAY_VAULT_INVALID/);
  }
});
test('old keys decrypt after rotation while new tokens use current key', () => {
  const old = vault().seal(input);
  const rotated = createPlayPurchaseVault({ activeKeyId: 'v2', keys: { v1: key, v2: Buffer.alloc(32, 8) } });
  assert.equal(rotated.open({ ...input, claimId, envelope: old }), input.purchaseToken);
  assert.equal(rotated.seal(input).keyId, 'v2');
  assert.throws(() => createPlayPurchaseVault({ activeKeyId: 'v2', keys: { v2: Buffer.alloc(32, 8) } }).open({ ...input, claimId, envelope: old }), /PLAY_VAULT_INVALID/);
});
test('invalid configuration or requests fail without echoing sensitive input', () => {
  for (const args of [{ activeKeyId: 'v1', keys: { v1: Buffer.alloc(31) } }, { activeKeyId: 'v2', keys: { v1: key } }]) {
    assert.throws(() => createPlayPurchaseVault(args), /PLAY_VAULT_INVALID/);
  }
  for (const patch of [{ userId: 'bad' }, { productId: '../bad' }, { purchaseToken: '' }, { purchaseToken: 'x\nsecret' }, { purchaseToken: 'x'.repeat(4097) }]) {
    assert.throws(() => vault().seal({ ...input, ...patch }), error => error.message === 'PLAY_VAULT_INVALID' && !String(error).includes(input.purchaseToken));
  }
});
test('caller cannot alter copied key material after initialization', () => {
  const mutable = Buffer.alloc(32, 4);
  const first = createPlayPurchaseVault({ activeKeyId: 'v1', keys: { v1: mutable } });
  const sealed = first.seal(input);
  mutable.fill(9);
  assert.equal(first.open({ ...input, claimId, envelope: sealed }), input.purchaseToken);
});
test('cannot substitute another purchase for the same user and product', () => {
  const envelope = vault().seal({ ...input, purchaseToken: 'another-purchase' });
  assert.throws(() => vault().open({ ...input, claimId, envelope }), /PLAY_VAULT_INVALID/);
});
