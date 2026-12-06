export function createOverviewMoversCache(fetchMovers, { now = Date.now, ttlMs = 60_000, retryMs = 30_000 } = {}) {
  let snapshot = { data: [], receivedAt: null };
  let nextAttempt = 0;
  let pending = null;

  return async function getMovers() {
    if (pending) return pending;
    if (now() < nextAttempt) return snapshot;

    pending = (async () => {
      try {
        const data = await fetchMovers();
        if (Array.isArray(data) && data.length > 0) {
          const received = now();
          snapshot = { data, receivedAt: new Date(received).toISOString() };
          nextAttempt = received + ttlMs;
        } else {
          nextAttempt = now() + retryMs;
        }
      } catch {
        nextAttempt = now() + retryMs;
      }
      return snapshot;
    })();
    try {
      return await pending;
    } finally {
      pending = null;
    }
  };
}
