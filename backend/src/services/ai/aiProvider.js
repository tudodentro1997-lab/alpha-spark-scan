import logger from '../../utils/logger.js';
import { providerMetrics } from '../observability/providerMetrics.js';
import { GeminiProvider } from './geminiProvider.js';
import { OllamaProvider } from './ollamaProvider.js';

const ALLOWED_TASKS = new Set([
  'fundamental_audit',
  'technical_explanation',
  'news_summary',
  'indicator_explanation',
  'tokenomics_summary',
  'narrative_classification',
]);

const normalizeMode = (value) => ['gemini', 'ollama', 'auto'].includes(String(value || '').toLowerCase())
  ? String(value).toLowerCase()
  : 'gemini';

export class AIProviderRouter {
  constructor({
    mode = process.env.AI_PROVIDER || 'gemini',
    gemini = new GeminiProvider(),
    ollama = new OllamaProvider(),
    metrics = providerMetrics,
  } = {}) {
    this.mode = normalizeMode(mode);
    this.gemini = gemini;
    this.ollama = ollama;
    this.metrics = metrics;
  }

  candidates() {
    if (this.mode === 'ollama') return [this.ollama];
    if (this.mode === 'auto') return [this.ollama, this.gemini].filter((provider) => provider.configured);
    return [this.gemini];
  }

  async generateText({ task, prompt, system = '', format = undefined } = {}) {
    if (!ALLOWED_TASKS.has(task)) {
      const error = new Error(`Tarefa de IA nao autorizada: ${task || 'ausente'}.`);
      error.code = 'AI_TASK_NOT_ALLOWED';
      throw error;
    }
    const candidates = this.candidates();
    if (!candidates.length) {
      const error = new Error('Nenhum provider de IA textual esta configurado.');
      error.code = 'AI_NO_PROVIDER_AVAILABLE';
      throw error;
    }
    let lastError = null;
    for (let index = 0; index < candidates.length; index += 1) {
      const provider = candidates[index];
      try {
        const response = await provider.generateText({ prompt, system, format });
        if (index > 0) this.metrics.recordFallback(response.provider || 'gemini');
        return response;
      } catch (error) {
        lastError = error;
        if (index < candidates.length - 1) {
          this.metrics.recordFallback(provider === this.ollama ? 'ollama' : 'gemini');
          logger.warn(`[AI] Provider ${provider === this.ollama ? 'ollama' : 'gemini'} falhou; tentando fallback: ${error.message}`);
        }
      }
    }
    throw lastError;
  }

  async generateAnalysis(symbol, data) {
    if (this.mode === 'ollama') {
      try {
        return (await this.generateText({
          task: 'technical_explanation',
          prompt: `Ativo: ${symbol}\nDados tecnicos calculados: ${JSON.stringify({
            ticker: data?.ticker?.lastPrice ?? null,
            trend: data?.trend ?? null,
            rsi: data?.rsi ?? null,
            orderBlocks: data?.orderBlocks?.length ?? 0,
            score: data?.score ?? null,
            signal: data?.signal ?? null,
          })}\nExplique de forma curta, sem criar sinais, entradas, stops ou alvos.`,
        })).text;
      } catch (error) {
        logger.warn(`[AI] Ollama indisponivel para explicacao tecnica: ${error.message}`);
        return this.gemini.generateAnalysis(symbol, data);
      }
    }
    if (this.mode === 'auto' && this.ollama.configured) {
      try {
        return (await this.generateText({
          task: 'technical_explanation',
          prompt: `Ativo: ${symbol}\nDados tecnicos calculados: ${JSON.stringify(data)}\nExplique sem alterar qualquer decisao deterministica.`,
        })).text;
      } catch (error) {
        logger.warn(`[AI] Explicacao Ollama indisponivel: ${error.message}`);
      }
    }
    return this.gemini.generateAnalysis(symbol, data);
  }

  analyzeChartScreenshot(args) {
    // Ollama textual nao recebe imagem nesta integração; o contrato visual continua Gemini.
    return this.gemini.analyzeChartScreenshot(args);
  }

  reinit() { return this.gemini.reinit(); }
}

export const aiProvider = new AIProviderRouter();
