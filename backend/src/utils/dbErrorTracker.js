let lastWriteError = null;

export function setLastDbWriteError(error) {
  console.error('⚠️ [DATABASE WRITE ERROR TRACKED]:', error.message);
  lastWriteError = {
    message: error.message,
    code: error.code,
    name: error.name,
    timestamp: new Date().toISOString()
  };
}

export function getLastDbWriteError() {
  return lastWriteError;
}

export function clearLastDbWriteError() {
  lastWriteError = null;
}
