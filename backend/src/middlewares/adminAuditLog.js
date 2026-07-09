import logger from '../utils/logger.js';

/**
 * Middleware de log de auditoria para ações administrativas.
 * Registra: admin, ação, IP, timestamp e body resumido.
 *
 * Usar APÓS requireAdmin para garantir que req.user já está preenchido.
 */
export function adminAuditLog(req, res, next) {
  const adminEmail = req.user?.email || 'unknown';
  const method = req.method;
  const path = req.originalUrl || req.url;
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';

  // Resumir body sem dados sensíveis
  let bodySummary = '{}';
  if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
    const safeBody = { ...req.body };
    // Remover campos sensíveis do log
    const sensitiveKeys = ['password', 'newPassword', 'token', 'idToken', 'refreshToken', 'apiKey', 'apiSecret', 'secret'];
    for (const key of sensitiveKeys) {
      if (key in safeBody) safeBody[key] = '[REDACTED]';
    }
    try {
      bodySummary = JSON.stringify(safeBody).slice(0, 500);
    } catch {
      bodySummary = '[unserializable]';
    }
  }

  logger.info(`[ADMIN_AUDIT] ${method} ${path} | admin=${adminEmail} | ip=${ip} | body=${bodySummary}`);

  return next();
}
