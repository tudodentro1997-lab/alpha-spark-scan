import test from 'node:test';
import assert from 'node:assert';
import { classifyTradeContext } from '../services/analysis/tradeContextClassifier.js';

test('classifies short inside downtrend as pullback/continuation, not reversal', () => {
  const context = classifyTradeContext({
    signal: 'SHORT',
    reason: 'REVERSAL_SHORT',
    setupType: 'REVERSAL',
    marketRegime: { dominantRegime: 'TREND', action: 'SHORT_CONTINUATION' },
    stages: {
      stage1: { trend: 'bearish', phase: 'pullback', bos: true, choch: false },
      stage1_4h: { trend: 'bearish' },
      stage1_1d: { trend: 'bearish' },
      stage2: { sweeps: [] }
    }
  });

  assert.strictEqual(context.tradeType, 'PULLBACK_SHORT');
  assert.strictEqual(context.managementProfile, 'trend_continuation');
  assert.strictEqual(context.correctedFrom, 'REVERSAL_SHORT');
  assert.ok(context.invalidatesIf.some(item => /lower high/i.test(item)));
});

test('classifies short after uptrend with sweep and choch as true reversal', () => {
  const context = classifyTradeContext({
    signal: 'SHORT',
    reason: 'REVERSAL_SHORT',
    setupType: 'REVERSAL',
    marketRegime: {
      dominantRegime: 'REVERSAL',
      action: 'SHORT_REVERSAL',
      modules: {
        reversal: {
          filters: [
            { name: 'liquidity_sweep', passed: true },
            { name: 'choch', passed: true }
          ]
        }
      }
    },
    stages: {
      stage1: { trend: 'bullish', phase: 'reversal_warning', bos: false, choch: true },
      stage1_4h: { trend: 'bullish' },
      stage1_1d: { trend: 'bullish' },
      stage2: { sweeps: [{ type: 'BEARISH_SWEEP' }] }
    }
  });

  assert.strictEqual(context.tradeType, 'REVERSAL_SHORT');
  assert.strictEqual(context.managementProfile, 'reversal');
  assert.strictEqual(context.requiresFastResponse, true);
});

test('classifies downtrend recovery as reversal long', () => {
  const context = classifyTradeContext({
    signal: 'LONG',
    reason: 'REVERSAL_LONG',
    setupType: 'REVERSAL',
    marketRegime: { dominantRegime: 'REVERSAL', action: 'LONG_REVERSAL' },
    stages: {
      stage1: { trend: 'bearish', phase: 'reversal_warning', bos: false, choch: true },
      stage1_4h: { trend: 'bearish' },
      stage1_1d: { trend: 'bearish' },
      stage2: { sweeps: [{ type: 'BULLISH_SWEEP' }] }
    }
  });

  assert.strictEqual(context.tradeType, 'REVERSAL_LONG');
  assert.strictEqual(context.marketContext, 'DOWNTREND');
});
