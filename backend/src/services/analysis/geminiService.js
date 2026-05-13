import { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } from "@google/generative-ai";
import logger from '../../utils/logger.js';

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

      this.model = this.genAI.getGenerativeModel({ 
        model: "gemini-1.5-flash-latest",
        safetySettings
      });
      
      logger.info('🤖 [GEMINI] Serviço re-inicializado com sucesso (Safety: OFF).');
    } catch (err) {
      logger.error(`❌ [GEMINI] Erro na inicialização: ${err.message}`);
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
