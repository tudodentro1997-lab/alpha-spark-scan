import logger from '../../utils/logger.js';
import { providerMetrics } from '../observability/providerMetrics.js';

const asPositiveInt = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : fallback;
};

const sanitizePrompt = (value, maxChars) => {
  const text = String(value || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (text.length > maxChars) {
    const error = new Error(`Prompt excede o limite seguro de ${maxChars} caracteres.`);
    error.code = 'AI_PROMPT_TOO_LARGE';
    throw error;
  }
  return text;
};

export class OllamaProvider {
  constructor({
    baseUrl = process.env.OLLAMA_BASE_URL || '',
    model = process.env.OLLAMA_MODEL || '',
    timeoutMs = asPositiveInt(process.env.OLLAMA_TIMEOUT_MS, 8000),
    maxPromptChars = asPositiveInt(process.env.OLLAMA_MAX_PROMPT_CHARS, 24000),
    fetchImpl = globalThis.fetch,
    metrics = providerMetrics,
    circuitFailureThreshold = 3,
    circuitCooldownMs = 30000,
  } = {}) {
    this.baseUrl = String(baseUrl || '').trim().replace(/\/+$/, '');
    this.model = String(model || '').trim();
    this.timeoutMs = timeoutMs;
    this.maxPromptChars = maxPromptChars;
    this.fetchImpl = fetchImpl;
    this.metrics = metrics;
    this.circuitFailureThreshold = circuitFailureThreshold;
    this.circuitCooldownMs = circuitCooldownMs;
    this.consecutiveFailures = 0;
    this.circuitOpenedAt = 0;
    this.healthCache = null;
  }

  get configured() {
    return Boolean(this.baseUrl && this.model && typeof this.fetchImpl === 'function');
  }

  ensureConfigured() {
    if (!this.configured) {
      const error = new Error('Ollama nao configurado; nenhum modelo local sera carregado automaticamente.');
      error.code = 'OLLAMA_NOT_CONFIGURED';
      throw error;
    }
  }

  ensureCircuitClosed() {
    if (this.circuitOpenedAt && Date.now() - this.circuitOpenedAt < this.circuitCooldownMs) {
      const error = new Error('Circuit breaker do Ollama aberto temporariamente.');
      error.code = 'OLLAMA_CIRCUIT_OPEN';
      throw error;
    }
    if (this.circuitOpenedAt) {
      this.circuitOpenedAt = 0;
      this.consecutiveFailures = 0;
    }
  }

  async request(path, body = null) {
    this.ensureConfigured();
    this.ensureCircuitClosed();
    const started = Date.now();
    const controller = new AbortController();
    let timer;
    try {
      const request = this.fetchImpl(`${this.baseUrl}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      });
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          const error = new Error('Ollama excedeu o timeout configurado.');
          error.name = 'AbortError';
          reject(error);
        }, this.timeoutMs);
      });
      const response = await Promise.race([request, timeout]);
      const payload = await response.json();
      const latencyMs = Date.now() - started;
      this.metrics.recordRequest('ollama', { ok: response.ok, latencyMs, statusCode: response.status });
      if (!response.ok) {
        const error = new Error(`Ollama respondeu HTTP ${response.status}.`);
        error.statusCode = response.status;
        throw error;
      }
      this.consecutiveFailures = 0;
      return payload;
    } catch (error) {
      const timedOut = error?.name === 'AbortError';
      if (timedOut) this.metrics.recordRequest('ollama', { latencyMs: Date.now() - started, timeout: true });
      if (!timedOut && !error?.statusCode) this.metrics.recordRequest('ollama', { latencyMs: Date.now() - started });
      this.consecutiveFailures += 1;
      if (this.consecutiveFailures >= this.circuitFailureThreshold) this.circuitOpenedAt = Date.now();
      error.code ||= timedOut ? 'OLLAMA_TIMEOUT' : 'OLLAMA_REQUEST_FAILED';
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async health() {
    if (!this.configured) return { available: false, configured: false };
    if (this.healthCache && Date.now() - this.healthCache.timestamp < 5000) return this.healthCache.data;
    try {
      const data = await this.request('/api/version');
      const result = { available: true, configured: true, version: data?.version || null };
      this.healthCache = { timestamp: Date.now(), data: result };
      return result;
    } catch (error) {
      logger.warn(`[AI] Ollama indisponivel: ${error.message}`);
      const result = { available: false, configured: true, errorCode: error.code };
      this.healthCache = { timestamp: Date.now(), data: result };
      return result;
    }
  }

  async generateText({ prompt, system = '', format = undefined } = {}) {
    const safePrompt = sanitizePrompt(prompt, this.maxPromptChars);
    const safeSystem = system ? sanitizePrompt(system, Math.min(this.maxPromptChars, 6000)) : undefined;
    const payload = await this.request('/api/generate', {
      model: this.model,
      prompt: safePrompt,
      ...(safeSystem ? { system: safeSystem } : {}),
      stream: false,
      keep_alive: 0,
      ...(format ? { format } : {}),
    });
    if (typeof payload?.response !== 'string' || !payload.response.trim()) {
      const error = new Error('Ollama retornou payload sem response textual.');
      error.code = 'OLLAMA_INVALID_PAYLOAD';
      throw error;
    }
    return { text: payload.response.trim(), provider: 'ollama' };
  }
}
