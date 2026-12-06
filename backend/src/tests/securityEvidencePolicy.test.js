import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateSecurityEvidence } from '../services/analysis/securityEvidencePolicy.js';

describe('security evidence lifecycle', () => {
  const identity = { chainId: '1', contractAddress: '0xabc' };
  const alert = { id: 'honeypot-1', identity, source: 'GoPlus', confirmed: true, observedAt: '2026-11-16T10:00:00.000Z' };
  const now = new Date('2026-11-16T11:00:00.000Z');
  const resolution = { kind: 'REFUTATION', evidenceId: 'review-1', alertId: alert.id, identity, resolvedAt: '2026-11-16T10:30:00.000Z' };
  it('keeps a fresh confirmed alert active', () => assert.equal(evaluateSecurityEvidence({ alert, now }).status, 'ACTIVE'));
  it('expires to unresolved and still blocks', () => assert.deepEqual(evaluateSecurityEvidence({ alert, now, maxAgeMs: 1000 }), { status: 'EXPIRED_UNRESOLVED', blocksPromotion: true, reason: 'REVALIDATION_REQUIRED' }));
  it('does not accept a resolution without a trusted verifier', () => assert.equal(evaluateSecurityEvidence({ alert, now, resolution }).status, 'ACTIVE'));
  it('accepts a matching resolution only when the server verifier confirms it', () => assert.equal(evaluateSecurityEvidence({ alert, now, resolution, verifyResolution: () => true }).status, 'REFUTED'));
  it('rejects a resolution for another chain', () => assert.equal(evaluateSecurityEvidence({ alert, now, resolution: { ...resolution, identity: { ...identity, chainId: '56' } }, verifyResolution: () => true }).status, 'ACTIVE'));
  it('rejects a resolution for another alert', () => assert.equal(evaluateSecurityEvidence({ alert, now, resolution: { ...resolution, alertId: 'other' }, verifyResolution: () => true }).status, 'ACTIVE'));
  it('rejects a resolution from the future', () => assert.equal(evaluateSecurityEvidence({ alert, now, resolution: { ...resolution, resolvedAt: '2026-11-17T10:30:00.000Z' }, verifyResolution: () => true }).status, 'ACTIVE'));
  it('rejects a resolution before the alert', () => assert.equal(evaluateSecurityEvidence({ alert, now, resolution: { ...resolution, resolvedAt: '2026-11-16T09:30:00.000Z' }, verifyResolution: () => true }).status, 'ACTIVE'));
  it('does not accept a refutation without a typed evidence identifier', () => assert.equal(evaluateSecurityEvidence({ alert, now, resolution: { ...resolution, evidenceId: '' }, verifyResolution: () => true }).status, 'ACTIVE'));
  it('reopens a refuted alert when the resolution expires', () => assert.equal(evaluateSecurityEvidence({ alert, now, resolution, maxAgeMs: 1000, verifyResolution: () => true }).status, 'EXPIRED_UNRESOLVED'));
  it('treats missing or future alerts as unknown and blocking', () => {
    assert.equal(evaluateSecurityEvidence({ now }).blocksPromotion, true);
    assert.equal(evaluateSecurityEvidence({ alert: { ...alert, observedAt: '2026-11-17T10:00:00.000Z' }, now }).status, 'UNKNOWN');
  });
  it('fails closed if the verifier throws or returns a promise', () => {
    assert.equal(evaluateSecurityEvidence({ alert, resolution, now, verifyResolution: () => { throw new Error('offline'); } }).status, 'ACTIVE');
    assert.equal(evaluateSecurityEvidence({ alert, resolution, now, verifyResolution: () => Promise.resolve(true) }).status, 'ACTIVE');
  });
});
