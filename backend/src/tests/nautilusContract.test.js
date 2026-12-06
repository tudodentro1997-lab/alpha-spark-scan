import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNautilusContract, buildNautilusContractFromAutoSignal, contractIdempotencyKey, sha256, validateNautilusContract } from '../services/nautilus/nautilusContractBuilder.js';
import { getNautilusConfig, validateNautilusConfig } from '../services/nautilus/nautilusConfig.js';
import { validNautilusContract } from './fixtures/nautilusContractFixture.js';

test('aceita contrato completo, imutável e idempotente', () => {
  const contract = buildNautilusContract(validNautilusContract());
  assert.equal(Object.isFrozen(contract), true);
  assert.equal(Object.isFrozen(contract.entry), true);
  assert.equal(contractIdempotencyKey(contract), 'sig-1:andros-nautilus-v1');
  assert.equal(sha256({ b: 2, a: 1 }), sha256({ a: 1, b: 2 }));
});

test('rejeita NaN, Infinity, preço negativo, stop/TP invertidos e parciais != 100', () => {
  for (const stopLoss of [Number.NaN, Number.POSITIVE_INFINITY, -1, 102]) assert.equal(validateNautilusContract(validNautilusContract({ stopLoss })).success, false);
  assert.equal(validateNautilusContract(validNautilusContract({ takeProfits: [{ level: 1, price: 94, closePercentage: 100 }] })).success, false);
  assert.equal(validateNautilusContract(validNautilusContract({ takeProfits: [{ level: 1, price: 105, closePercentage: 90 }] })).success, false);
});

test('rejeita WATCHING, blocker, candle futuro, hash inválido e campo extra', () => {
  assert.equal(validateNautilusContract(validNautilusContract({ signalStage: 'WATCHING' })).success, false);
  assert.equal(validateNautilusContract(validNautilusContract({ blockers: ['NO_TRADE'] })).success, false);
  assert.equal(validateNautilusContract(validNautilusContract({ dataSnapshot: { lastClosedCandleTimestamp: '2026-09-02T12:05:00.000Z', dataHash: 'a'.repeat(64), candlesHash: 'b'.repeat(64) } })).success, false);
  assert.equal(validateNautilusContract(validNautilusContract({ dataSnapshot: { lastClosedCandleTimestamp: '2026-09-02T11:59:59.999Z', dataHash: 'bad', candlesHash: 'b'.repeat(64) } })).success, false);
  assert.equal(validateNautilusContract({ ...validNautilusContract(), strategyCode: 'arbitrary code' }).success, false);
});

test('precisão é validada e Futures/execução real ficam fail-closed por configuração', () => {
  assert.equal(validateNautilusContract(validNautilusContract({ entry: { type: 'LIMIT', idealPrice: 100.001, zoneLow: 99, zoneHigh: 101 } })).success, false);
  const config = getNautilusConfig({ NAUTILUS_ENABLED: 'true', NAUTILUS_MODE: 'shadow', NAUTILUS_INTERNAL_TOKEN: 'x', NAUTILUS_SHADOW_ALLOW_FUTURES: 'false', NAUTILUS_LIVE_EXECUTION_ENABLED: 'true' });
  assert.equal(config.allowFutures, false);
  assert.equal(config.liveExecutionEnabled, false);
  assert.equal(validateNautilusConfig(config).valid, false);
  assert.ok(validateNautilusConfig(config).errors.includes('NAUTILUS_LIVE_EXECUTION_FORBIDDEN'));
});

test('adapter exige contrato Auto Signal aprovado e não inventa percentuais', () => {
  assert.throws(() => buildNautilusContractFromAutoSignal({ allowed: false }), /AUTO_SIGNAL_CONTRACT_REQUIRED/);
  const auto = { allowed: true, signal: { symbol: 'BTC/USDT', marketType: 'spot', direction: 'LONG', signalStage: 'EXECUTABLE', timeframe: '5m', setupType: 'PULLBACK', dominantRegime: 'PULLBACK_LONG', score: 80, entry: 100, entryLow: 99, entryHigh: 101, stopLoss: 95, takeProfit1: 105 } };
  assert.throws(() => buildNautilusContractFromAutoSignal(auto, {}), /CLOSE_PERCENTAGES_REQUIRED/);
});
