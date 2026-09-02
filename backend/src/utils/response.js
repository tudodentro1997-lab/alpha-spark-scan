import logger from './logger.js';
import { isDatabaseError } from '../config/db.js';

/**
 * Standardized response helpers 
 */

export const sendSuccess = (res, data, status = 200) => {
  return res.status(status).json({
    success: true,
    data,
    timestamp: new Date().toISOString()
  });
};

export const sendError = (res, error, status = 500) => {
  if (isDatabaseError(error)) {
    logger.warn(`[DATABASE_UNAVAILABLE] ${error?.message || 'Banco de dados indisponível.'}`);
    return res.status(503).json({
      success: false,
      code: 'DATABASE_UNAVAILABLE',
      message: 'Serviço temporariamente indisponível. Tente novamente em instantes.',
      error: 'Serviço temporariamente indisponível. Tente novamente em instantes.',
      details: null,
      timestamp: new Date().toISOString()
    });
  }

  let message = '';
  let code = 'INTERNAL_SERVER_ERROR';
  let details = null;

  if (error instanceof Error) {
    message = error.message;
    if (error.code) {
      code = error.code;
    } else {
      code = error.name === 'ValidationError' ? 'VALIDATION_ERROR' : (error.name === 'UnauthorizedError' ? 'AUTH_REQUIRED' : 'INTERNAL_SERVER_ERROR');
    }
    if (error.details) details = error.details;
  } else if (typeof error === 'object' && error !== null) {
    message = error.message || error.error || 'Erro operacional';
    code = error.code || 'OPERATIONAL_ERROR';
    details = error.details || null;
  } else {
    message = String(error);
    code = status === 401 ? 'AUTH_REQUIRED' : (status === 403 ? 'FORBIDDEN' : (status === 404 ? 'NOT_FOUND' : 'OPERATIONAL_ERROR'));
  }
  
  // Registrar detalhes reais no log interno
  if (status >= 500) {
    logger.error(`[SERVER_ERROR] ${status} - ${error instanceof Error ? error.stack : message}`);
  }

  // SECURITY: Em produção, esconde a stack trace e a mensagem de erro técnica para erros 500
  const isProduction = process.env.NODE_ENV === 'production';
  const clientMessage = (status >= 500 && isProduction)
    ? 'Ocorreu um erro interno no servidor. Contate o suporte.'
    : message;

  const clientCode = (status >= 500 && isProduction)
    ? 'INTERNAL_SERVER_ERROR'
    : code;

  return res.status(status).json({
    success: false,
    code: clientCode,
    message: clientMessage,
    error: clientMessage, // Retrocompatibilidade com frontend antigo
    details: details || null,
    timestamp: new Date().toISOString()
  });
};
