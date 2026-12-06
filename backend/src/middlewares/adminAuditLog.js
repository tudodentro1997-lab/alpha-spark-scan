import logger from '../utils/logger.js';

const BOOLEAN_FIELDS = ['active', 'enabled', 'autoManage', 'isTestMode'];
const NUMBER_FIELDS = ['riskPerTrade', 'riskPerTradePct', 'maxDailyLossPct', 'maxConcurrentTrades'];
const ENUM_FIELDS = { mode: ['TEST', 'REAL', 'PAPER', 'safe', 'aggressive'],
  market: ['spot', 'futures', 'forex', 'stock', 'commodity'], action: ['build', 'dev-all', 'ngrok'],
  tradingProfile: ['CONSERVATIVE', 'MODERATE', 'OPPORTUNITY'] };

export function summarizeAdminAction(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return {};
  const summary = {};
  for (const field of BOOLEAN_FIELDS) if (typeof body[field] === 'boolean') summary[field] = body[field];
  for (const field of NUMBER_FIELDS) if (typeof body[field] === 'number' && Number.isFinite(body[field])) summary[field] = body[field];
  for (const [field, allowed] of Object.entries(ENUM_FIELDS)) if (allowed.includes(body[field])) summary[field] = body[field];
  summary.omittedFieldCount = Math.max(0, Object.keys(body).length - Object.keys(summary).length);
  return summary;
}

/**
 * Middleware de log de auditoria para ações administrativas.
 * Registra identidade local e somente metadados operacionais permitidos.
 *
 * Usar APÓS requireAdmin para garantir que req.user já está preenchido.
 */
export function adminAuditLog(req, res, next) {
  const actor = req.user?.userId || 'authenticated-admin';
  const method = req.method;
  
  // Route templates exclude client-controlled path and query values.
  const path = `${req.baseUrl || ''}${typeof req.route?.path === 'string' ? req.route.path : ''}` || '[admin-route]';

  let bodySummary = '{}';
  if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
    try {
      const sanitizedBody = summarizeAdminAction(req.body);
      bodySummary = JSON.stringify(sanitizedBody).slice(0, 500);
    } catch {
      bodySummary = '[unserializable]';
    }
  }

  logger.info(`[ADMIN_AUDIT] ${method} ${path} | actor=${actor} | body=${bodySummary}`);

  return next();
}
