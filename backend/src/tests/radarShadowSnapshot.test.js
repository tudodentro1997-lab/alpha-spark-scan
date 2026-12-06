import test from 'node:test';
import assert from 'node:assert/strict';
import { refreshRadarShadowSnapshot } from '../services/scanner/radarShadowSnapshot.js';

test('nova analise substitui parecer anterior sem mudar os demais dados', () => {
  const old = { nexusAgentsShadow: { final: { finalStatus: 'WAIT_CONFIRMATION' } }, marketType: 'spot' };
  const current = { nexusAgentsShadow: { final: { finalStatus: 'SETUP' } } };
  const result = refreshRadarShadowSnapshot(old, current);
  assert.equal(result.nexusAgentsShadow.final.finalStatus, 'SETUP');
  assert.equal(result.marketType, 'spot');
  assert.equal(old.nexusAgentsShadow.final.finalStatus, 'WAIT_CONFIRMATION');
});

test('ausencia ou erro nao reutiliza parecer anterior', () => {
  const old = { nexusAgentsShadow: { final: { finalStatus: 'WAIT_CONFIRMATION' } } };
  assert.equal(refreshRadarShadowSnapshot(old, {}).nexusAgentsShadow, null);
  assert.equal(refreshRadarShadowSnapshot(old, { nexusAgentsShadow: null }).nexusAgentsShadow, null);
  assert.deepEqual(refreshRadarShadowSnapshot(old, { nexusAgentsShadow: { error: 'unavailable' } }).nexusAgentsShadow, { error: 'unavailable' });
});

test('observacao de fase e vinculada a oportunidade e snapshot, sem permissao', () => {
  const identity = { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT' };
  const observation = { version: 'movement-stage-observation-v1', stage: 'EXTENDED_TREND', operational: false,
    executionPermission: 'NOT_EVALUATED', decisionAt: 1800000000000, snapshotHash: 'a'.repeat(64), identity };
  const result = refreshRadarShadowSnapshot({}, { opportunityId: 'op-1', analysisIdentity: identity, movementStageObservation: observation });
  assert.equal(result.movementStageObservation.opportunityId, 'op-1');
  assert.equal(result.movementStageObservation.snapshotHash, observation.snapshotHash);
  assert.equal(result.movementStageObservation.operational, false);
});

test('observacao velha, invalida ou com identidade divergente nao e preservada', () => {
  const identity = { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT' };
  const observation = { version: 'movement-stage-observation-v1', stage: 'EXTENDED_TREND', operational: false,
    executionPermission: 'NOT_EVALUATED', decisionAt: 1800000000000, snapshotHash: 'a'.repeat(64), identity };
  const old = { movementStageObservation: { stage: 'STARTED' } };
  assert.equal(refreshRadarShadowSnapshot(old, {}).movementStageObservation, null);
  assert.equal(refreshRadarShadowSnapshot(old, { opportunityId: 'op-1', analysisIdentity: { ...identity, marketType: 'futures' }, movementStageObservation: observation }).movementStageObservation, null);
  assert.equal(refreshRadarShadowSnapshot(old, { opportunityId: 'op-1', analysisIdentity: identity, movementStageObservation: { ...observation, operational: true } }).movementStageObservation, null);
});
