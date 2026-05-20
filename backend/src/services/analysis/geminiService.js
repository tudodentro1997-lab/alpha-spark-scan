import { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } from "@google/generative-ai";
import logger from '../../utils/logger.js';

const CHART_SCREENSHOT_VERSION = 'chart-screenshot-analysis-v1';
const DEFAULT_GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash';
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const VALID_IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

const clampScore = (value, fallback = 0) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(0, Math.min(100, Math.round(numeric)));
};

const asText = (value, fallback = '') => {
  if (typeof value !== 'string') return fallback;
  const text = value.trim();
  return text || fallback;
};

const asTextList = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value
      .map(item => typeof item === 'string' ? item.trim() : asText(item?.label || item?.text || item?.motivo || item?.reason))
      .filter(Boolean)
      .slice(0, 8);
  }
  if (typeof value === 'string') return value.trim() ? [value.trim()] : [];
  return [];
};

const asChecklist = (value) => {
  if (!Array.isArray(value)) return [];
  return value
    .map(item => ({
      label: asText(item?.label || item?.item || item?.nome, 'Ponto de leitura'),
      status: asText(item?.status || item?.estado || item?.resultado, 'incerto')
    }))
    .filter(item => item.label)
    .slice(0, 8);
};

const parseChartImagePayload = (image) => {
  const input = String(image || '').trim();
  const dataUrlMatch = input.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  const mimeType = dataUrlMatch ? dataUrlMatch[1].toLowerCase() : 'image/png';
  const base64Data = (dataUrlMatch ? dataUrlMatch[2] : input).replace(/\s/g, '');

  if (!VALID_IMAGE_MIME_TYPES.has(mimeType)) {
    const error = new Error('Formato de imagem nao suportado. Use PNG, JPG ou WEBP.');
    error.statusCode = 400;
    throw error;
  }

  if (!base64Data || !/^[A-Za-z0-9+/=]+$/.test(base64Data)) {
    const error = new Error('Imagem invalida. Envie uma captura em base64.');
    error.statusCode = 400;
    throw error;
  }

  const sizeBytes = Buffer.byteLength(base64Data, 'base64');
  if (sizeBytes > MAX_IMAGE_BYTES) {
    const error = new Error('Imagem muito pesada. Envie um print menor, ate 6 MB.');
    error.statusCode = 413;
    throw error;
  }

  return { mimeType, base64Data, sizeBytes };
};

const extractJsonPayload = (text) => {
  const raw = String(text || '').trim();
  if (!raw) return null;

  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw;

  try {
    return JSON.parse(candidate);
  } catch (error) {
    const first = candidate.indexOf('{');
    const last = candidate.lastIndexOf('}');
    if (first >= 0 && last > first) {
      try {
        return JSON.parse(candidate.slice(first, last + 1));
      } catch (nestedError) {
        return null;
      }
    }
    return null;
  }
};

const normalizeChartScreenshotAnalysis = (parsed, meta = {}) => {
  const fallbackWarnings = [
    'Analise feita somente pelo print. Confirme no grafico ao vivo antes de operar.',
    'Se preco, escala ou candles estiverem pouco visiveis, trate os niveis como aproximados.'
  ];

  return {
    version: CHART_SCREENSHOT_VERSION,
    source: meta.source || 'gemini_vision',
    available: meta.available !== false,
    symbol: asText(parsed?.symbol, meta.symbol || 'NAO_INFORMADO'),
    timeframe: asText(parsed?.timeframe, meta.timeframe || '1h'),
    decision: asText(parsed?.decision, 'AGUARDAR').toUpperCase(),
    bias: asText(parsed?.bias, 'NEUTRO').toUpperCase(),
    confidence: clampScore(parsed?.confidence, 0),
    regime: asText(parsed?.regime, 'Contexto indefinido'),
    setup: asText(parsed?.setup, 'Sem setup claro'),
    bestPath: asText(parsed?.bestPath, 'Aguardar confirmacao melhor'),
    entryStyle: asText(parsed?.entryStyle, 'Sem entrada agora'),
    entryZone: parsed?.entryZone ?? null,
    stopLoss: parsed?.stopLoss ?? null,
    takeProfits: Array.isArray(parsed?.takeProfits) ? parsed.takeProfits.slice(0, 4) : [],
    riskReward: parsed?.riskReward ?? null,
    invalidation: asText(parsed?.invalidation, 'Sem invalidacao clara no print'),
    supportResistance: Array.isArray(parsed?.supportResistance) ? parsed.supportResistance.slice(0, 8) : [],
    needsConfirmation: asTextList(parsed?.needsConfirmation),
    warnings: [...new Set([...asTextList(parsed?.warnings), ...fallbackWarnings])].slice(0, 6),
    observations: asTextList(parsed?.observations),
    checklist: asChecklist(parsed?.checklist),
    summary: asText(parsed?.summary, 'Leitura concluida. Use como apoio visual, nao como ordem automatica.'),
    createdAt: new Date().toISOString()
  };
};

const fallbackChartScreenshotAnalysis = (message, meta = {}) => normalizeChartScreenshotAnalysis({
  decision: 'AGUARDAR',
  bias: 'NEUTRO',
  confidence: 0,
  regime: 'Indisponivel',
  setup: 'Analise visual nao executada',
  bestPath: message,
  entryStyle: 'Sem entrada',
  needsConfirmation: ['Repetir analise quando a IA de imagem estiver disponivel'],
  warnings: [message],
  summary: message
}, {
  ...meta,
  source: meta.source || 'fallback',
  available: false
});

/**
 * Serviço de Inteligência Artificial usando Google Gemini
 * Fornece análises narrativas e justificativas institucionais para os trades.
 */
class GeminiService {
  constructor() {
    this.reinit();
  }

  reinit() {
    this.apiKey = process.env.GEMINI_API_KEY;
    if (!this.apiKey) {
      logger.warn('⚠️ [GEMINI] GEMINI_API_KEY não encontrada no ambiente.');
      this.genAI = null;
      this.model = null;
      return;
    }

    try {
      this.genAI = new GoogleGenerativeAI(this.apiKey);
      
      // Configurações de segurança para permitir análise técnica de mercado sem bloqueios
      const safetySettings = [
        { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
        { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
        { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
        { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
      ];

      this.modelName = DEFAULT_GEMINI_MODEL;
      this.model = this.genAI.getGenerativeModel({ 
        model: this.modelName,
        safetySettings
      });
      
      logger.info(`🤖 [GEMINI] Serviço re-inicializado com sucesso (${this.modelName}, Safety: OFF).`);
    } catch (err) {
      logger.error(`❌ [GEMINI] Erro na inicialização: ${err.message}`);
    }
  }

  /**
   * Analisa uma captura de tela de grafico e devolve leitura operacional.
   */
  async analyzeChartScreenshot({ image, symbol = '', timeframe = '1h', notes = '' } = {}) {
    const meta = {
      symbol: symbol || 'NAO_INFORMADO',
      timeframe
    };

    if (!this.model) {
      return fallbackChartScreenshotAnalysis(
        'IA de imagem nao configurada. Configure GEMINI_API_KEY no backend para analisar prints.',
        meta
      );
    }

    const imagePayload = parseChartImagePayload(image);

    try {
      const prompt = `
Voce e um analista tecnico senior de cripto. Analise a captura de tela do grafico enviada pelo usuario.

Contexto informado pelo usuario:
- Ativo: ${symbol || 'nao informado'}
- Timeframe: ${timeframe || 'nao informado'}
- Observacoes: ${notes || 'nenhuma'}

Regras obrigatorias:
1. Responda em portugues do Brasil, simples e direto.
2. Nao invente preco, ativo ou timeframe se nao estiver claro. Use "aproximado" quando necessario.
3. Separe padrao bonito de setup realmente operavel.
4. Candlestick nao e gatilho isolado. Avalie contexto, tendencia, volume, rompimento, reteste e risco.
5. Se o movimento ja estiver esticado, marque isso claramente.
6. Se nao houver entrada boa, a decisao deve ser AGUARDAR ou EVITAR.
7. Nao prometa lucro e nao trate a analise como ordem automatica.
8. Devolva somente JSON valido, sem markdown.

Formato JSON obrigatorio:
{
  "symbol": "BTC/USDT ou NAO_INFORMADO",
  "timeframe": "5m|15m|1h|4h|1d|NAO_INFORMADO",
  "decision": "COMPRAR|VENDER|AGUARDAR|EVITAR",
  "bias": "ALTA|BAIXA|NEUTRO",
  "confidence": 0,
  "regime": "tendencia|reversao|lateralizacao|squeeze|rompimento|fakeout|indefinido",
  "setup": "nome simples do setup ou Sem setup claro",
  "bestPath": "melhor caminho pratico em uma frase",
  "entryStyle": "sem entrada|entrada pequena|entrada moderada|entrada forte|aguardar rompimento|aguardar reteste",
  "entryZone": "zona aproximada de entrada, ou null",
  "stopLoss": "stop tecnico aproximado, ou null",
  "takeProfits": ["TP1 aproximado", "TP2 aproximado"],
  "riskReward": "relacao risco/retorno aproximada, ou null",
  "invalidation": "o que invalida a ideia",
  "supportResistance": ["suporte/resistencia relevante"],
  "needsConfirmation": ["o que falta para entrar com mais seguranca"],
  "warnings": ["alertas importantes"],
  "observations": ["leituras importantes do print"],
  "checklist": [
    { "label": "Tendencia clara", "status": "sim|nao|incerto" },
    { "label": "Volume ajuda", "status": "sim|nao|incerto" },
    { "label": "Reteste visivel", "status": "sim|nao|incerto" }
  ],
  "summary": "resumo curto e brutalmente honesto"
}
`;

      const result = await this.model.generateContent([
        prompt,
        { inlineData: { mimeType: imagePayload.mimeType, data: imagePayload.base64Data } }
      ]);
      const response = await result.response;
      const text = response.text();
      const parsed = extractJsonPayload(text);

      if (!parsed) {
        logger.warn('[GEMINI] Analise de print retornou texto sem JSON valido.');
        return fallbackChartScreenshotAnalysis(
          'A IA nao devolveu uma resposta estruturada. Tente outro print com candles, escala e volume mais visiveis.',
          { ...meta, source: 'gemini_parse_error' }
        );
      }

      return normalizeChartScreenshotAnalysis(parsed, meta);
    } catch (error) {
      logger.error(`[GEMINI] Erro na analise de print: ${error.message}`);
      return fallbackChartScreenshotAnalysis(
        'Analise por print indisponivel no momento. Tente novamente em alguns instantes.',
        { ...meta, source: 'gemini_error' }
      );
    }
  }

  /**
   * Gera uma análise narrativa baseada nos dados técnicos
   */
  async generateAnalysis(symbol, data) {
    if (!this.model) {
      return "IA em modo standby. Configure sua API KEY para análises narrativas.";
    }

    try {
      const prompt = `
        CONTEXTO: Você é um analista sênior de um fundo de hedge especializado em Smart Money Concepts (SMC) e Fluxo de Ordens.
        TAREFA: Analise o ativo ${symbol} e forneça uma justificativa técnica curta para o movimento atual.

        DADOS DO ATIVO:
        - Preço: ${data.ticker?.lastPrice || 'n/a'}
        - Tendência HTF: ${data.trend || 'Neutra'}
        - RSI: ${data.rsi || 'n/a'}
        - Ordem Blocks: ${data.orderBlocks?.length || 0} zonas detectadas.
        - Score de Confiança: ${data.score}/100
        - Viés do Sinal: ${data.signal}

        REGRAS:
        1. Responda em Português do Brasil.
        2. Seja extremamente direto (máximo 3-4 linhas).
        3. Use terminologia SMC (Inducement, Fair Value Gap, Liquidez, Mitigação).
        4. NÃO dê conselhos financeiros. Foque na interpretação técnica do que o Smart Money está fazendo.
        5. Se o sinal for LONG, foque em absorção de venda ou captura de liquidez de fundos. Se for SHORT, em exaustão de compra ou mitigação de supply.

        JUSTIFICATIVA TÉCNICA:
      `;

      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();
      
      return text.trim() || "Análise técnica concluída. Aguardando confirmação de fluxo.";
    } catch (error) {
      logger.error(`[GEMINI] Erro na geração de conteúdo: ${error.message}`);
      if (error.message.includes('API key')) return "Erro: Chave API do Gemini inválida ou expirada.";
      if (error.message.includes('safety')) return "A análise foi bloqueada pelos filtros de segurança do Google. Tente ajustar o setup.";
      return "Análise indisponível no momento devido a instabilidade na API da IA.";
    }
  }
}

export const geminiService = new GeminiService();
