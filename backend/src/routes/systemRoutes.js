import express from 'express';
import { getSystemReadiness } from '../services/systemReadiness.js';
import { requireAdmin } from '../middlewares/auth.js';
import { adminLimiter } from '../middlewares/rateLimiter.js';
import { adminAuditLog } from '../middlewares/adminAuditLog.js';
import { getDevControlStatus, runDevControlAction } from '../services/devControlService.js';
import { providerMetrics } from '../services/observability/providerMetrics.js';
import { getICORefutationReview, submitICORefutationReview } from '../services/analysis/icoSecurityReviewService.js';

const router = express.Router();

// Submission records a request for review only; it never removes a risk alert.
router.post('/ico-security/refutation-requests', adminLimiter, requireAdmin, adminAuditLog, async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  try {
    const data = await submitICORefutationReview(req.body, req.user?.userId);
    return res.status(data.replayed ? 200 : 202).json({ success: true, data });
  } catch (error) {
    const known = ['INVALID_REVIEW', 'INVALID_ACTOR', 'ALERT_NOT_CURRENT', 'IDEMPOTENCY_CONFLICT'].includes(error.code);
    return res.status(known ? error.status : 503).json({ success: false, error: known ? error.code : 'REVIEW_UNAVAILABLE' });
  }
});

router.get('/ico-security/refutation-requests/:requestId', adminLimiter, requireAdmin, adminAuditLog, async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  try {
    return res.json({ success: true, data: await getICORefutationReview(req.params.requestId, req.user?.userId) });
  } catch (error) {
    const known = ['INVALID_REVIEW', 'INVALID_ACTOR', 'REVIEW_NOT_FOUND'].includes(error.code);
    return res.status(known ? error.status : 503).json({ success: false, error: known ? error.code : 'REVIEW_UNAVAILABLE' });
  }
});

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
