import { type CryptoAsset } from "./crypto-data";

/**
 * Advanced AI Simulation Engine (Alpha Oracle V2)
 * Focused on "Human-like" responses, trader jargon, and deep contextual reasoning.
 */

const TRADER_PERSONAS = {
  EXPERT: "Estrategista Alpha",
  ANALYTICAL: "Quant Analyzer",
  SKEPTICAL: "Risk Manager"
};

const GREETINGS = [
  "Fala, mestre! Analisei aqui o cenário e a coisa tá interessante.",
  "Opa, tudo certo? Dei uma olhada profunda no book e nos gráficos aqui.",
  "Fala, trader! O motor Alpha terminou a varredura. Vamos ao que interessa.",
  "Salve! Análise técnica na tela. O cenário mudou um pouco nos últimos minutos."
];

const FILLERS = [
  "Sinceramente,", "Sendo bem direto com você,", "Olha, para falar a verdade,", 
  "Pelo que eu estou vendo aqui nas entrelinhas,", "Se a gente observar com calma,"
];

export async function simulateAIResponse(message: string, asset: CryptoAsset): Promise<string> {
  // Simular delay de processamento variável
  await new Promise(resolve => setTimeout(resolve, 1000 + Math.random() * 2500));

  const lowerMsg = message.toLowerCase();
  const greeting = GREETINGS[Math.floor(Math.random() * GREETINGS.length)];
  const filler = FILLERS[Math.floor(Math.random() * FILLERS.length)];

  // Helper function to extract specific analysis parts
  const getContext = () => {
    const da = asset.detailedAnalysis;
    const signal = asset.signal === "Long" ? "compra (Long)" : asset.signal === "Short" ? "venda (Short)" : "aguardar";
    return { da, signal };
  };

  const { da, signal } = getContext();

  // 1. Core Logic: "Por que entrar?" / Contextual Analysis
  if (lowerMsg.includes("por que") || lowerMsg.includes("motivo") || lowerMsg.includes("razão")) {
    let response = `${greeting} ${filler} o sinal de **${signal}** em **${asset.symbol}** não veio do nada.\n\n`;
    
    if (da) {
      response += `**Raciocínio Principal:** ${da.movementReasoning}\n\n`;
      response += `**O que o preço precisa fazer agora:**\n`;
      if (asset.signal === "Long") response += `• ${da.bullishConditions}\n`;
      else if (asset.signal === "Short") response += `• ${da.bearishConditions}\n`;
      else response += `• ${da.continuationConditions}\n`;
    } else {
      response += `O motor detectou uma confluência entre o RSI (${asset.rsi.toFixed(1)}) e o MACD (${asset.macdSignal}). A estrutura de ${asset.marketScenario.trend} está bem desenhada no H1.`;
    }

    return response;
  }

  // 2. Statistical Confidence & Backtest
  if (lowerMsg.includes("confiável") || lowerMsg.includes("assertividade") || lowerMsg.includes("chance")) {
    const stats = asset.backtestStats;
    let response = `${greeting} Cara, em trading nada é 100%, mas os números estão do nosso lado.\n\n`;
    
    if (stats) {
      response += `Nos últimos **${stats.period}**, essa mesma estratégia teve uma taxa de acerto de **${stats.winRate}%** em sinais similares.\n`;
      response += `Para sinais de alta confiança (Alpha Elite), essa taxa sobe para **${stats.alphaEliteWinRate}%**. `;
      response += `Ou seja, estatisticamente, é uma operação com EV (Valor Esperado) bem positivo.`;
    } else {
      response += `A confiança do algoritmo está em **${asset.confidenceScore}%**. É um setup sólido, mas como sempre, o stop é o seu melhor amigo.`;
    }

    return response;
  }

  // 3. Social Sentiment & Confluence
  if (lowerMsg.includes("sentimento") || lowerMsg.includes("twitter") || lowerMsg.includes("rede social") || lowerMsg.includes("falam")) {
    const sent = asset.socialSentiment;
    let response = `${greeting} O gráfico é o rei, mas o "buzz" social ajuda a empurrar o preço.\n\n`;

    if (sent) {
      response += `O sentimento agora está **${sent.label}** (${sent.score}/100). `;
      response += `Nas últimas 24h, tivemos cerca de **${sent.mentions24h.toLocaleString()} menções** relevantes. `;
      response += `As palavras que mais estão circulando são: *${sent.topKeywords.join(", ")}*.\n\n`;
      response += `**Veredito Social:** ${sent.confluence === 'Alta' ? 'Temos uma confluência forte com o gráfico. O varejo e os influencers estão alinhados com o movimento técnico.' : 'O social está meio morno, o movimento parece ser puramente técnico/institucional.'}`;
    } else {
      response += `O sentimento geral do mercado está em ${asset.socialSentiment?.label || 'Neutro'}. Nada que invalide a nossa tese técnica por enquanto.`;
    }

    return response;
  }

  // 4. Price Targets & Strategy
  if (lowerMsg.includes("alvo") || lowerMsg.includes("onde sair") || lowerMsg.includes("stop") || lowerMsg.includes("lucro")) {
    let response = `${greeting} Gerenciamento de risco é o que diferencia o trader do apostador.\n\n`;
    
    if (da) {
      response += `**A estratégia é a seguinte:** ${da.targetExplanation}\n\n`;
    }

    response += `🎯 **Alvos:**\n• TP1: ${asset.takeProfit1 ? `$${asset.takeProfit1.toFixed(currentPriceToDecimals(asset.price))}` : "Calculando..."}\n`;
    if (asset.takeProfit2) response += `• TP2: $${asset.takeProfit2.toFixed(currentPriceToDecimals(asset.price))}\n`;
    response += `🛑 **Stop Loss:** $${asset.stopLoss ? asset.stopLoss.toFixed(currentPriceToDecimals(asset.price)) : "Definir na estrutura"}\n\n`;
    response += `A relação Risco/Retorno está em **${asset.tradeStrategy.riskReward}**. Vale o risco.`;

    return response;
  }

  // 5. General "Human" Small Talk / Analysis
  if (lowerMsg.includes("bom dia") || lowerMsg.includes("boa tarde") || lowerMsg.includes("boa noite") || lowerMsg.includes("obrigado") || lowerMsg.includes("valeu")) {
    return `${greeting} Tamo junto! No que mais eu posso te ajudar na análise de **${asset.symbol}** hoje?`;
  }

  // Default: Smart Summary
  return `${greeting} Analisando **${asset.symbol}**, vejo que o sinal de **${signal}** continua válido com **${asset.confidenceScore}%** de confiança.\n\n` +
         `O cenário é de **${asset.marketScenario.situation}** e a estrutura de mercado mostra **${asset.marketStructure.topsBottoms}**.\n\n` +
         `O que você gostaria de saber especificamente? Posso detalhar o **volume**, o **sentimento social** ou a **estatística histórica** desse sinal.`;
}

function currentPriceToDecimals(price: number): number {
  return price >= 1 ? 2 : 6;
}
