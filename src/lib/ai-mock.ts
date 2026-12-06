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
  "Vamos conferir a leitura atual.",
  "Aqui está o resumo dos dados disponíveis.",
  "Vamos separar contexto, confirmação e risco.",
  "Confira o que a análise exibida indica."
];

const FILLERS = [
  "Pelo cenário exibido,", "Com os dados disponíveis,", "Na leitura atual,",
  "Considerando os indicadores mostrados,", "O ponto principal é:"
];

/**
 * Retorna o número de casas decimais para o preço atual
 */
function currentPriceToDecimals(price: number): number {
  return price >= 1 ? 2 : 6;
}

export async function simulateAIResponse(message: string, asset: CryptoAsset, history: Array<{ role: string; content: string }> = []): Promise<string> {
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
      response += `Os dados exibidos são RSI (${asset.rsi.toFixed(1)}), MACD (${asset.macdSignal}) e contexto ${asset.marketScenario.trend}. Esses fatores, isoladamente, não confirmam uma entrada.`;
    }

    return response;
  }

  // 2. Statistical Confidence & Backtest
  if (lowerMsg.includes("confiável") || lowerMsg.includes("assertividade") || lowerMsg.includes("chance")) {
    return `${greeting} Nenhum indicador ou pontuação desta leitura permite estimar a chance de lucro. Para avaliar o desempenho do método, confira sinais encerrados, custos, período e tamanho da amostra. Resultados passados não garantem resultados futuros.`;
  }

  // 3. Social Sentiment & Confluence
  if (lowerMsg.includes("sentimento") || lowerMsg.includes("twitter") || lowerMsg.includes("rede social") || lowerMsg.includes("falam")) {
    const sent = asset.socialSentiment;
    let response = `${greeting} O sentimento social é apenas contexto; não confirma uma entrada nem prevê, sozinho, o movimento do preço.\n\n`;

    if (sent) {
      response += `O sentimento informado está **${sent.label}**. `;
      response += `A fonte registrou cerca de **${sent.mentions24h.toLocaleString()} menções** nas últimas 24 horas. `;
      response += `As palavras que mais estão circulando são: *${sent.topKeywords.join(", ")}*.\n\n`;
      response += `Use isso como informação complementar e confira a data, a fonte e a confirmação no preço.`;
    } else {
      response += `Não há dados sociais disponíveis nesta análise. Não tire conclusões a partir de informações ausentes.`;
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
    response += `A relacao Risco/Retorno esta em **${asset.tradeStrategy.riskReward}**. So vira trade se a execucao estiver liberada, sem bloqueio de noticia/BTC e com alvo estrutural valido.`;

    return response;
  }

  // 5. Timeframe Analysis (Weekly, Daily, etc.)
  if (lowerMsg.includes("semanal") || lowerMsg.includes("diário") || lowerMsg.includes("daily") || lowerMsg.includes("h4") || lowerMsg.includes("h1") || lowerMsg.includes("timeframe") || lowerMsg.includes("tempo")) {
    let response = `${greeting} Analisar múltiplos tempos gráficos é o segredo da confluência.\n\n`;
    const tf = asset.timeframeConsensus;
    
    if (lowerMsg.includes("semanal") || lowerMsg.includes("weekly")) {
      response += `📅 **No Semanal:** O cenário para **${asset.symbol}** é de **${tf.weekly === 'Long' ? 'Alta Clara' : tf.weekly === 'Short' ? 'Baixa' : 'Lateralidade'}**. `;
      response += `É o gráfico que manda na tendência macro. `;
    } else if (lowerMsg.includes("diário") || lowerMsg.includes("daily")) {
      response += `📅 **No Diário:** Estamos vendo **${tf.daily === 'Long' ? 'um movimento comprador forte' : tf.daily === 'Short' ? 'pressão vendedora' : 'uma consolidação'}**. `;
    } else {
      response += `Aqui está o resumo da confluência de tempos:\n`;
    }

    response += `\n**Consenso Multitimeframe:**\n`;
    response += `• 1W: ${tf.weekly === 'Long' ? '🟢 Alta' : tf.weekly === 'Short' ? '🔴 Baixa' : '🟡 Neutro'}\n`;
    response += `• 1D: ${tf.daily === 'Long' ? '🟢 Alta' : tf.daily === 'Short' ? '🔴 Baixa' : '🟡 Neutro'}\n`;
    response += `• 4H: ${tf.h4 === 'Long' ? '🟢 Alta' : tf.h4 === 'Short' ? '🔴 Baixa' : '🟡 Neutro'}\n`;
    response += `• 1H: ${tf.h1 === 'Long' ? '🟢 Alta' : tf.h1 === 'Short' ? '🔴 Baixa' : '🟡 Neutro'}\n\n`;

    if (tf.weekly === tf.daily && tf.daily === tf.h4) {
      response += `Os tempos maiores estão alinhados nesta leitura. Isso não garante continuidade nem resultado; confira o gatilho, a invalidação e o risco antes de agir.`;
    } else {
      response += `⚠️ **Atenção:** Existe uma divergência entre os tempos. O gráfico menor pode estar apenas corrigindo antes de seguir a tendência do maior.`;
    }

    return response;
  }

  if (lowerMsg.includes("bom dia") || lowerMsg.includes("boa tarde") || lowerMsg.includes("boa noite") || lowerMsg.includes("obrigado") || lowerMsg.includes("valeu")) {
    return `${greeting} Tamo junto! No que mais eu posso te ajudar na análise de **${asset.symbol}** hoje?`;
  }

  // Check if we are repeating the same type of question
  const lastAIResponse = history.filter(m => m.role === 'ai').pop()?.content || "";
  
  // Default: Smart Summary
  let response = `${greeting} Analisando **${asset.symbol}**, a leitura atual aponta para **${signal}**. Isso descreve o cenário observado e não representa uma probabilidade de lucro.\n\n` +
         `O cenário é de **${asset.marketScenario.situation}** e a estrutura de mercado mostra **${asset.marketStructure.topsBottoms}**.\n\n`;

  if (lastAIResponse.includes(asset.marketScenario.situation) && !lowerMsg.includes("resumo")) {
    response = `${greeting} Como eu disse antes, o cenário de **${asset.symbol}** ainda é de **${asset.marketScenario.situation}**. `;
    response += `O RSI está em **${asset.rsi.toFixed(1)}** e o ADX mostra **${asset.adx > 25 ? 'força na tendência' : 'fraqueza/lateralidade'}**. `;
    response += `Temos suportes importantes em: ${asset.supports.slice(0, 2).join(", ")}.`;
  } else {
    response += `O que você gostaria de saber especificamente? Posso detalhar o **tempo gráfico (semanal/diário)**, o **sentimento social** ou os **alvos e stop** dessa operação.`;
  }

  return response;
}
