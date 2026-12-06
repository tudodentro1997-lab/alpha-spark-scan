import test from 'node:test';
import assert from 'node:assert';
import {
  canPublishSignal,
  markSignalPublished,
  resetSignalCooldowns
} from '../services/scanner/signalCooldown.js';

test('canPublishSignal allows stage escalation during cooldown', () => {
  resetSignalCooldowns();

  markSignalPublished({
    symbol: 'ETH/USDT',
    rawSignal: 'LONG',
    confidenceScore: 84,
    signalStage: 'ENTRY'
  });

  const result = canPublishSignal({
    symbol: 'ETH/USDT',
    rawSignal: 'LONG',
    confidenceScore: 85,
    signalStage: 'EXECUTABLE'
  });

  assert.strictEqual(result.allowed, true);
});

test('canPublishSignal still suppresses duplicate executable signals during cooldown', () => {
  resetSignalCooldowns();

  markSignalPublished({
    symbol: 'SOL/USDT',
    rawSignal: 'SHORT',
    confidenceScore: 88,
    signalStage: 'EXECUTABLE'
  });

  const result = canPublishSignal({
    symbol: 'SOL/USDT',
    rawSignal: 'SHORT',
    confidenceScore: 89,
    signalStage: 'EXECUTABLE'
  });

  assert.strictEqual(result.allowed, false);
  assert.match(result.reason, /Cooldown ativo/);
});

test('canPublishSignal keeps 5m and 15m cooldowns independent', () => {
  resetSignalCooldowns();

  markSignalPublished({
    symbol: 'BTC/USDT',
    rawSignal: 'LONG',
    confidenceScore: 82,
    signalStage: 'ENTRY',
    executionTF: '15m'
  });

  const result = canPublishSignal({
    symbol: 'BTC/USDT',
    rawSignal: 'LONG',
    confidenceScore: 82,
    signalStage: 'ENTRY',
    executionTF: '5m'
  });

  assert.strictEqual(result.allowed, true);
});
