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

  // MODO DETALHADO: Respostas Específicas a Indicadores

  // Análise Guiada: VOLUME
  if (lowerMsg.includes("volume")) {
    const isVolumeUp = asset.obv === "Crescente";
    const volumeState = isVolumeUp ? "Crescente e entrando no ativo" : asset.obv === "Decrescente" ? "Decrescente e havendo saída de capital" : "Estável / Na média";
    const volumeInterpretation = isVolumeUp ? "O volume atual confirma e sustenta o movimento direcional de alta. Há injeção de liquidez clara." : asset.obv === "Decrescente" ? "Evidência clara de saída de volume ou exaustão de negociações na ponta compradora. Pressão vendedora." : "Volume sem força expressiva. Consolidação ou baixo interesse institucional no curto prazo.";
    const priceImpact = isVolumeUp && asset.signal === "Long" ? "Reforça significativamente as compras. Pullbacks devem ser comprados." : asset.obv === "Decrescente" ? "Aumenta drasticamente o risco de falsos rompimentos de topos ou correções secundárias." : "Movimentos devem ser observados com desconfiança até que barras de alto volume confirmem a direção.";
    
    return `**[Análise de Volume - ${asset.symbol}]**\n\n` +
           `• **Estado atual:** O volume financeiro recente é de $${(asset.volume24h/1000000).toFixed(1)}M (OBV ${volumeState}).\n` +
           `• **Interpretação:** ${volumeInterpretation}\n` +
           `• **Impacto no preço:** ${priceImpact}`;
  }

  // Análise Guiada: RSI
  if (lowerMsg.includes("rsi") || lowerMsg.includes("sobrecomprado") || lowerMsg.includes("sobrevendido")) {
    const rsiVal = asset.rsi;
    let rsiState = "Neutro (Equilíbrio de forças)";
    let rsiInterpretation = "O preço possui espaço tanto para subir quanto para cair sem pressão extremada.";
    let priceImpact = "O momento não dita reversão. Operar a favor da principal tendência macroétrica do ativo.";

    if (rsiVal >= 70) {
      rsiState = "ZONA DE SOBRECOMPRA EXTREMA (>70)";
      rsiInterpretation = "O ativo subiu rápido demais e o book esgotou força compradora emergencial. Divergências de baixa começam a aparecer.";
      priceImpact = "Alto risco para novos Longs. Há perigo de correção abrupta e despejo para aliviar o indicador.";
    } else if (rsiVal <= 30) {
      rsiState = "ZONA DE SOBREVENDA EXTREMA (<30)";
      rsiInterpretation = "Venda em pânico detectada. O indicador sugere que o preço foi jogado para baixo da sua precificação média por emoção.";
      priceImpact = "Possibilidade primária de Bounce (salto) explosivo de alívio. Evitar engatilhar novos Shorts nesta região e focar em fundos.";
    } else if (rsiVal > 55) {
      rsiState = "Zona de aceleração e força de alta (>55)";
      rsiInterpretation = "Os compradores assumiram total controle da disputa local.";
      priceImpact = "Favorece continuidade de pivôs de alta até atingir sobrecompra.";
    } else if (rsiVal < 45) {
      rsiState = "Zona de declínio e Força de baixa (<45)";
      rsiInterpretation = "Vendedores dominam. O momentum é inclinado para correções maiores.";
      priceImpact = "Topos começam a ser defendidos ativamente. Favorece operações de Short e retestes baixistas.";
    }

    return `**[Mapeamento RSI - ${asset.symbol}]**\n\n` +
           `• **Estado atual:** RSI marcando ${rsiVal.toFixed(1)} — ${rsiState}.\n` +
           `• **Interpretação:** ${rsiInterpretation}\n` +
           `• **Impacto no preço:** ${priceImpact}`;
  }

  // Análise Guiada: MACD
  if (lowerMsg.includes("macd") || lowerMsg.includes("cruzamento")) {
    const isPos = asset.macdSignal === "Altista";
    return `**[Varredura MACD - ${asset.symbol}]**\n\n` +
           `• **Estado atual:** O cruzamento das médias do MACD é ${isPos ? "**Positivo / Altista**" : "**Negativo / Baixista**"}.\n` +
           `• **Interpretação:** O histograma mostra que a ${isPos ? "aceleração e volatilidade da força compradora sobrepõem as médias lentas." : "aceleração e volatilidade da força vendedora cruzaram as médicas, derrubando o preço médio."}\n` +
           `• **Impacto no preço:** ${isPos ? "Impulso vigoroso para ondas em continuação na tendência principal alta. A probabilidade de ralis sobe muito." : "Risco iminente de perda das médias de segurança e reteste de suportes estruturais do gráfico."}`;
  }

  // Análise Guiada: DETECÇÃO DE MANIPULAÇÃO (SMART MONEY)
  if (lowerMsg.includes("manipula") || lowerMsg.includes("armadilha") || lowerMsg.includes("trap") || lowerMsg.includes("engana")) {
    const md = asset.manipulationDetection;
    if (!md || !md.manipulationDetected) {
      return `**[Varredura Anti-Manipulação]**\n\n` +
             `✅ O mercado atual parece natural. Não detectei fortes pavios de caça à liquidez ou falsos rompimentos recentes que sugiram que o Smart Money está preprando uma armadilha em **${asset.symbol}**.\n\n` +
             `*Score de Manipulação Computado: ${md ? md.score : 0}/10*`;
    }

    return `🚨 **[ALERTA DE MANIPULAÇÃO DETECTADA]** 🚨\n\n` +
           `• **Tipo de Ameaça:** ${md.type}\n` +
           `• **Score Algorítmico:** ${md.score} pontos (Probabilidade da armadilha: ${md.probability}%)\n\n` +
           `**Leitura do Livro de Ofertas e Gráfico:**\n` +
           `${md.justification}\n\n` +
           `**Ação Sugerida pelo Sistema:** O viés foi revisto para **${md.signal.toUpperCase()}** em resposta aos rastros dos grandes players.\n` +
           `Opere com extrema cautela! O mercado tentou arrastar a "sardinhada" na direção oposta.`;
  }

  // MODO DECISÃO (padrão)
  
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
  if (lowerMsg.includes("reverter") || lowerMsg.includes("resistencia") || lowerMsg.includes("suporte") || lowerMsg.includes("estrutur")) {
    const mainSupport = asset.supports[0] ? `$${asset.supports[0].toFixed(5)}` : "indefinido";
    const mainResistance = asset.resistances[0] ? `$${asset.resistances[0].toFixed(5)}` : "indefinido";
    
    return `**[Estrutura & Suportes/Resistências - ${asset.symbol}]**\n\n` +
           `• **Estado atual:** O gráfico formou recentemente ${asset.marketStructure.topsBottoms.toLowerCase()}. A resistência vital mais próxima repousa em ${mainResistance} e seu piso (suporte) em ${mainSupport}.\n` +
           `• **Interpretação:** Operar no "miolo" destas duas zonas costuma ser região de armadilhas (chop zone/liquidez espremida).\n` +
           `• **Impacto no preço:** Fique atento a reações bruscas ao testar **${asset.signal === 'Short' ? mainSupport : mainResistance}**, visto que posições em massa de stop de alavancados se encontram exatamente lá.\n\n` +
           `*Dica*: O stop loss ideal desse par se configura logo após essas bordas.`;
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
         `• "Por que deu entrada? (Motivos Gerais)"\n` +
         `• "O que o Volume me diz sobre a saúde dessa moeda agora?"\n` +
         `• "Mostre uma leitura detalhada do RSI."\n` +
         `• "Analise a força do cruzamento MACD."\n` +
         `• "Onde estão os Suportes que seguram o preço?"`;
}

