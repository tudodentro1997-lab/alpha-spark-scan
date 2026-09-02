import test from 'node:test';
import assert from 'node:assert/strict';
import { createSharedLoader, loadManualSharedEnrichments, runWithTimeout } from '../services/manualAnalysisPipeline.js';

test('manual analysis shares one in-flight market data request', async () => {
  let calls = 0;
  const load = createSharedLoader(async () => {
    calls += 1;
    await new Promise(resolve => setTimeout(resolve, 10));
    return { bids: [], asks: [] };
  });

  const [first, second, third] = await Promise.all([load(), load(), load()]);
  assert.equal(calls, 1);
  assert.equal(first, second);
  assert.equal(second, third);
});

test('manual analysis loads each shared enrichment only once', async () => {
  const calls = { backtest: 0, sentiment: 0, fundamentals: 0 };
  const result = await loadManualSharedEnrichments({
    loadBacktest: async () => {
      calls.backtest += 1;
      return { available: true };
    },
    loadSentiment: async () => {
      calls.sentiment += 1;
      return { score: 55 };
    },
    loadFundamentals: async () => {
      calls.fundamentals += 1;
      return { token: 'BTC' };
    }
  });

  assert.deepEqual(calls, { backtest: 1, sentiment: 1, fundamentals: 1 });
  assert.deepEqual(result.warnings, []);
  assert.equal(result.backtestStats.available, true);
  assert.equal(result.socialSentiment.score, 55);
  assert.equal(result.fundamentals.token, 'BTC');
});

test('manual analysis does not wait indefinitely for optional enrichment', async () => {
  const startedAt = Date.now();
  const result = await loadManualSharedEnrichments({
    loadBacktest: async () => ({ available: false }),
    loadSentiment: async () => new Promise(() => {}),
    loadFundamentals: async () => ({ token: 'ETH' }),
    timeoutMs: 25
  });

  assert.equal(result.socialSentiment, null);
  assert.equal(result.fundamentals.token, 'ETH');
  assert.equal(result.warnings.some(item => item.includes('sentiment timed out')), true);
  assert.equal(Date.now() - startedAt < 500, true);
});

test('runWithTimeout returns successful task result', async () => {
  const result = await runWithTimeout(async () => 'ok', { timeoutMs: 25, label: 'fast' });
  assert.equal(result, 'ok');
});
