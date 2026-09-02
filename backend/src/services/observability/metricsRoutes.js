import { androsMetrics, parseBoolean } from './metrics.js';
import { adminLimiter } from '../../middlewares/rateLimiter.js';
import { requireAdmin } from '../../middlewares/auth.js';

const DEFAULT_ROUTE = '/internal/metrics';

export function getMetricsRoute(value = process.env.METRICS_ROUTE) {
  const route = String(value || DEFAULT_ROUTE).trim();
  return /^\/internal\/[a-z0-9/_-]+$/i.test(route) ? route : DEFAULT_ROUTE;
}

export function mountMetricsRoute(app, options = {}) {
  const metrics = options.metrics || androsMetrics;
  const requireAdminForMetrics = options.requireAdminForMetrics ?? parseBoolean(process.env.METRICS_REQUIRE_ADMIN, true);
  if (!metrics.enabled || requireAdminForMetrics !== true) return { mounted: false, reason: 'DISABLED_OR_ADMIN_REQUIRED' };

  const route = getMetricsRoute(options.route);
  const limiter = options.limiter || adminLimiter;
  const admin = options.requireAdmin || requireAdmin;
  app.get(route, limiter, admin, async (_req, res) => {
    const body = await metrics.metricsText();
    if (body === null) return res.status(503).json({ success: false, error: 'METRICS_UNAVAILABLE' });
    res.set('Content-Type', metrics.registry.contentType);
    return res.status(200).send(body);
  });
  return { mounted: true, route };
}

export function metricsHttpMiddleware(req, res, next) {
  if (!androsMetrics.enabled || req.path === getMetricsRoute()) return next();
  const startedAt = Date.now();
  res.on('finish', () => {
    const status = Number(res.statusCode || 500);
    androsMetrics.recordHttp({
      operation: `${req.method}:${req.baseUrl || ''}${req.route?.path || req.path}`,
      result: status >= 500 ? 'error' : status === 429 ? 'rate_limited' : status >= 400 ? 'blocked' : 'success',
      durationMs: Date.now() - startedAt
    });
  });
  return next();
}
