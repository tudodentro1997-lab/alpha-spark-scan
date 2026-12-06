import test from 'node:test';
import assert from 'node:assert/strict';
import { OllamaProvider } from '../services/ai/ollamaProvider.js';
import { AIProviderRouter } from '../services/ai/aiProvider.js';
import { GeminiProvider } from '../services/ai/geminiProvider.js';
import { ProviderMetrics } from '../services/observability/providerMetrics.js';

const jsonResponse = (payload, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => payload,
});

test('Ollama gera texto com stream falso e sem keep-alive persistente', async () => {
  const metrics = new ProviderMetrics();
  let request;
  const provider = new OllamaProvider({
    baseUrl: 'http://127.0.0.1:11434',
    model: 'llama3.2:3b',
    fetchImpl: async (url, options) => {
      request = { url, options };
      return jsonResponse({ response: 'Resumo seguro.' });
    },
    metrics,
  });

  const result = await provider.generateText({ prompt: 'Explique o contexto calculado.' });
  const body = JSON.parse(request.options.body);
  assert.equal(result.text, 'Resumo seguro.');
  assert.equal(body.stream, false);
  assert.equal(body.keep_alive, 0);
  assert.equal(body.model, 'llama3.2:3b');
  assert.equal(metrics.snapshot().ollama.success, 1);
});

test('Ollama registra 429 e abre o circuito após falhas repetidas', async () => {
  const metrics = new ProviderMetrics();
  const provider = new OllamaProvider({
    baseUrl: 'http://127.0.0.1:11434',
    model: 'local-test',
    circuitFailureThreshold: 2,
    fetchImpl: async () => jsonResponse({ error: 'rate limited' }, 429),
    metrics,
  });

  await assert.rejects(() => provider.generateText({ prompt: 'a' }), (error) => error.statusCode === 429);
  await assert.rejects(() => provider.generateText({ prompt: 'b' }), (error) => error.statusCode === 429);
  await assert.rejects(() => provider.generateText({ prompt: 'c' }), (error) => error.code === 'OLLAMA_CIRCUIT_OPEN');
  assert.equal(metrics.snapshot().ollama.rateLimited, 2);
});

test('Ollama aplica timeout e rejeita payload sem texto', async () => {
  const timeoutProvider = new OllamaProvider({
    baseUrl: 'http://127.0.0.1:11434',
    model: 'local-test',
    timeoutMs: 15,
    fetchImpl: async () => new Promise(() => {}),
  });
  await assert.rejects(() => timeoutProvider.generateText({ prompt: 'a' }), (error) => error.code === 'OLLAMA_TIMEOUT');

  const invalidProvider = new OllamaProvider({
    baseUrl: 'http://127.0.0.1:11434',
    model: 'local-test',
    fetchImpl: async () => jsonResponse({}),
  });
  await assert.rejects(() => invalidProvider.generateText({ prompt: 'a' }), (error) => error.code === 'OLLAMA_INVALID_PAYLOAD');
});

test('AUTO usa Gemini quando Ollama falha', async () => {
  const metrics = new ProviderMetrics();
  const router = new AIProviderRouter({
    mode: 'auto',
    metrics,
    ollama: { configured: true, generateText: async () => { throw new Error('offline'); } },
    gemini: { configured: true, generateText: async () => ({ text: 'fallback Gemini', provider: 'gemini' }) },
  });
  const result = await router.generateText({ task: 'news_summary', prompt: 'Dados previamente coletados.' });
  assert.equal(result.provider, 'gemini');
  assert.equal(metrics.snapshot().ollama.fallbackUsed, 1);
  assert.equal(metrics.snapshot().gemini.fallbackUsed, 1);
});

test('Gemini offline permanece controlado e a explicacao retorna ao fallback existente', async () => {
  const offlineGemini = new GeminiProvider({ service: { model: null } });
  await assert.rejects(() => offlineGemini.generateText({ prompt: 'x' }), (error) => error.code === 'GEMINI_NOT_CONFIGURED');

  const router = new AIProviderRouter({
    mode: 'ollama',
    ollama: { configured: true, generateText: async () => { throw new Error('offline'); } },
    gemini: { configured: false, generateAnalysis: async () => 'fallback heuristico' },
  });
  assert.equal(await router.generateAnalysis('BTC', { signal: 'LONG' }), 'fallback heuristico');
});

test('tarefas nao autorizadas e prompts grandes sao bloqueados', async () => {
  const router = new AIProviderRouter({
    mode: 'ollama',
    ollama: new OllamaProvider({ baseUrl: 'http://127.0.0.1:11434', model: 'x', maxPromptChars: 5, fetchImpl: async () => jsonResponse({ response: 'ok' }) }),
    gemini: { configured: false },
  });
  await assert.rejects(() => router.generateText({ task: 'signal_generation', prompt: 'a' }), (error) => error.code === 'AI_TASK_NOT_ALLOWED');
  await assert.rejects(() => router.generateText({ task: 'news_summary', prompt: '123456' }), (error) => error.code === 'AI_PROMPT_TOO_LARGE');
});
