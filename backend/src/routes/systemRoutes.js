import express from 'express';
import { getSystemReadiness } from '../services/systemReadiness.js';
import { requireAdmin } from '../middlewares/auth.js';
import { adminLimiter } from '../middlewares/rateLimiter.js';
import { adminAuditLog } from '../middlewares/adminAuditLog.js';
import { getDevControlStatus, runDevControlAction } from '../services/devControlService.js';
import { providerMetrics } from '../services/observability/providerMetrics.js';

const router = express.Router();

router.get('/ready', (req, res) => {
  const readiness = getSystemReadiness();
  res.status(readiness.ready ? 200 : 503).json({
    success: readiness.ready,
    ...readiness
  });
});

router.get('/health', (req, res) => {
  const readiness = getSystemReadiness();
  res.json({
    success: true,
    status: 'ok',
    ready: readiness.ready,
    uptimeSec: readiness.uptimeSec
  });
});

router.get('/provider-metrics', adminLimiter, requireAdmin, (req, res) => {
  res.json({
    success: true,
    data: providerMetrics.snapshot(),
  });
});

router.get('/dev-control/status', adminLimiter, requireAdmin, adminAuditLog, async (req, res) => {
  const status = await getDevControlStatus();
  res.json({
    success: true,
    data: status
  });
});

router.post('/dev-control/run', adminLimiter, requireAdmin, adminAuditLog, async (req, res) => {
  const action = String(req.body?.action || '').trim();
  const result = await runDevControlAction(action);
  res.status(result.success ? 200 : 400).json(result);
});

export default router;
