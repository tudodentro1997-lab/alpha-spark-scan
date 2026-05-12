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

/**
 * Retorna o número de casas decimais para o preço atual
 */
function currentPriceToDecimals(price: number): number {
  return price >= 1 ? 2 : 6;
}

export async function simulateAIResponse(message: string, asset: CryptoAsset, history: any[] = []): Promise<string> {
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
    let response = `${greeting} Cara, em trading nada e 100%. Aqui eu separo score operacional de edge provado.\n\n`;
    
    if (stats?.available && stats.trusted) {
      response += `No backtest real salvo (**${stats.period}**), essa estrategia teve win rate de **${stats.winRate ?? 'N/D'}%** e Profit Factor de **${stats.profitFactor ?? 'N/D'}**.\n`;
      response += `A amostra passou no criterio minimo, mas ainda precisa ser monitorada em producao e separada por regime.`;
    } else if (stats?.available) {
      response += `Existe um backtest real salvo, mas a amostra ainda e pequena. Win rate: **${stats.winRate ?? 'N/D'}%**, Profit Factor: **${stats.profitFactor ?? 'N/D'}**.\n`;
      response += `${stats.sampleWarning || 'Nao trate isso como edge comprovado.'} O score do algoritmo e ranking de confluencia, nao probabilidade de ganho.`;
    } else {
      response += `${stats?.message || 'Ainda não existe amostra real suficiente para validar esse setup.'} A confiança do algoritmo está em **${asset.confidenceScore}%**, mas isso é ranking, não probabilidade de ganho.`;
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
      response += `🔥 **Confluência Total!** Quando os tempos maiores e menores se alinham, a probabilidade do trade é muito maior.`;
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
  let response = `${greeting} Analisando **${asset.symbol}**, vejo que o sinal de **${signal}** continua válido com **${asset.confidenceScore}%** de confiança.\n\n` +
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
