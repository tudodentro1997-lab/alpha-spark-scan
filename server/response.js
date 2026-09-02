export function sendSuccess(res, data) {
  res.json({
    success: true,
    data,
    timestamp: new Date().toISOString()
  });
}

export function sendError(res, error, status = 500) {
  res.status(status).json({
    success: false,
    message: error.message || 'Internal error',
    code: error.code || 'INTERNAL_ERROR',
    stack: process.env.NODE_ENV === 'development' ? error.stack : undefined,
    timestamp: new Date().toISOString()
  });
}
