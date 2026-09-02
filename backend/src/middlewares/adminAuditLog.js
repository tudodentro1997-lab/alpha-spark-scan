import logger from '../utils/logger.js';

/**
 * Função utilitária para recursivamente mascarar chaves sensíveis
 */
function redactSensitive(obj, depth = 0) {
  if (depth > 10) return '[NESTING_LIMIT_REACHED]';
  if (obj === null || obj === undefined) return obj;
  
  if (Array.isArray(obj)) {
    return obj.map(item => redactSensitive(item, depth + 1));
  }
  
  if (typeof obj === 'object') {
    const copy = {};
    const sensitiveKeys = new Set([
      'password', 'newpassword', 'token', 'idtoken', 'refreshtoken', 
      'apikey', 'apisecret', 'secret', 'otpcode', 'code'
    ]);
    
    for (const key of Object.keys(obj)) {
      if (sensitiveKeys.has(key.toLowerCase())) {
        copy[key] = '[REDACTED]';
      } else {
        copy[key] = redactSensitive(obj[key], depth + 1);
      }
    }
    return copy;
  }
  
  return obj;
}

/**
 * Middleware de log de auditoria para ações administrativas.
 * Registra: admin, ação, IP, timestamp e body resumido recursivamente mascarado.
 *
 * Usar APÓS requireAdmin para garantir que req.user já está preenchido.
 */
export function adminAuditLog(req, res, next) {
  const adminEmail = req.user?.email || 'unknown';
  const method = req.method;
  
  // SECURITY: Remove a query string do caminho registrado para evitar vazamentos na URL
  const path = (req.originalUrl || req.url || '').split('?')[0];
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';

  let bodySummary = '{}';
  if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
    try {
      const sanitizedBody = redactSensitive(req.body);
      bodySummary = JSON.stringify(sanitizedBody).slice(0, 500);
    } catch {
      bodySummary = '[unserializable]';
    }
  }

  logger.info(`[ADMIN_AUDIT] ${method} ${path} | admin=${adminEmail} | ip=${ip} | body=${bodySummary}`);

  return next();
}
