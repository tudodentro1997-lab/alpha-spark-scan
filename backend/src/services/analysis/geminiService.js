import { GoogleGenerativeAI } from "@google/generative-ai";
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
    this.genAI = this.apiKey ? new GoogleGenerativeAI(this.apiKey) : null;
    this.model = this.genAI ? this.genAI.getGenerativeModel({ model: "gemini-1.5-flash" }) : null;
    
    if (this.apiKey) {
      logger.info('🤖 [GEMINI] Serviço re-inicializado com sucesso.');
    }
  }

  /**
   * Gera uma análise narrativa baseada nos dados técnicos
   */
  async generateAnalysis(symbol, data) {
    if (!this.model) {
      return "IA indisponível. Adicione GEMINI_API_KEY ao seu .env para análises profissionais.";
    }

    try {
      const prompt = `
        Aja como um Trader Institucional Sênior de Criptomoedas.
        Analise o ativo ${symbol} com base nos seguintes dados de Smart Money Concepts (SMC):
        
        - Preço Atual: ${data.ticker.lastPrice}
        - Tendência HTF (4H/1D): ${data.trend || 'Neutra'}
        - RSI (1H): ${data.rsi || 'n/a'}
        - Order Blocks detectados: ${data.orderBlocks?.length || 0}
        - Liquidez pendente: ${data.liquidity || 'n/a'}
        - Score Técnico: ${data.score}/100
        - Sinal sugerido: ${data.signal}
        
        Escreva um parágrafo curto (máximo 4 linhas) explicando o raciocínio institucional para este trade. 
        Seja técnico mas direto. Use termos como 'Inducement', 'Mitigação', 'Desequilíbrio' ou 'Liquidez' se fizer sentido.
        Mantenha o tom profissional e direto ao ponto.
      `;

      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      return response.text();
    } catch (error) {
      logger.error(`[GEMINI] Erro ao gerar análise: ${error.message}`);
      return "Erro ao processar análise de IA. Verifique sua chave API.";
    }
  }
}

export const geminiService = new GeminiService();
