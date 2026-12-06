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

  // Erros internos nunca devem expor detalhes do servidor, inclusive em ambientes de desenvolvimento acessíveis por túnel.
  const isServerError = status >= 500;
  const clientMessage = isServerError
    ? 'Ocorreu um erro temporário. Tente novamente em instantes.'
    : message;

  const clientCode = isServerError ? 'INTERNAL_SERVER_ERROR' : code;

  return res.status(status).json({
    success: false,
    code: clientCode,
    message: clientMessage,
    error: clientMessage, // Retrocompatibilidade com frontend antigo
    details: isServerError ? null : (details || null),
    timestamp: new Date().toISOString()
  });
};
