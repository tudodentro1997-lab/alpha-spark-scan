import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import { AndrosMetrics } from '../services/observability/metrics.js';
import { mountMetricsRoute } from '../services/observability/metricsRoutes.js';

test('metrics disabled are a no-op', async () => {
  const metrics = new AndrosMetrics({ enabled: false });
  metrics.recordProvider({ provider: 'binance', operation: 'ticker', market: 'spot', result: 'success', durationMs: 1 });
  metrics.recordSignal({ published: true, market: 'spot', mode: 'safe', timeframe: '1h' });
  assert.deepEqual(mountMetricsRoute(express(), { metrics }), { mounted: false, reason: 'DISABLED_OR_ADMIN_REQUIRED' });
  assert.equal(await metrics.metricsText(), null);
});

test('metrics record bounded labels without symbols or secrets', async () => {
  const metrics = new AndrosMetrics({ enabled: true, collectDefaults: false });
  metrics.recordProvider({ provider: 'Binance', operation: 'ticker', market: 'spot', result: 'success', durationMs: 20 });
  metrics.recordScannerCycle({ market: 'spot', mode: 'safe', result: 'success', durationMs: 45, processed: 3, rejectedByReason: { STABLECOIN_BASE_ASSET: 1, BTC_USDT_SECRET: 1 } });
  metrics.recordSignal({ published: false, market: 'spot', mode: 'safe', timeframe: '1h', reasonCode: 'BTC_USDT_SECRET' });
  const output = await metrics.metricsText();
  assert.match(output, /andros_provider_requests_total/);
  assert.match(output, /reason_code="STABLECOIN_BASE_ASSET"/);
  assert.match(output, /reason_code="OTHER"/);
  assert.match(output, /provider="binance"/);
  assert.doesNotMatch(output, /BTC\/USDT|BTC_USDT_SECRET|api[_-]?key/i);
});

test('metrics endpoint is mounted only behind the supplied admin middleware', async () => {
  const metrics = new AndrosMetrics({ enabled: true, collectDefaults: false });
  const app = express();
  const denyAdmin = (_req, res) => res.status(403).json({ error: 'ADMIN_REQUIRED' });
  const mounted = mountMetricsRoute(app, { metrics, route: '/internal/metrics', limiter: (_req, _res, next) => next(), requireAdmin: denyAdmin });
  assert.deepEqual(mounted, { mounted: true, route: '/internal/metrics' });

  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, resolve));
  const { port } = server.address();
  const response = await new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: '/internal/metrics' }, res => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => resolve({ statusCode: res.statusCode, body }));
    }).on('error', reject);
  });
  await new Promise(resolve => server.close(resolve));
  assert.equal(response.statusCode, 403);
  assert.match(response.body, /ADMIN_REQUIRED/);
});
