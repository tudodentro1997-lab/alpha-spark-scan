/**
 * Detailed Strategic Reasoning Engine - Smart Money Edition
 * Generates descriptive text based on SMC (Order Blocks, FVG, Liquidity)
 */

const fp = (price) => {
  if (!price || price === Infinity) return "n/a";
  return price >= 1 ? `$${price.toLocaleString()}` : `$${price.toFixed(6)}`;
};

export function generateDetailedReasoning({ symbol, price, trend1d, trend4h, indicators, trade, structure, scoreData, tradeContext, smc, instFlow }) {
  const reasoning = {
    movementReasoning: "",
    targetExplanation: "",
    bullishConditions: "",
    bearishConditions: "",
    continuationConditions: "",
    tradeContextLabel: "",
    tradeContextWarning: "",
    operationalPlan: {
      whyEnter: "",
      whyNotEnter: "",
      invalidation: "",
      requiredConfirmation: ""
    },
    indicatorExplanations: []
  };

  // 1. Indicator Breakdown (Didático)
  if (indicators) {
    if (indicators.rsi) {
      if (indicators.rsi > 70) reasoning.indicatorExplanations.push(`RSI (${indicators.rsi.toFixed(1)}): Em zona de sobrecompra. Instituições tendem a realizar lucros aqui, aumentando o risco de uma correção técnica.`);
      else if (indicators.rsi < 30) reasoning.indicatorExplanations.push(`RSI (${indicators.rsi.toFixed(1)}): Em zona de sobrevenda. Indica exaustão vendedora; o smart money costuma acumular nestas regiões buscando reversão.`);
      else reasoning.indicatorExplanations.push(`RSI (${indicators.rsi.toFixed(1)}): Momentum equilibrado. Sem sinais de exaustão imediata, favorecendo a continuidade da estrutura atual.`);
    }

    if (indicators.macdHistogram !== undefined && indicators.macdHistogram !== null) {
      if (indicators.macdHistogram > 0) reasoning.indicatorExplanations.push("MACD: Histograma positivo confirma a dominância do momentum comprador no curto prazo.");
      else reasoning.indicatorExplanations.push("MACD: Histograma negativo indica que a pressão vendedora ainda está no controle do fluxo imediato.");
    }
  }

  const isBullish = trend4h === "BULLISH";
  const isBearish = trend4h === "BEARISH";
  const isLongTrade = trade && trade.tp1 > trade.entry;
  const isShortTrade = trade && trade.tp1 < trade.entry;

  // 1. Movement Reasoning (O PORQUÊ DA DIREÇÃO)
  let moveText = `A decisão para ${symbol} baseia-se na `;
  if (smc?.choch) {
    moveText += `mudança de caráter (CHoCH) detectada. Este é o sinal mais forte de reversão institucional, indicando que o Smart Money inverteu sua mão no mercado. `;
  } else if (smc?.bos) {
    moveText += `continuidade de estrutura (BOS). O preço rompeu o topo/fundo anterior, confirmando que a tendência de ${isBullish ? 'ALTA' : 'BAIXA'} segue protegida por ordens institucionais. `;
  } else {
    moveText += `análise de fluxo e liquidez. Apesar da ausência de rompimentos recentes, o preço está em uma zona de ${isBullish ? 'demanda' : 'oferta'} de alta convicção. `;
  }

  if (instFlow?.volumeMomentumBullish || instFlow?.volumeMomentumBearish) {
    moveText += `O Volume Momentum confirma pressão direcional, mas não deve ser tratado como CVD real sem dados de trades agressivos. `;
  }

  if (scoreData.score >= 8) {
    moveText += `A pontuação de ${scoreData.score}/10 reflete uma confluência rara entre HTF (Tendência Macro), Estrutura Local e Fluxo de Ordens. `;
  }

  reasoning.movementReasoning = moveText;

  // 2. Target Explanation (A LÓGICA DOS ALVOS)
  if (trade && trade.tp1) {
    const tradeDir = isLongTrade ? "Compra (Long)" : (isShortTrade ? "Venda (Short)" : "Neutra");
    let targetText = `Estratégia: ${tradeDir}. O Alvo Principal (TP1) em ${fp(trade.tp1)} foi definido com base na `;
    
    if (isLongTrade) {
      targetText += `liquidez externa acima dos topos anteriores. É onde as ordens de "Buy Stop" de quem está vendido serão acionadas, servindo como combustível para nossa saída lucrativa. `;
    } else {
      targetText += `liquidez de "Sell Side" abaixo dos fundos. Buscamos capturar a saída forçada dos compradores antes de uma possível exaustão. `;
    }

    targetText += `O Stop Loss em ${fp(trade.stopLoss)} é nossa "Zona de Invalidação". Se o preço atingir este nível, a tese de que as instituições estão defendendo este Order Block será anulada, e sair da operação será a decisão matematicamente correta para preservar capital.`;
    reasoning.targetExplanation = targetText;
  }

  // 3. Cenários Detalhados (CONDIÇÕES TÉCNICAS)
  const mainRes = structure?.resistances?.[0];
  const mainSup = structure?.supports?.[0];

  // ALTA
  let bullText = "POR QUE SUBIRIA? Para que o cenário de alta se materialize, precisamos que: ";
  if (mainRes && mainRes > price) {
    bullText += `1. O preço rompa e feche acima da resistência em ${fp(mainRes)}, transformando-a em "suporte rompido" (Flip). `;
  } else {
    bullText += `1. Haja absorção de ordens vendedoras na região de ${fp(price)}. `;
  }
  bullText += `2. O volume comprador aumente em zonas de desconto para confirmar o interesse institucional.`;
  reasoning.bullishConditions = bullText;

  // BAIXA
  let bearText = "POR QUE CAIRIA? O risco de queda aumenta caso: ";
  if (mainSup && mainSup < price) {
    bearText += `1. O suporte institucional em ${fp(mainSup)} seja perdido, indicando que os "Big Players" pararam de defender este nível. `;
  } else {
    bearText += `1. O preço falhe em romper os topos recentes, gerando um "Topo Duplo" ou captura de liquidez. `;
  }
  bearText += `2. O fluxo de vendas supere a absorção nos níveis atuais, confirmando a exaustão da demanda.`;
  reasoning.bearishConditions = bearText;

  const direction = isLongTrade ? "LONG" : isShortTrade ? "SHORT" : "NO_TRADE";
  reasoning.operationalPlan = {
    whyEnter: direction === "NO_TRADE"
      ? "Nao ha entrada operacional enquanto o motor nao entregar direcao, alvo, stop e confluencia estrutural suficientes."
      : `Entrada ${direction} so faz sentido se o preco respeitar a zona planejada, mantiver fechamento a favor da estrutura e nao perder momentum no candle de confirmacao.`,
    whyNotEnter: direction === "NO_TRADE"
      ? "Nao operar: o setup ainda esta em observacao ou foi bloqueado por regime/risco."
      : "Nao entrar se o preco ja tiver se afastado da entrada, se houver sweep sem continuacao, se o BTC estiver contra a direcao ou se o volume confirmar exaustao.",
    invalidation: trade?.stopLoss
      ? `A tese fica invalidada no stop tecnico em ${fp(trade.stopLoss)}. Atingiu esse nivel, a leitura falhou.`
      : "Sem stop tecnico valido; por regra, nao executar.",
    requiredConfirmation: smc?.bos || smc?.choch
      ? "Exigir fechamento mantendo BOS/CHoCH, volume coerente e ausencia de bloqueio macro antes de executar."
      : "Exigir novo BOS/CHoCH ou rejeicao clara em OB/FVG antes de transformar radar em entrada."
  };

  // 4. Trade Contextualization
  switch (tradeContext) {
    case 'COUNTER_TREND_BOUNCE':
      reasoning.tradeContextLabel = "REPIQUE (CONTRA-TENDÊNCIA 4H)";
      reasoning.tradeContextWarning = "⚠️ OPERAÇÃO DE RISCO: Você está operando contra a tendência macro. Entre com metade do risco e busque alvos curtos no TP1.";
      break;
    case 'FOLLOW_TREND':
      reasoning.tradeContextLabel = "ALINHADO COM TENDÊNCIA";
      reasoning.tradeContextWarning = "🚀 ALTA PROBABILIDADE: A estrutura de 1H está alinhada com o 4H e Diário. É o cenário ideal para carregar a posição até o TP2.";
      break;
    default:
      reasoning.tradeContextLabel = "ANÁLISE DE FLUXO";
      reasoning.tradeContextWarning = "Operação baseada em confluência técnica local. Monitore o BTC para garantir alinhamento macro.";
  }

  return reasoning;
}

/**
 * GERAÇÃO DE DADOS PARA O COCKPIT DE DECISÃO (v3.0)
 * Transforma dados técnicos em insights acionáveis e didáticos.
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
    structure: smc.trend === 'bullish' ? 'Tendência de Alta (HH + HL)' : smc.trend === 'bearish' ? 'Tendência de Baixa (LH + LL)' : 'Lateralização (Ranging)',
    ema50Status: price > currentEma50 ? `Acima da EMA 50 (${distEma50.toFixed(2)}%)` : `Abaixo da EMA 50 (${distEma50.toFixed(2)}%)`,
    atrStretch: stretchFactor > 2.5 ? 'Esticado (Pullback iminente)' : stretchFactor > 1.5 ? 'Moderado' : 'Saudável',
    proximityToResistance: smc.lastHigh ? `${((smc.lastHigh - price) / price * 100).toFixed(2)}%` : 'n/a',
    proximityToSupport: smc.lastLow ? `${((price - smc.lastLow) / price * 100).toFixed(2)}%` : 'n/a',
  };

  // 2. ZONAS OPERACIONAIS
  // ✅ FIX V3.0: Usar Zonas de Liquidez reais e Order Blocks do motor SMC
  const bullishOB = stage3?.orderBlocks?.find(ob => ob.type === 'bullish');
  const bearishOB = stage3?.orderBlocks?.find(ob => ob.type === 'bearish');
  
  const buyZone = {
    range: bullishOB ? `${fp(bullishOB.bottom)} – ${fp(bullishOB.top)}` : `${fp(currentEma50 * 0.995)} – ${fp(currentEma50 * 1.005)}`,
    reason: bullishOB ? 'Order Block de Alta (SMC)' : 'Pullback Dinâmico (EMA 50)'
  };
  const sellZone = {
    range: bearishOB ? `${fp(bearishOB.bottom)} – ${fp(bearishOB.top)}` : `${fp(smc.lastHigh * 0.998)} – ${fp(smc.lastHigh * 1.005)}`,
    reason: bearishOB ? 'Order Block de Baixa (SMC)' : 'Resistência Estrutural'
  };

  // 3. LEITURA DOS INDICADORES E FLUXO
  const rsi = indicators.rsi;
  const volumeMomentumStatus = instFlow?.volumeMomentumBullish ? 'Pressão Compradora' : instFlow?.volumeMomentumBearish ? 'Pressão Vendedora' : 'Neutro/Absorção';
  
  const indicatorReading = {
    rsi: {
      value: rsi.toFixed(1),
      interpretation: rsi > 70 ? 'Sobrecompra (Exaustão)' : rsi > 60 ? 'Força Moderada' : rsi < 30 ? 'Sobrevenda (Absorção)' : 'Neutro'
    },
    macd: {
      status: indicators.macdHistogram > 0 ? 'Histograma Positivo' : 'Histograma Negativo',
      momentum: Math.abs(indicators.macdHistogram) > Math.abs(indicators.macdHistogramPrev) ? 'Acelerando' : 'Desacelerando'
    },
    volume: {
      status: volumeMomentumStatus,
      continuity: lastCandle.volume > (klines.slice(-20).reduce((a, b) => a + b.volume, 0) / 20) ? 'Forte' : 'Fraco'
    }
  };

  // 4. ALERTAS DE RISCO
  const alerts = [];
  if (stretchFactor > 2.5) alerts.push({ type: 'RISK', message: 'Preço esticado (ATR alto)' });
  if (lastCandle.volume < prevCandle.volume && Math.abs(lastCandle.close - lastCandle.open) > Math.abs(prevCandle.close - prevCandle.open)) {
    alerts.push({ type: 'WARNING', message: 'Volume não confirma movimento (Esforço vs Resultado)' });
  }
  if (smc.choch) alerts.push({ type: 'INFO', message: 'Mudança de caráter detectada (CHoCH)' });
  if (alerts.length === 0) alerts.push({ type: 'SAFE', message: 'Condições estáveis' });

  // 5. LEITURA INSTITUCIONAL (SMC)
  // ✅ FIX V3.0: Usar zonas de liquidez mapeadas pelo stage2
  const liqRes = stage2_exec?.liquidityZones?.find(z => z.type === 'resistance');
  const liqSup = stage2_exec?.liquidityZones?.find(z => z.type === 'support');
  
  const liquidityAbove = liqRes ? liqRes.price : smc.lastHigh || (price * 1.05);
  const liquidityBelow = liqSup ? liqSup.price : smc.lastLow || (price * 0.95);

  const institutional = {
    liquidityAbove: fp(liquidityAbove),
    liquidityBelow: fp(liquidityBelow),
    lastMovement: smc.choch ? 'ChoCH (Reversão)' : smc.bos ? 'BOS (Continuidade)' : 'Acumulação/Distribuição',
    sweep: smc.lastSweep ? `Sweep de Liquidez em ${fp(smc.lastSweep.price)}` : 'Sem sweep recente'
  };

  // 6. SUGESTÃO DE TRADE (PLANO)
  // ✅ FIX V3.0: Usar entradas e alvos dinâmicos calculados pelo motor de IA
  const tradeAction = scoreObj.rawScore >= 8 
    ? (aiResult?.signal === 'LONG' ? 'BUSCAR COMPRA' : aiResult?.signal === 'SHORT' ? 'BUSCAR VENDA' : 'AGUARDAR') 
    : 'AGUARDAR MELHOR CONTEXTO';

  const tradePlan = {
    action: tradeAction,
    idealEntry: aiResult?.entry ? fp(aiResult.entry) : smc.trend === 'bullish' ? fp(currentEma50) : fp(smc.lastHigh),
    tp: aiResult?.takeProfit1 ? fp(aiResult.takeProfit1) : fp(price * (smc.trend === 'bullish' ? 1.05 : 0.95)),
    sl: aiResult?.stopLoss ? fp(aiResult.stopLoss) : fp(price * (smc.trend === 'bullish' ? 0.97 : 1.03)),
    confirmation: aiResult?.signal ? `Invalidação se violar ${aiResult?.stopLoss ? fp(aiResult.stopLoss) : 'SL'}` : 'Aguardar rejeição em zona alvo'
  };

  // 7. SCORE EXPLICADO
  const scoreBreakdown = [
    { label: 'Tendência Alinhada', value: smc.trend === htfBias.stage1_4h.trend ? '+2.0' : '-1.0' },
    { label: 'Estrutura SMC', value: smc.choch ? '+1.5' : smc.bos ? '+1.0' : '0.0' },
    { label: 'Fluxo Institucional', value: (instFlow?.volumeMomentumBullish || instFlow?.volumeMomentumBearish) ? '+0.5' : '0.0' },
    { label: 'Esticamento (ATR)', value: stretchFactor > 2.0 ? '-0.7' : '+0.5' }
  ];

  return {
    context,
    zones: { buyZone, sellZone, neutralZone: { range: 'Região Atual', status: 'Risco Médio/Alto' } },
    indicators: indicatorReading,
    alerts,
    institutional,
    tradePlan,
    scoreBreakdown,
    finalScore: scoreObj.rawScore.toFixed(1)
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
