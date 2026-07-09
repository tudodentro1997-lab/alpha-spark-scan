import logger from './logger.js';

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
  const message = error instanceof Error ? error.message : error;
  
  // Registrar detalhes reais no log interno
  if (status >= 500) {
    logger.error(`[SERVER_ERROR] ${status} - ${error instanceof Error ? error.stack : message}`);
  }

  // SECURITY: Em produção, esconde a stack trace e a mensagem de erro técnica para erros 500
  const isProduction = process.env.NODE_ENV === 'production';
  const clientMessage = (status >= 500 && isProduction)
    ? 'Ocorreu um erro interno no servidor. Contate o suporte.'
    : message;

  return res.status(status).json({
    success: false,
    error: clientMessage,
    timestamp: new Date().toISOString()
  });
};
