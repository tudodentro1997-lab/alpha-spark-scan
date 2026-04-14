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
  return res.status(status).json({
    success: false,
    error: message,
    timestamp: new Date().toISOString()
  });
};
