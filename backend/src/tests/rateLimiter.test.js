import test from 'node:test';
import assert from 'node:assert/strict';
import { isDedicatedAnalysisRoute } from '../middlewares/rateLimiter.js';

test('manual analysis is not counted by the global API limiter', () => {
  assert.equal(
    isDedicatedAnalysisRoute({
      originalUrl: '/api/market/analyze?symbol=BTCUSDT&market=spot',
      baseUrl: '/api',
      path: '/market/analyze',
    }),
    true,
  );
});

test('mounted analysis path is recognized without the /api prefix', () => {
  assert.equal(
    isDedicatedAnalysisRoute({
      path: '/market/analyze',
    }),
    true,
  );
});

test('analysis unlock routes also use only their dedicated limiter', () => {
  assert.equal(
    isDedicatedAnalysisRoute({
      originalUrl: '/api/market/auto-signals/unlock',
    }),
    true,
  );
});

test('ordinary market polling remains protected by the global limiter', () => {
  assert.equal(
    isDedicatedAnalysisRoute({
      originalUrl: '/api/market/auto-signals',
      baseUrl: '/api',
      path: '/market/auto-signals',
    }),
    false,
  );
});
