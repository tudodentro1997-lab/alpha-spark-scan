import test from 'node:test';
import assert from 'node:assert/strict';
import { persistRadarStageObservation, sanitizeRadarStageForRead } from '../services/scanner/radarStageObservation.js';

const entry = { _id: 'r1', opportunityId: 'o1', exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT' };
const identity = { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT' };
const analysis = { opportunityId: 'o1', analysisIdentity: identity, inputDataQuality: { analysisStartedAt: 1000,
  requiredTimeframes: ['15m'], timeframes: { '15m': { lastClosedAt: 1000 } } },
  movementStageObservation: { version: 'movement-stage-observation-v1', stage: 'EXTENDED_TREND', operational: false,
    executionPermission: 'NOT_EVALUATED', technicalConfirmation: 'NOT_EVALUATED', entryCondition: 'WAIT_PULLBACK',
    decisionAt: 1100, snapshotHash: 'a'.repeat(64), identity } };

test('grava fase observacional com CAS de inicio e identidade', async () => {
  let query, update;
  const model = { updateOne: async (q, u) => { query = q; update = u; return { modifiedCount: 1 }; } };
  const result = await persistRadarStageObservation({ entry, analysis, model, asOf: 1200 });
  assert.equal(result.status, 'STORED');
  assert.equal(query.opportunityId, 'o1');
  assert.equal(query.status, 'MONITORING');
  assert.ok(query.$or.some(item => item['stageObservation.requestStartedAt']?.$lt === 1000));
  assert.equal(update.$set.stageObservation.operational, false);
  assert.equal(update.$set.stageObservation.opportunityId, 'o1');
});

test('snapshot ausente vira indisponivel, nao reutiliza diagnostico antigo', async () => {
  let saved;
  const model = { updateOne: async (_, update) => { saved = update.$set.stageObservation; return { modifiedCount: 1 }; } };
  await persistRadarStageObservation({ entry, analysis: { ...analysis, movementStageObservation: null }, model, asOf: 1200 });
  assert.equal(saved.status, 'UNAVAILABLE');
  assert.equal(saved.operational, false);
  assert.equal(saved.stage, null);
});

test('identidade errada, tempo futuro ou permissao operacional nao produzem fase valida', async () => {
  let saved;
  const model = { updateOne: async (_, update) => { saved = update.$set.stageObservation; return { modifiedCount: 1 }; } };
  for (const movementStageObservation of [
    { ...analysis.movementStageObservation, identity: { ...identity, marketType: 'futures' } },
    { ...analysis.movementStageObservation, decisionAt: 1201 },
    { ...analysis.movementStageObservation, operational: true },
    { ...analysis.movementStageObservation, entryCondition: 'APPROVED' },
    { ...analysis.movementStageObservation, technicalConfirmation: 'CONFIRMED' },
    { ...analysis.movementStageObservation, stage: 'MADE_UP' },
  ]) {
    await persistRadarStageObservation({ entry, analysis: { ...analysis, movementStageObservation }, model, asOf: 1200 });
    assert.equal(saved.status, 'UNAVAILABLE');
  }
});

test('analise antiga perde CAS sem alterar registro', async () => {
  const result = await persistRadarStageObservation({ entry, analysis, asOf: 1200,
    model: { updateOne: async () => ({ modifiedCount: 0 }) } });
  assert.equal(result.status, 'SUPERSEDED');
});

test('API oculta fase expirada, legado sem CAS e checkpoint interno', () => {
  const asset = { ...entry, data: { movementStageObservation: { stage: 'STARTED' }, other: 'preserve' },
    movementObservationCheckpoint: { observation: {} }, stageObservation: { ...analysis.movementStageObservation,
      status: 'AVAILABLE', opportunityId: 'o1', validUntil: 1200 } };
  const out = sanitizeRadarStageForRead(asset, 1200);
  assert.equal(out.stageObservation.status, 'UNAVAILABLE');
  assert.equal(out.stageObservation.stage, null);
  assert.equal(out.data.movementStageObservation, undefined);
  assert.equal(out.data.other, 'preserve');
  assert.equal(out.movementObservationCheckpoint, undefined);
  assert.equal(asset.data.movementStageObservation.stage, 'STARTED');
});

test('API apresenta observacao somente com identidade e prazo validos', () => {
  const asset = { ...entry, stageObservation: { ...analysis.movementStageObservation,
    status: 'AVAILABLE', opportunityId: 'o1', validUntil: 1200 } };
  assert.equal(sanitizeRadarStageForRead(asset, 1199).stageObservation.stage, 'EXTENDED_TREND');
  assert.equal(sanitizeRadarStageForRead({ ...asset, symbol: 'ETH/USDT' }, 1199).stageObservation.status, 'UNAVAILABLE');
  assert.equal(sanitizeRadarStageForRead({ ...asset, stageObservation: { ...asset.stageObservation, operational: true } }, 1199).stageObservation.status, 'UNAVAILABLE');
  assert.equal(sanitizeRadarStageForRead({ ...asset, stageObservation: { ...asset.stageObservation, stage: 'MADE_UP' } }, 1199).stageObservation.status, 'UNAVAILABLE');
});
