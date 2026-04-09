import { type CryptoAsset } from "./crypto-data";

export async function simulateAIResponse(message: string, asset: CryptoAsset): Promise<string> {
  // Simular delay de processamento (típico de IAs)
  await new Promise(resolve => setTimeout(resolve, 1500 + Math.random() * 2000));

  const lowerMsg = message.toLowerCase();

  // Função auxiliar para explicar o sinal baseado nos indicadores diretos
  const explainSignal = () => {
    if (asset.signal === "Long") {
      return `Como trader profissional, meu viés para **${asset.symbol}** é **COMPRA (LONG)**.\n\n` + 
             `**Justificativas Técnicas:**\n` +
             `• **Tendência:** Estamos diante de uma tendência clara de ${asset.marketScenario.trend}.\n` +
             `• **RSI:** Está em ${asset.rsi.toFixed(1)}, indicando força compradora no momento (acima da linha base).\n` +
             `• **MACD:** O cruzamento é ${asset.macdSignal}.\n` +
             `• **Volume:** Confirmação por volume com movimentação de $${(asset.volume24h/1000000).toFixed(1)}M nas últimas 24h, garantindo liquidez no movimento.`;
    } else if (asset.signal === "Short") {
      return `Como trader profissional, meu viés para **${asset.symbol}** é **VENDA (SHORT)**.\n\n` + 
             `**Justificativas Técnicas:**\n` +
             `• **Tendência:** Estrutura clara de ${asset.marketScenario.trend}.\n` +
             `• **RSI:** Está em ${asset.rsi.toFixed(1)}, refletindo esgotamento ou força vendedora.\n` +
             `• **MACD:** O cruzamento está apontando ${asset.macdSignal}.\n` +
             `• **Volume:** A pressão vendedora é sustentada por um forte volume financeiro de $${(asset.volume24h/1000000).toFixed(1)}M.`;
    } else {
      return `Neste momento, a indicação técnica para **${asset.symbol}** é **AGUARDAR**.\n\nA tendência é ${asset.marketScenario.trend}, o MACD está ${asset.macdSignal} e o RSI em ${asset.rsi.toFixed(1)}. O cenário gráfico (${asset.marketScenario.situation}) está nebuloso, e a melhor defesa é aguardar uma estrutura clara de topos e fundos.`;
    }
  };

  // 1. "Por que deu entrada?" / Motivo do trade
  if (lowerMsg.includes("por que") && (lowerMsg.includes("entrada") || lowerMsg.includes("long") || lowerMsg.includes("short"))) {
    return explainSignal();
  }

  // 2. "Esse sinal é confiável?" / Probabilidade
  if (lowerMsg.includes("confiável") || lowerMsg.includes("probabilidade") || lowerMsg.includes("score")) {
    return `A probabilidade deste trade (score de confiança) é avaliada internamente em **${asset.confidenceScore}%**.\n\n` +
           `Esse grau de confiabilidade se dá devido à confluência direta entre os indicadores (MACD e RSI) \n` +
           `e pelo alinhamento dos tempos gráficos maiores: o Semanal aponta ${asset.timeframeConsensus.weekly} e o Diário ${asset.timeframeConsensus.daily}. ${asset.confidenceScore > 75 ? "É um setup de alta qualidade e com ótimo embasamento institucional." : "Como o score está moderado, a gestão de risco rígida é imperativa."}`;
  }

  // 3. "Vale esperar?" / "Pullback?"
  if (lowerMsg.includes("esperar") || lowerMsg.includes("pullback")) {
    const isBreakout = asset.marketScenario.situation.toLowerCase().includes("rompimento");
    if (isBreakout) {
      return `Como a situação atual sugere **${asset.marketScenario.situation}**, entrar agora exige **cautela** devido ao risco de armadilhas. O ideal num rompimento é esperar o fechamento do candle fora da zona de resistência ou buscar confirmação no pullback. \n\nConforme nossas regras: ${asset.entryConditions.whenNotToEnter}`;
    }
    return `O cenário atual sinaliza **${asset.marketScenario.situation}**. Se for um pullback para a região de valor, devemos buscar a confirmação na reversão de gatilhos menores (LTFs) antes de entrar perto de **$${asset.entryPrice}**. Nunca entre "na faca caindo".`;
  }

  // 4. "Onde pode reverter?" / Suporte e Resistência
  if (lowerMsg.includes("reverter") || lowerMsg.includes("resistencia") || lowerMsg.includes("suporte")) {
    const mainSupport = asset.supports[0] ? \`$\${asset.supports[0].toFixed(5)}\` : "indefinido";
    const mainResistance = asset.resistances[0] ? \`$\${asset.resistances[0].toFixed(5)}\` : "indefinido";
    return `Verificando o Price Action estrutural mapeado:\n\n` +
           `🔻 **Apoio Primário (Onde o preço tende a segurar):** ${mainSupport}\n` +
           `🔺 **Teto Estrutural (Onde a venda tem força / Risco de reversão de alta):** ${mainResistance}\n\n` +
           `A estrutura atual reflete: "${asset.marketStructure.topsBottoms}". Se o preço bater e estolar em ${asset.signal === 'Long' ? mainResistance : mainSupport}, ligue o alerta para reversão.`;
  }

  // 5. Explicação dos Alvos e Stops dinâmicos (fallback)
  if (lowerMsg.includes("alvos") || lowerMsg.includes("take") || lowerMsg.includes("stop")) {
    return `Para esta operação técnica recomendada em **$${asset.entryPrice}**:\n\n` +
           `🛑 **Stop Loss: $${asset.tradeStrategy.stopLoss}**\nO stop está alocado desta maneira com base em **estrutura de mercado / ATR** (para blindar o capital de movimentos de ruídos da volatilidade e proteger posições caso o cenário principal seja invalidado).\n\n` +
           `🤑 **Take Profit: $${asset.tradeStrategy.takeProfit}**\nPosicionado próximo a zonas críticas de **resistência institucional**, respeitando a nossa **relação risco/retorno global de ${asset.tradeStrategy.riskReward}**.`;
  }

  // 6. Resposta padrão (focada em ser útil e direcionar o usuário para fluxos previstos)
  return `Análise ativa sobre o par gráfico **${asset.symbol}**:\n\n` +
         `O filtro computacional atual validou a diretriz para a operação como: **${asset.decisionFilter.action.toUpperCase()}**.\n` +
         `Como posso auxiliar na sua tomada de decisão? Você pode me perguntar:\n\n` +
         `• "Por que deu entrada em ${asset.signal}?"\n` +
         `• "Esse sinal é confiável?"\n` +
         `• "Onde pode reverter?"\n` +
         `• "Vale esperar um pullback?"`;
}
