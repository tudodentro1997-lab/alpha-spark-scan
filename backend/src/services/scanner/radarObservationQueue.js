// Bounded best-effort observer work; never waits on the trading path.
export function createRadarObservationQueue({ maxKeys = 100, onError = () => {} } = {}) {
  const active = new Map();
  const report = code => { try { onError(code); } catch { /* observation failure must not affect the caller */ } };
  function schedule(key, requestStartedAt, operation) {
    if (!key || !Number.isFinite(requestStartedAt) || typeof operation !== 'function') return false;
    const task = { requestStartedAt, operation };
    const state = active.get(key);
    if (state) {
      if (requestStartedAt > state.currentAt && (!state.pending || requestStartedAt > state.pending.requestStartedAt)) state.pending = task;
      return true;
    }
    if (active.size >= maxKeys) { report('CAPACITY'); return false; }
    const current = { currentAt: requestStartedAt, pending: null };
    active.set(key, current);
    void (async () => {
      let next = task;
      while (next) {
        current.currentAt = next.requestStartedAt;
        try { await next.operation(); } catch { report('WRITE_FAILED'); }
        next = current.pending;
        current.pending = null;
      }
      if (active.get(key) === current) active.delete(key);
    })();
    return true;
  }
  return { schedule, size: () => active.size };
}
