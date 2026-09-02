import { geminiService } from '../analysis/geminiService.js';
import { providerMetrics } from '../observability/providerMetrics.js';

const withTimeout = (promise, timeoutMs) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => {
    const error = new Error('Gemini excedeu o timeout configurado.');
    error.code = 'GEMINI_TIMEOUT';
    reject(error);
  }, timeoutMs))
]);

export class GeminiProvider {
  constructor({ service = geminiService, timeoutMs = Number(process.env.AI_GEMINI_TIMEOUT_MS) || 15000, metrics = providerMetrics } = {}) {
    this.service = service;
    this.timeoutMs = timeoutMs;
    this.metrics = metrics;
  }

  get configured() { return Boolean(this.service?.model); }

  async generateText({ prompt } = {}) {
    if (!this.configured) {
      const error = new Error('Gemini nao configurado.');
      error.code = 'GEMINI_NOT_CONFIGURED';
      throw error;
    }
    const started = Date.now();
    try {
      const result = await withTimeout(this.service.model.generateContent(prompt), this.timeoutMs);
      const text = (await result.response).text();
      if (!text?.trim()) throw new Error('Gemini retornou resposta vazia.');
      this.metrics.recordRequest('gemini', { ok: true, latencyMs: Date.now() - started });
      return { text: text.trim(), provider: 'gemini' };
    } catch (error) {
      this.metrics.recordRequest('gemini', { latencyMs: Date.now() - started, timeout: error.code === 'GEMINI_TIMEOUT' });
      throw error;
    }
  }

  async generateAnalysis(symbol, data) {
    const started = Date.now();
    try {
      const text = await withTimeout(this.service.generateAnalysis(symbol, data), this.timeoutMs);
      this.metrics.recordRequest('gemini', { ok: true, latencyMs: Date.now() - started });
      return text;
    } catch (error) {
      this.metrics.recordRequest('gemini', { latencyMs: Date.now() - started, timeout: error.code === 'GEMINI_TIMEOUT' });
      throw error;
    }
  }

  analyzeChartScreenshot(args) { return this.service.analyzeChartScreenshot(args); }
  reinit() { return this.service.reinit(); }
}
