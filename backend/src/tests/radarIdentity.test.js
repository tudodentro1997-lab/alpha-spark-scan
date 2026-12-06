import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOpportunityId, buildRadarIdentity, buildInitialRadarThesis, recoverDuplicateRadarCreate } from '../services/scanner/radarIdentity.js';
import { buildOfficialRadarDecision } from '../services/scanner/radarDecisionBoundary.js';

test('Spot e Futures possuem identidades distintas para o mesmo simbolo', () => {
  const spot = buildRadarIdentity({ exchange: 'Binance', symbol: 'BTC/USDT', marketType: 'spot' });
  const futures = buildRadarIdentity({ exchange: 'binance', symbol: 'BTC/USDT', marketType: 'futures' });
  assert.notDeepEqual(spot, futures);
});

test('a mesma tese mantem opportunityId estavel e snapshots nao a duplicam', () => {
  const input = { exchange: 'binance', symbol: 'BTC/USDT', marketType: 'spot', direction: 'LONG', route: 'EARLY_EXPANSION', setupType: 'BREAKOUT', keyLevel: 100, detectedAt: '2026-07-14T12:01:00.000Z' };
  assert.equal(buildOpportunityId(input), buildOpportunityId(input));
});

test('shadow LONG nao altera NO_TRADE operacional', () => {
  const decision = buildOfficialRadarDecision({
    rawSignal: 'NO_TRADE', score100: 12, signalStage: 'NO_TRADE',
    nexusAgentsShadow: { final: { finalDirection: 'LONG', finalConfidence: 99, sendToRadar: true } }
  });
  assert.equal(decision.direction, 'NO_TRADE');
  assert.equal(decision.score100, 12);
});

test('criacao simultanea preserva a primeira oportunidade sem gravacao', async () => {
  const identity = buildRadarIdentity({ symbol: 'BTC/USDT', marketType: 'spot' });
  const original = { _id: 'r1', opportunityId: 'original', firstDetectedPrice: 100, firstDetectedAt: new Date('2026-01-01T00:00:00Z') };
  let reads = 0;
  const model = { findOne: async query => { reads++; assert.deepEqual(query, identity); return original; }, updateOne: () => { throw new Error('nao deve atualizar'); } };
  const actual = await recoverDuplicateRadarCreate({ code: 11000 }, identity, model);
  assert.strictEqual(actual, original);
  assert.equal(reads, 1);
  assert.equal(actual.firstDetectedPrice, 100);
  assert.equal(actual.opportunityId, 'original');
});

test('duplicidade de outro indice ou erro diferente nao vira sucesso', async () => {
  const missing = { findOne: async () => null };
  await assert.rejects(recoverDuplicateRadarCreate({ code: 11000 }, {}, missing));
  const error = new Error('database unavailable');
  await assert.rejects(recoverDuplicateRadarCreate(error, {}, missing), e => e === error);
});

test('tese inicial preserva hipotese observacional sem autorizar entrada', () => {
  const thesis = buildInitialRadarThesis({ opportunityId: 'o1', snapshotId: 's1', detectedAt: '2026-01-01T00:00:00Z',
    price: 100, direction: 'LONG', officialDirection: 'NO_TRADE', timeframe: '15m',
    plan: { levels: { entry: 101, stopLoss: 95, takeProfit1: 110, keyLevel: 102, invalidation: 94 } } });
  assert.equal(thesis.direction, 'LONG');
  assert.equal(thesis.directionAuthority, 'OBSERVATION');
  assert.equal(thesis.levels.entry, 101);
  assert.equal(thesis.operational, false);
  assert.equal(thesis.atr, null);
});

test('tese inicial nao transforma nivel ausente ou invalido em zero', () => {
  const thesis = buildInitialRadarThesis({ detectedAt: 'invalid', price: null, direction: 'UNKNOWN', plan: { levels: { entry: '', stopLoss: NaN, takeProfit1: -1, keyLevel: [1] } } });
  assert.equal(thesis.detectedAt, null);
  assert.equal(thesis.price, null);
  assert.equal(thesis.direction, null);
  assert.deepEqual(thesis.levels, { entry: null, stopLoss: null, takeProfit1: null, keyLevel: null, invalidation: null });
});

test('baseline de preco exige candle fechado, identidade e frescor comprovados', () => {
  const identity = { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT' };
  const close = Date.parse('2026-01-01T00:00:00Z');
  const analysis = { analysisPrice: 100, executionTF: '15m', inputDataQuality: { ...identity,
    timeframes: { '15m': { lastClosedAt: close, requestedAt: close, receivedAt: close + 1000, identityValid: true, integritySafe: true, absoluteFresh: true } } } };
  const options = { detectedAt: new Date(close + 2000), price: 100, identity, analysis };
  const good = buildInitialRadarThesis(options);
  assert.equal(good.priceSource, 'CLOSED_ANALYSIS_CANDLE');
  assert.equal(good.priceAsOf, close);
  assert.equal(buildInitialRadarThesis({ ...options, price: 99 }).priceSource, 'UNVERIFIED');
  assert.equal(buildInitialRadarThesis({ ...options, identity: { ...identity, symbol: 'ETH/USDT' } }).priceSource, 'UNVERIFIED');
  assert.equal(buildInitialRadarThesis({ ...options, detectedAt: new Date(close + 20 * 60_000) }).priceSource, 'UNVERIFIED');
  assert.equal(buildInitialRadarThesis({ ...options, analysis: null }).priceSource, 'UNVERIFIED');
});
