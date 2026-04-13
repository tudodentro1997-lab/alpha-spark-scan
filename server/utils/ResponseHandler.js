/**
 * API RESPONSE HELPERS (Standardized Format)
 */

export const sendSuccess = (res, data, statusCode = 200) => {
    if (data && typeof data === 'object' && !Array.isArray(data)) {
        return res.status(statusCode).json({
            success: true,
            ...data
        });
    }
    res.status(statusCode).json(data);
  };


  
  export const sendError = (res, error, statusCode = 500) => {
    const message = error.message || 'Internal Server Error';
    console.error(`❌ [API ERROR] ${new Date().toLocaleTimeString()} - ${message}`);
    
    // Detailed logging for stack trace if it exists
    if (error.stack) {
      // In a real production environment, you might use a logging service here
      // console.error(error.stack);
    }
    
    res.status(statusCode).json({
      success: false,
      message,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  };
