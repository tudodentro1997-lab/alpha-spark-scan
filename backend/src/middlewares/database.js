import { createDatabaseUnavailableError, isDatabaseReady } from '../config/db.js';
import { sendError } from '../utils/response.js';

export function requireDatabase(req, res, next) {
  if (isDatabaseReady()) return next();

  return sendError(res, createDatabaseUnavailableError(), 503);
}
