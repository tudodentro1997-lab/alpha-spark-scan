import { sendError } from '../utils/response.js';
import logger from '../utils/logger.js';

const errorHandler = (err, req, res, next) => {
  logger.error(`${req.method} ${req.url} - ${err.message}`);
  
  if (err.stack) {
    logger.debug(err.stack);
  }

  // Handle specific MongoDB or Validation errors
  if (err.name === 'ValidationError') {
    return sendError(res, err.message, 400);
  }

  if (err.name === 'UnauthorizedError') {
    return sendError(res, 'Token inválido ou expirado', 401);
  }

  return sendError(res, err.message || 'Erro Interno do Servidor', err.status || 500);
};

export default errorHandler;
