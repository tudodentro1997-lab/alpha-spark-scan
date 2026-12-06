import { validateNativeResult } from './snapshot.js';

export function getQuantConfig(env = process.env) {
  const provider = env.ANDROS_INDICATOR_PROVIDER || 'andros';
  if (!['andros', 'shadow', 'talib'].includes(provider)) throw new Error('INVALID_INDICATOR_PROVIDER');
  const port = Number(env.QUANT_PORT || 8092);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('INVALID_QUANT_PORT');
  return { provider, url: `http://127.0.0.1:${port}`, token: env.QUANT_INTERNAL_TOKEN || '',
    timeoutMs: Math.max(100, Math.min(30000, Number(env.QUANT_TIMEOUT_MS) || 3000)) };
}

export function createQuantClient({ fetchImpl = fetch, maxEntries = 32, maxConcurrent = 2, maxPending = 16 } = {}) {
  const cache = new Map();
  const inFlight = new Map();
  const queue = [];
  let active = 0;
  let openUntil = 0;
  const release = () => { active--; const next = queue.shift(); if (next) next(); };
  async function acquire() {
    if (active < maxConcurrent) { active++; return; }
    if (queue.length >= maxPending) throw new Error('QUANT_QUEUE_FULL');
    await new Promise((resolve, reject) => {
      const next = () => { clearTimeout(timer); active++; resolve(); };
      const timer = setTimeout(() => { const i = queue.indexOf(next); if (i >= 0) queue.splice(i, 1); reject(new Error('QUANT_QUEUE_TIMEOUT')); }, 3000);
      queue.push(next);
    });
  }
  async function calculate(envelope, config = getQuantConfig()) {
    if (config.token.length < 32) throw new Error('QUANT_TOKEN_REQUIRED');
    const key = `${config.url}:${envelope.snapshotId}`;
    if (cache.has(key)) { const entry = cache.get(key); cache.delete(key); cache.set(key, entry); return structuredClone(entry); }
    if (inFlight.has(key)) return structuredClone(await inFlight.get(key));
    if (Date.now() < openUntil) throw new Error('QUANT_CIRCUIT_OPEN');
    if (inFlight.size >= maxPending + maxConcurrent) throw new Error('QUANT_QUEUE_FULL');
    const request = (async () => {
      await acquire();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), config.timeoutMs);
      try {
        const response = await fetchImpl(`${config.url}/v1/indicators/batch`, { method: 'POST', redirect: 'error',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${config.token}` },
          body: JSON.stringify({ snapshots: [envelope] }), signal: controller.signal });
        if (!response.ok) throw new Error(`QUANT_HTTP_${response.status}`);
        // A body limit also applies when content-length is absent/chunked.
        let bytes = 0; const chunks = [];
        for await (const chunk of response.body) { bytes += chunk.length; if (bytes > 5_000_000) { controller.abort(); throw new Error('QUANT_RESPONSE_TOO_LARGE'); } chunks.push(Buffer.from(chunk)); }
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (body.version !== 1 || !Array.isArray(body.results) || body.results.length !== 1) throw new Error('QUANT_INVALID_BATCH_RESPONSE');
        const result = validateNativeResult(body.results[0], envelope);
        cache.set(key, result);
        while (cache.size > maxEntries) cache.delete(cache.keys().next().value);
        return result;
      } catch (error) { openUntil = Date.now() + 5000; throw error; }
      finally { clearTimeout(timer); release(); }
    })();
    inFlight.set(key, request);
    try { return structuredClone(await request); } finally { inFlight.delete(key); }
  }
  return { calculate, status: () => ({ active, queued: queue.length, cached: cache.size, pending: inFlight.size, circuitOpen: Date.now() < openUntil }),
    clear: () => cache.clear() };
}

export const quantClient = createQuantClient();
