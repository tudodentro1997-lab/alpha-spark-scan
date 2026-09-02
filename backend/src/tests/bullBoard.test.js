import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import test from 'node:test';
import { getBullBoardRoute, mountBullBoard, redactBullPayload } from '../services/observability/bullBoard.js';

test('Bull Board is disabled by default and does not initialize a queue', async () => {
  const app = { use() { throw new Error('should not mount'); } };
  const result = await mountBullBoard(app, { enabled: false });
  assert.deepEqual(result, { mounted: false, reason: 'DISABLED' });
});

test('Bull Board only accepts an internal administrative route and redacts data', () => {
  assert.equal(getBullBoardRoute('/not-internal'), '/admin/internal/queues');
  assert.equal(getBullBoardRoute('/admin/internal/queues'), '/admin/internal/queues');
  assert.deepEqual(redactBullPayload({ apiKey: 'secret', tradeId: 'sensitive' }), { redacted: true, reason: 'PAYLOAD_REDACTED' });
});

test('Bull Board stays read-only behind admin middleware and fails closed when Redis setup fails', async () => {
  const app = express();
  const denyAdmin = (_req, res) => res.status(403).json({ error: 'ADMIN_REQUIRED' });
  const queue = { metaValues: { version: 'bullmq:5.77.6' } };
  const mounted = await mountBullBoard(app, {
    enabled: true,
    loadQueue: async () => ({ nexusTradeQueue: queue }),
    limiter: (_req, _res, next) => next(),
    requireAdmin: denyAdmin
  });
  assert.deepEqual(mounted, { mounted: true, route: '/admin/internal/queues' });

  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, resolve));
  const { port } = server.address();
  const response = await new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: '/admin/internal/queues' }, res => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => resolve({ statusCode: res.statusCode, body }));
    }).on('error', reject);
  });
  await new Promise(resolve => server.close(resolve));
  assert.equal(response.statusCode, 403);
  assert.match(response.body, /ADMIN_REQUIRED/);

  const failed = await mountBullBoard(app, { enabled: true, loadQueue: async () => { throw new Error('Redis unavailable'); } });
  assert.deepEqual(failed, { mounted: false, reason: 'INITIALIZATION_FAILED' });
});
