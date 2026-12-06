import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getAutoSignalExecutableContracts } from '../services/autoSignalFeedService.js';

const validAutoSignal = {
  symbol: 'EPIC/USDT',
  marketType: 'futures',
  rawSignal: 'LONG',
  signalStage: 'ENTRY',
  isExecutable: true,
  confidenceScore: 72,
  score: 72,
  entryPrice: 2.1,
  stopLoss: 1.98,
  takeProfit1: 2.34,
  takeProfit2: 2.52,
  takeProfit3: 2.76,
  setupType: 'PULLBACK_CONTINUATION',
  timeframe: '15m',
  riskReward: '1:2.0',
};

describe('scanner auto signal execution selection', () => {
  it('libera para o Nexus um Sinal Automatico valido mesmo abaixo do antigo corte elite', () => {
    const result = getAutoSignalExecutableContracts([validAutoSignal], 'futures', '2026-07-03T12:00:00.000Z');

    assert.equal(result.contracts.length, 1);
    assert.equal(result.blocked.length, 0);
    assert.equal(result.contracts[0].signal.symbol, 'EPIC/USDT');
    assert.equal(result.contracts[0].signal.strictSignalPlan, true);
    assert.equal(result.contracts[0].signal.executionContract.source, 'auto_signal_feed');
    assert.equal(result.contracts[0].signal.rawSignal, 'LONG');
  });

  it('mantem setup em observacao fora da execucao automatica', () => {
    const result = getAutoSignalExecutableContracts([
      { ...validAutoSignal, signalStage: 'SETUP' },
    ], 'futures', '2026-07-03T12:00:00.000Z');

    assert.equal(result.contracts.length, 0);
    assert.equal(result.blocked.length, 1);
    assert.equal(result.blocked[0].contract.reason, 'AUTO_SIGNAL_NOT_ENTRY_READY');
  });

  it('deduplica por ativo e direcao mantendo o maior score', () => {
    const lowerScore = { ...validAutoSignal, confidenceScore: 72, entryPrice: 2.1, timeframe: '15m' };
    const higherScore = { ...validAutoSignal, confidenceScore: 81, entryPrice: 2.12, timeframe: '5m' };
    const result = getAutoSignalExecutableContracts([lowerScore, higherScore], 'futures', '2026-07-03T12:00:00.000Z');

    assert.equal(result.contracts.length, 1);
    assert.equal(result.contracts[0].signal.confidenceScore, 81);
    assert.equal(result.contracts[0].signal.entryPrice, 2.12);
    assert.equal(result.contracts[0].signal.executionTF || result.contracts[0].signal.timeframe, '5m');
  });

  it('prefere o gatilho FAST_5M ao contrato estrutural 15m do mesmo ativo', () => {
    const structural = { ...validAutoSignal, confidenceScore: 84, autoscanRoute: 'STRUCTURAL_15M', timeframe: '15m' };
    const fast = {
      ...validAutoSignal,
      confidenceScore: 72,
      autoscanRoute: 'FAST_5M',
      timeframe: '5m',
      executionMode: 'SCOUT',
      scoutReady: true
    };
    const result = getAutoSignalExecutableContracts([structural, fast], 'futures', '2026-07-03T12:00:00.000Z');

    assert.equal(result.contracts.length, 1);
    assert.equal(result.contracts[0].signal.autoscanRoute, 'FAST_5M');
    assert.equal(result.contracts[0].signal.executionMode, 'SCOUT');
  });
});
