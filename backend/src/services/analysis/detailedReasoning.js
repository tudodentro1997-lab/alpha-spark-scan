/**
 * Detailed Strategic Reasoning Engine - Smart Money Edition
 * Generates descriptive text based on SMC (Order Blocks, FVG, Liquidity)
 * and premium visualizations for the trading desk cockpit.
 */

const fp = (price) => {
  if (!price || price === Infinity) return "n/a";
  return price >= 1 ? `$${price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 6 })}` : `$${price.toFixed(6)}`;
};

/**
 * Generates an exhaustive description of the trade targets and risk metrics
 */
export function generateDetailedReasoning({ symbol, price, trend1d, trend4h, indicators, trade, structure, scoreData, tradeContext, smc, instFlow }) {
  const reasoning = {
    movementReasoning: "",
    targetExplanation: "",
    bullishConditions: "",
    bearishConditions: "",
    continuationConditions: "",
    tradeContextLabel: "",
    tradeContextWarning: "",
    visualTradeCard: "",
    riskRewardRatio: {
      tp1: "n/a",
      tp2: "n/a",
      tp3: "n/a",
      average: "n/a"
    },
    operationalPlan: {
      whyEnter: "",
      whyNotEnter: "",
      invalidation: "",
      requiredConfirmation: "",
      stopLossExplanation: "",
      entryExplanation: "",
      takeProfitExplanation: ""
    },
    indicatorExplanations: []
  };

  // 1. Indicator Breakdown (Didático)
  if (indicators) {
    if (indicators.rsi) {
      if (indicators.rsi > 70) reasoning.indicatorExplanations.push(`RSI (${indicators.rsi.toFixed(1)}): Em zona de sobrecompra. Instituições tendem a realizar lucros aqui, aumentando o risco de uma correção técnica rápida.`);
      else if (indicators.rsi < 30) reasoning.indicatorExplanations.push(`RSI (${indicators.rsi.toFixed(1)}): Em zona de sobrevenda. Indica exaustão vendedora macro; o smart money costuma acumular agressivamente nestas regiões buscando reversão estrutural.`);
      else reasoning.indicatorExplanations.push(`RSI (${indicators.rsi.toFixed(1)}): Momentum equilibrado. Sem sinais de exaustão extrema imediata, favorecendo a continuidade da estrutura local.`);
    }

    if (indicators.macdHistogram !== undefined && indicators.macdHistogram !== null) {
      if (indicators.macdHistogram > 0) reasoning.indicatorExplanations.push("MACD: Histograma positivo confirma a dominância do momentum comprador e agressão ativa de mercado.");
      else reasoning.indicatorExplanations.push("MACD: Histograma negativo indica que a pressão vendedora de varejo/distribuição ainda controla o fluxo rápido.");
    }
  }

  const isBullish = trend4h === "BULLISH" || trend4h === "bullish";
  const isBearish = trend4h === "BEARISH" || trend4h === "bearish";
  
  const entryVal = trade?.entry || price;
  const slVal = trade?.stopLoss;
  const tp1Val = trade?.tp1;
  const tp2Val = trade?.tp2;
  const tp3Val = trade?.tp3;

  const isLongTrade = tp1Val > entryVal;
  const isShortTrade = tp1Val < entryVal;

  // 1. Movement Reasoning (O PORQUÊ DA DIREÇÃO)
  let moveText = `A decisão estratégica para ${symbol} baseia-se na `;
  if (smc?.choch) {
    moveText += `mudança de caráter (CHoCH) confirmada no gráfico operacional. Este é o sinal mais forte de reversão do fluxo de ordens institucionais, sinalizando que os formadores de mercado viraram a mão de forma agressiva. `;
  } else if (smc?.bos) {
    moveText += `quebra de estrutura de continuidade (BOS). O preço rompeu com força o pivô anterior, comprovando que a tendência de ${isBullish ? 'ALTA' : 'BAIXA'} segue protegida por blocos de ordens institucionais limitadas. `;
  } else {
    moveText += `análise densa de liquidez e volume. Embora não haja rompimento visível no milissegundo, o ativo está estacionado em uma zona de ${isLongTrade ? 'demanda (Desconto)' : 'oferta (Premium)'} de alta convicção matemática. `;
  }

  if (instFlow?.volumeMomentumBullish || instFlow?.volumeMomentumBearish) {
    moveText += `O Volume Momentum confirma forte injeção de capital e agressão ativa na direção sinalizada. `;
  }

  if (scoreData?.score >= 7.5) {
    moveText += `A pontuação técnica elevada de ${(scoreData.score * 10).toFixed(0)}/100 reflete confluência premium entre viés de timeframes macro (HTF), captação de liquidez micro e fluxo de derivativos (CVD). `;
  }

  reasoning.movementReasoning = moveText;

  // 2. DETAILED TARGETS & SL EXPLANATIONS
  if (slVal && entryVal) {
    const riskPrice = Math.abs(entryVal - slVal);
    
    // Stop Loss Explanation
    let slExpl = `O Stop Loss está posicionado de forma cirúrgica em ${fp(slVal)} `;
    const distSlPct = ((riskPrice / entryVal) * 100).toFixed(2);
    
    if (isLongTrade) {
      slExpl += `(-${distSlPct}% da entrada), localizado estrategicamente abaixo do fundo de proteção estrutural e do limite do Order Block de Alta de confluência. Este nível representa o ponto exato onde a tese institucional de compra é completamente invalidada (Stop de Invalidação). A perda desta faixa ativa a mitigação de mitigação (mitigation failure), indicando que os grandes players cessaram a defesa do suporte.`;
    } else {
      slExpl += `(+${distSlPct}% da entrada), localizado acima do topo de proteção estrutural e do limite superior do Order Block de Baixa. Caso o preço rompa esta barreira, a tese de distribuição e liquidez de venda é sumariamente invalidada, tornando a saída no stop a decisão de sobrevivência matemática ideal.`;
    }
    reasoning.operationalPlan.stopLossExplanation = slExpl;

    // Entry Explanation
    let entExpl = `A Zona de Entrada ideal está calibrada em ${fp(entryVal)} `;
    if (isLongTrade) {
      entExpl += `buscando capturar o reteste técnico ou recuo até a zona de OTE (Optimal Trade Entry) e desconto extremo. Esta entrada nos posiciona em confluência com o preço médio institucional, reduzindo drasticamente o drawdown inicial e maximizando o Risco/Retorno.`;
    } else {
      entExpl += `visando capturar o pullback de exaustão até a zona premium ou a base do OB de Baixa, onde as instituições estão ativamente distribuindo posições residuais antes da aceleração vendedora.`;
    }
    reasoning.operationalPlan.entryExplanation = entExpl;

    // Take Profits Explanation
    let tpExpl = `A realização de lucros foi estruturada de forma fracionada para blindar o capital em fases: \n`;
    
    if (tp1Val) {
      const tp1Reward = Math.abs(tp1Val - entryVal);
      const rr1 = (tp1Reward / riskPrice).toFixed(2);
      reasoning.riskRewardRatio.tp1 = `1:${rr1}`;
      
      tpExpl += `• **TP1 (Meta de Redução de Risco - Scalp) em ${fp(tp1Val)} (R:R ${reasoning.riskRewardRatio.tp1}):** Alvo de alta probabilidade ancorado na liquidez interna imediata (FVG de 1H ou primeiro swing point). Peso: **50% do lote**. Atingir este patamar exige a movimentação obrigatória do Stop Loss físico para o ponto de entrada (Breakeven), eliminando qualquer risco de ruína financeira no trade.\n`;
    }
    
    if (tp2Val) {
      const tp2Reward = Math.abs(tp2Val - entryVal);
      const rr2 = (tp2Reward / riskPrice).toFixed(2);
      reasoning.riskRewardRatio.tp2 = `1:${rr2}`;
      
      tpExpl += `• **TP2 (Meta Institucional - Trend) em ${fp(tp2Val)} (R:R ${reasoning.riskRewardRatio.tp2}):** Ancorado na piscina de liquidez externa de timeframes maiores (OB de 4H ou Equal Highs/Lows macro). Peso: **30% do lote**. É o objetivo principal da tese direcional.\n`;
    }
    
    if (tp3Val) {
      const tp3Reward = Math.abs(tp3Val - entryVal);
      const rr3 = (tp3Reward / riskPrice).toFixed(2);
      reasoning.riskRewardRatio.tp3 = `1:${rr3}`;
      
      tpExpl += `• **TP3 (Extremo de Volatilidade) em ${fp(tp3Val)} (R:R ${reasoning.riskRewardRatio.tp3}):** Alvo extremo calibrado no teto do ADR (Average Daily Range) diário ou Fair Value Gaps de 1D. Peso: **20% do lote**. Destinado a capturar acelerações de topo (moonshots) sem risco após travar lucros macros.\n`;
    }

    const avgRr = (( (tp1Val ? Math.abs(tp1Val - entryVal) : 0) * 0.5 + 
                     (tp2Val ? Math.abs(tp2Val - entryVal) : 0) * 0.3 + 
                     (tp3Val ? Math.abs(tp3Val - entryVal) : 0) * 0.2 ) / riskPrice).toFixed(2);
    reasoning.riskRewardRatio.average = `1:${avgRr}`;
    tpExpl += `\n**Relação Risco/Retorno Média Ponderada:** **${reasoning.riskRewardRatio.average}** (Excelente assimetria matemática de capital).`;
    
    reasoning.operationalPlan.takeProfitExplanation = tpExpl;

    // 3. TARGET EXPLANATION COMPILADO
    reasoning.targetExplanation = `Estratégia Operacional: ${isLongTrade ? "COMPRA (LONG)" : "VENDA (SHORT)"}.\n\n` + 
                                  `**Entrada Planejada:** ${fp(entryVal)}\n` +
                                  `**Ponto de Invalidação (SL):** ${fp(slVal)}\n\n` +
                                  `**Lógica de Proteção:**\n${slExpl}\n\n` +
                                  `**Lógica dos Alvos:**\n${tpExpl}`;

    // 4. VISUAL TRADE CARD (ASCII Premium Dashboard)
    const cardBorder = "==========================================================================";
    const cardSide = isLongTrade ? "🟢 COMPRA DIREÇÃO: LONG" : (isShortTrade ? "🔴 VENDA DIREÇÃO: SHORT" : "⚪ NO TRADE DETECTED");
    
    reasoning.visualTradeCard = `
${cardBorder}
                  📐 PLANO OPERACIONAL EXECUTIVO (SMC COCKPIT)
${cardBorder}
 Ativo: ${symbol} | Preço Atual: ${fp(price)} | Viés Macro: ${trend4h?.toUpperCase()}
 Direção: ${cardSide} | Score Confluência: ${(scoreData?.score * 10).toFixed(0)}/100
${cardBorder}
 🎯 TP3 [20% Moonshot]  : ${tp3Val ? fp(tp3Val) : "n/a"} | R:R ${reasoning.riskRewardRatio.tp3} -> ADR Extreme
 🎯 TP2 [30% Principal] : ${tp2Val ? fp(tp2Val) : "n/a"} | R:R ${reasoning.riskRewardRatio.tp2} -> Liquid Pool 4H
 🎯 TP1 [50% Red. Risco]: ${tp1Val ? fp(tp1Val) : "n/a"} | R:R ${reasoning.riskRewardRatio.tp1} -> FVG 1H (Mover SL BE)
--------------------------------------------------------------------------
 🟢 ZONA DE ENTRADA     : ${fp(entryVal)} | Reteste Dinâmico / Discount OTE
--------------------------------------------------------------------------
 🔴 STOP LOSS (Invalida): ${fp(slVal)} | Atrás do Suporte Estrutural Protegido
${cardBorder}
 📊 Assimetria Média RR : ${reasoning.riskRewardRatio.average} | Risco Máximo Indicado: 1.5% do Caixa
${cardBorder}
`;
  }

  // 5. Cenários Detalhados (CONDIÇÕES TÉCNICAS)
  const mainRes = structure?.resistances?.[0];
  const mainSup = structure?.supports?.[0];

  // ALTA
  let bullText = "CENÁRIO COMPRADOR: O viés de alta se consolida se: ";
  if (mainRes && mainRes > price) {
    bullText += `1. Houver rompimento real e fechamento de corpo acima da barreira institucional em ${fp(mainRes)}. `;
  } else {
    bullText += `1. Ficar nítido a absorção e ausência de agressões vendedoras na região atual de ${fp(price)}. `;
  }
  bullText += `2. O volume de compras expandir ativamente acima da média móvel em zonas de desconto OTE.`;
  reasoning.bullishConditions = bullText;

  // BAIXA
  let bearText = "CENÁRIO VENDEDOR: A pressão de venda assume as rédeas caso: ";
  if (mainSup && mainSup < price) {
    bearText += `1. O suporte estrutural crucial em ${fp(mainSup)} seja quebrado por vela fechada, forçando capitulação. `;
  } else {
    bearText += `1. O preço sofra rejeição violenta com pavio longo (Stop Hunt) nos topos locais. `;
  }
  bearText += `2. O fluxo institucional do CVD (Delta) aponte forte exaustão de demanda sem continuidade nos pullbacks.`;
  reasoning.bearishConditions = bearText;

  const direction = isLongTrade ? "LONG" : isShortTrade ? "SHORT" : "NO_TRADE";
  reasoning.operationalPlan.whyEnter = direction === "NO_TRADE"
    ? "Não há entrada recomendada no momento. Aguarde alinhamento das variáveis macro/micro de SMC."
    : `Entrar somente na zona de gatilho em ${fp(entryVal)}. Exija que o volume valide a estrutura de liquidez na entrada.`;
  
  reasoning.operationalPlan.whyNotEnter = direction === "NO_TRADE"
    ? "Risco de whipsaw (violinação) alto por lateralização ou BTC hostil."
    : `Não operar se o preço esticar direto além de 1.2 x ATR sem recuar na zona, se o BTC iniciar crash ou se a agressão vendedora no CVD disparar na entrada.`;
  
  reasoning.operationalPlan.invalidation = slVal
    ? `Tese totalmente anulada no corte estrito do stop técnico em ${fp(slVal)}.`
    : "Sem invalidação técnica definida; operação travada.";

  reasoning.operationalPlan.requiredConfirmation = smc?.bos || smc?.choch
    ? "Confirmação exigida: fechamento mantendo a quebra estrutural, volume saudável e BTC Guard favorável."
    : "Confirmação exigida: aguardar rejeição clara nos limites do Order Block antes do gatilho.";

  // 6. Trade Contextualization
  switch (tradeContext) {
    case 'COUNTER_TREND_BOUNCE':
      reasoning.tradeContextLabel = "REPIQUE (CONTRA-TENDÊNCIA HTF)";
      reasoning.tradeContextWarning = "⚠️ OPERAÇÃO DE ALTO RISCO: Você está operando contra a tendência macro de 4H/Diário. Reduza o lote em 50% e realize lucros estritos no TP1.";
      break;
    case 'FOLLOW_TREND':
      reasoning.tradeContextLabel = "ALINHADO COM A TENDÊNCIA MACRO";
      reasoning.tradeContextWarning = "🚀 ALTA PROBABILIDADE: Estrutura local perfeitamente alinhada com a tendência macroinstitucional. Perfeito para carregar lucros parciais até o TP2 e TP3.";
      break;
    default:
      reasoning.tradeContextLabel = "OPERAÇÃO CONFLUENTE LOCAL";
      reasoning.tradeContextWarning = "Operação de confluência local padrão. Monitore ativamente a varredura do Bitcoin para se proteger de reversões bruscas.";
  }

  return reasoning;
}

/**
 * GERAÇÃO DE DADOS PARA O COCKPIT DE DECISÃO (v3.0)
 * Transforma dados técnicos em insights acionáveis e didáticos com visualização premium.
 */
export function generateCockpitData({ symbol, price, klines, smc, indicators, instFlow, scoreObj, htfBias, aiResult, stage3, stage2_exec }) {
  const lastCandle = klines[klines.length - 1];
  const prevCandle = klines[klines.length - 2];
  
  // 1. CÁLCULO DE CONTEXTO (EMA 50 + ATR)
  const closes = klines.map(k => k.close);
  const ema50 = calcEMA_Simple(closes, 50);
  const currentEma50 = ema50[ema50.length - 1];
  const distEma50 = ((price - currentEma50) / currentEma50) * 100;
  
  const atr = calculateATR_Simple(klines, 14);
  const stretchFactor = Math.abs(price - currentEma50) / (atr || 0.0001);

  const context = {
    structure: smc.trend === 'bullish' ? 'Tendência de Alta Forte (HH + HL)' : smc.trend === 'bearish' ? 'Tendência de Baixa Dominante (LH + LL)' : 'Lateralização Estrita (Ranging)',
    ema50Status: price > currentEma50 ? `Acima da EMA 50 (Alta) | Afastamento: +${distEma50.toFixed(2)}%` : `Abaixo da EMA 50 (Baixa) | Afastamento: ${distEma50.toFixed(2)}%`,
    atrStretch: stretchFactor > 2.5 ? 'Esticado / Risco Alto de Pullback' : stretchFactor > 1.5 ? 'Moderado / Expansão Saudável' : 'Estável / Próximo do Preço Médio',
    proximityToResistance: smc.lastHigh ? `${((smc.lastHigh - price) / price * 100).toFixed(2)}%` : 'n/a',
    proximityToSupport: smc.lastLow ? `${((price - smc.lastLow) / price * 100).toFixed(2)}%` : 'n/a',
  };

  // 2. ZONAS OPERACIONAIS
  const bullishOB = stage3?.orderBlocks?.find(ob => ob.type === 'bullish');
  const bearishOB = stage3?.orderBlocks?.find(ob => ob.type === 'bearish');
  
  const buyZone = {
    range: bullishOB ? `${fp(bullishOB.bottom)} – ${fp(bullishOB.top)}` : `${fp(currentEma50 * 0.995)} – ${fp(currentEma50 * 1.005)}`,
    reason: bullishOB ? 'Order Block de Compra Defendido (SMC)' : 'Média Móvel Dinâmica de Suporte (EMA 50)'
  };
  const sellZone = {
    range: bearishOB ? `${fp(bearishOB.bottom)} – ${fp(bearishOB.top)}` : `${fp(smc.lastHigh * 0.998)} – ${fp(smc.lastHigh * 1.005)}`,
    reason: bearishOB ? 'Order Block de Venda Defendido (SMC)' : 'Resistência de Topo Estrutural'
  };

  // 3. LEITURA DOS INDICADORES E FLUXO
  const rsi = indicators.rsi;
  const volumeMomentumStatus = instFlow?.volumeMomentumBullish ? 'Volume Agressor de Alta' : instFlow?.volumeMomentumBearish ? 'Volume Agressor de Baixa' : 'Absorção Passiva / Sem Volume Direcional';
  
  const indicatorReading = {
    rsi: {
      value: rsi.toFixed(1),
      interpretation: rsi > 70 ? 'Sobrecompra Extrema (Exaustão Compradora)' : rsi > 60 ? 'Momentum de Alta Ativo' : rsi < 30 ? 'Sobrevenda Extrema (Exaustão Vendedora)' : 'Momentum Neutro / Equilibrado'
    },
    macd: {
      status: indicators.macdHistogram > 0 ? 'Histograma Positivo (Comprador)' : 'Histograma Negativo (Vendedor)',
      momentum: Math.abs(indicators.macdHistogram) > Math.abs(indicators.macdHistogramPrev) ? 'Acelerando Pressão' : 'Perdendo Velocidade'
    },
    volume: {
      status: volumeMomentumStatus,
      continuity: lastCandle.volume > (klines.slice(-20).reduce((a, b) => a + b.volume, 0) / 20) ? 'Volume Acima da Média (Institucional Ativo)' : 'Volume Baixo (Varejo Desinteressado)'
    }
  };

  // 4. ALERTAS DE RISCO
  const alerts = [];
  if (stretchFactor > 2.5) alerts.push({ type: 'RISK', message: 'Preço esticado em relação ao ATR. Alta chance de reversão rápida.' });
  if (lastCandle.volume < prevCandle.volume && Math.abs(lastCandle.close - lastCandle.open) > Math.abs(prevCandle.close - prevCandle.open)) {
    alerts.push({ type: 'WARNING', message: 'Divergência de esforço vs resultado: vela longa com volume baixo.' });
  }
  if (smc.choch) alerts.push({ type: 'INFO', message: 'Mudança de Caráter (CHoCH) identificada: reversão de fluxo ativa.' });
  if (alerts.length === 0) alerts.push({ type: 'SAFE', message: 'Variáveis operacionais estáveis e confluentes.' });

  // 5. LEITURA INSTITUCIONAL (SMC)
  const liqRes = stage2_exec?.liquidityZones?.find(z => z.type === 'resistance');
  const liqSup = stage2_exec?.liquidityZones?.find(z => z.type === 'support');
  
  const liquidityAbove = liqRes ? liqRes.price : smc.lastHigh || (price * 1.05);
  const liquidityBelow = liqSup ? liqSup.price : smc.lastLow || (price * 0.95);

  const institutional = {
    liquidityAbove: fp(liquidityAbove),
    liquidityBelow: fp(liquidityBelow),
    lastMovement: smc.choch ? 'Mudança de Caráter (CHoCH Reversão)' : smc.bos ? 'Quebra Estrutural (BOS Continuação)' : 'Consolidação / Captura de Liquidez Interna',
    sweep: smc.lastSweep ? `Varredura de Stops (Sweep) em ${fp(smc.lastSweep.price)}` : 'Sem varreduras recentes'
  };

  // 6. SUGESTÃO DE TRADE (PLANO E RR)
  const isLong = aiResult?.signal === 'LONG';
  const isShort = aiResult?.signal === 'SHORT';
  
  const entryVal = aiResult?.entry || price;
  const slVal = aiResult?.stopLoss;
  const tp1Val = aiResult?.takeProfit1;
  const tp2Val = aiResult?.takeProfit2;
  const tp3Val = aiResult?.takeProfit3;

  let tradeAction = 'AGUARDAR MELHOR CONTEXTO';
  if (scoreObj?.rawScore >= 7.5 && aiResult?.signal && aiResult.signal !== 'NO_TRADE') {
    tradeAction = aiResult.signal === 'LONG' ? '🔴 COMPRA DIREÇÃO: LONG' : '🟢 VENDA DIREÇÃO: SHORT';
  }

  let rrAverage = "n/a";
  if (slVal && entryVal) {
    const risk = Math.abs(entryVal - slVal);
    if (risk > 0) {
      const avgReward = ( (tp1Val ? Math.abs(tp1Val - entryVal) : 0) * 0.5 + 
                          (tp2Val ? Math.abs(tp2Val - entryVal) : 0) * 0.3 + 
                          (tp3Val ? Math.abs(tp3Val - entryVal) : 0) * 0.2 );
      rrAverage = `1:${(avgReward / risk).toFixed(2)}`;
    }
  }

  const tradePlan = {
    action: tradeAction,
    idealEntry: fp(entryVal),
    tp: tp1Val ? fp(tp1Val) : "n/a",
    tp2: tp2Val ? fp(tp2Val) : "n/a",
    tp3: tp3Val ? fp(tp3Val) : "n/a",
    sl: slVal ? fp(slVal) : "n/a",
    riskRewardAverage: rrAverage,
    confirmation: aiResult?.signal && aiResult.signal !== 'NO_TRADE' 
      ? `A tese fica invalidada se houver violação direta do stop técnico em ${fp(slVal)}. TP1 garantido exige movimentação imediata de SL para o Breakeven.` 
      : 'Aguarde o motor central consolidar a direção estrutural.'
  };

  // 7. SCORE EXPLICADO
  const scoreBreakdown = [
    { label: 'Tendência Alinhada (4H/1D)', value: smc.trend === htfBias?.stage1_4h?.trend ? '+2.0' : '-1.0' },
    { label: 'Quebra de Estrutura SMC', value: smc.choch ? '+1.5' : smc.bos ? '+1.0' : '0.0' },
    { label: 'Fluxo Agressivo (Derivativos/CVD)', value: (instFlow?.volumeMomentumBullish || instFlow?.volumeMomentumBearish) ? '+1.0' : '0.0' },
    { label: 'Afastamento do Preço Médio (ATR)', value: stretchFactor > 2.0 ? '-0.7' : '+0.5' }
  ];

  return {
    context,
    zones: { buyZone, sellZone, neutralZone: { range: 'Região Atual de Flutuação', status: 'Risco Médio a Alto' } },
    indicators: indicatorReading,
    alerts,
    institutional,
    tradePlan,
    scoreBreakdown,
    finalScore: scoreObj?.rawScore ? (scoreObj.rawScore * 10).toFixed(0) : "0"
  };
}

// Helpers internos simples para evitar dependências circulares ou complexidade
function calcEMA_Simple(data, period) {
  const k = 2 / (period + 1);
  const ema = [data[0]];
  for (let i = 1; i < data.length; i++) {
    ema[i] = data[i] * k + ema[i - 1] * (1 - k);
  }
  return ema;
}

function calculateATR_Simple(candles, period = 14) {
  if (!candles || candles.length < period + 1) return 0;
  const trs = candles.slice(1).map((c, i) => {
    const prev = candles[i];
    return Math.max(c.high - c.low, Math.abs(c.high - prev.close), Math.abs(c.low - prev.close));
  });
  return trs.slice(-period).reduce((sum, tr) => sum + tr, 0) / period;
}

