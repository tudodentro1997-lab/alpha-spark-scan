/**
 * Detailed Strategic Reasoning Engine - Smart Money Edition
 * Generates descriptive text based on SMC (Order Blocks, FVG, Liquidity)
 * and premium visualizations for the trading desk cockpit.
 */

import { calcEMA, calcATR } from './indicators.js';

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
    if (Number.isFinite(indicators.rsi)) {
      if (indicators.rsi > 70) reasoning.indicatorExplanations.push(`RSI (${indicators.rsi.toFixed(1)}): Sobrecompra pela convencao do indicador; nao identifica participantes nem confirma reversao.`);
      else if (indicators.rsi < 30) reasoning.indicatorExplanations.push(`RSI (${indicators.rsi.toFixed(1)}): Sobrevenda pela convencao do indicador; nao comprova acumulacao ou exaustao macro.`);
      else reasoning.indicatorExplanations.push(`RSI (${indicators.rsi.toFixed(1)}): Momentum equilibrado. Sem sinais de exaustão extrema imediata, favorecendo a continuidade da estrutura local.`);
    }

    if (indicators.macdHistogram !== undefined && indicators.macdHistogram !== null) {
      if (indicators.macdHistogram > 0) reasoning.indicatorExplanations.push('MACD: histograma positivo; proxy de momentum, nao medida de agressao ou identidade de participantes.');
      else reasoning.indicatorExplanations.push('MACD: histograma nao positivo; proxy de momentum, nao prova de distribuicao ou fluxo de varejo.');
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
    moveText += 'mudanca de carater (CHOCH) identificada pelo modelo de estrutura. E uma hipotese de transicao, nao prova de ordens institucionais. ';
  } else if (smc?.bos) {
    moveText += `quebra de estrutura (BOS) observada em preco; contexto ${isBullish ? 'de alta' : 'de baixa'}, sem identificar compradores ou vendedores. `;
  } else {
    moveText += 'leitura heuristica de preco, zonas e volume; ausencia de rompimento nao constitui confirmacao de entrada. ';
  }

  if (instFlow?.volumeMomentumBullish || instFlow?.volumeMomentumBearish) {
    moveText += `A leitura de volume sugere pressão na direção observada; esse dado, isoladamente, não confirma a continuidade do movimento. `;
  }

  if (scoreData?.score >= 7.5) {
    moveText += `A leitura reúne sinais técnicos de diferentes componentes. O alinhamento entre eles não representa uma probabilidade validada de resultado. `;
  }

  reasoning.movementReasoning = moveText;

  // 2. DETAILED TARGETS & SL EXPLANATIONS
  if (slVal && entryVal) {
    const riskPrice = Math.abs(entryVal - slVal);
    
    // Stop Loss Explanation
    let slExpl = `O stop indicado nesta leitura está em ${fp(slVal)} `;
    const distSlPct = ((riskPrice / entryVal) * 100).toFixed(2);
    
    if (isLongTrade) {
      slExpl += `(-${distSlPct}% da entrada), abaixo do nível estrutural considerado pelo modelo. Se o preço alcançar essa região, a hipótese de alta usada nesta análise deixa de se aplicar. A execução pode diferir por slippage, gaps e condições da corretora.`;
    } else {
      slExpl += `(+${distSlPct}% da entrada), acima do nível estrutural considerado pelo modelo. Se o preço alcançar essa região, a hipótese de baixa usada nesta análise deixa de se aplicar. A execução pode diferir por slippage, gaps e condições da corretora.`;
    }
    reasoning.operationalPlan.stopLossExplanation = slExpl;

    // Entry Explanation
    let entExpl = `A zona de entrada indicada nesta leitura está em ${fp(entryVal)} `;
    if (isLongTrade) {
      entExpl += `com base nos níveis técnicos observados. O preço pode não alcançar essa região e a execução pode ocorrer em condições diferentes das simuladas.`;
    } else {
      entExpl += `com base nos níveis técnicos observados. O preço pode não alcançar essa região e a execução pode ocorrer em condições diferentes das simuladas.`;
    }
    reasoning.operationalPlan.entryExplanation = entExpl;

    // Take Profits Explanation
    let tpExpl = `Os alvos abaixo são níveis técnicos estimados; o preço pode não alcançá-los e eles não garantem lucro. Custos e execução podem alterar o resultado.\n`;
    
    if (tp1Val) {
      const tp1Reward = Math.abs(tp1Val - entryVal);
      const rr1 = (tp1Reward / riskPrice).toFixed(2);
      reasoning.riskRewardRatio.tp1 = `1:${rr1}`;
      
      tpExpl += `• **TP1 em ${fp(tp1Val)} (R:R teórico ${reasoning.riskRewardRatio.tp1}):** primeiro alvo técnico indicado pelo modelo. A regra de redução parcial e eventual ajuste do stop deve ser conferida no plano de operação. Mesmo após um ajuste, permanecem riscos de execução, custos e gaps.\n`;
    }
    
    if (tp2Val) {
      const tp2Reward = Math.abs(tp2Val - entryVal);
      const rr2 = (tp2Reward / riskPrice).toFixed(2);
      reasoning.riskRewardRatio.tp2 = `1:${rr2}`;
      
      tpExpl += `• **TP2 em ${fp(tp2Val)} (R:R teórico ${reasoning.riskRewardRatio.tp2}):** alvo técnico adicional indicado pelo modelo. Não há probabilidade validada de atingimento.\n`;
    }
    
    if (tp3Val) {
      const tp3Reward = Math.abs(tp3Val - entryVal);
      const rr3 = (tp3Reward / riskPrice).toFixed(2);
      reasoning.riskRewardRatio.tp3 = `1:${rr3}`;
      
      tpExpl += `• **TP3 em ${fp(tp3Val)} (R:R teórico ${reasoning.riskRewardRatio.tp3}):** alvo mais distante, sujeito às condições de volatilidade e liquidez. Não representa retorno esperado.\n`;
    }

    reasoning.riskRewardRatio.average = null;
    tpExpl += '\nR:R de cada alvo e apenas geometrico, antes de custos. Media ponderada indisponivel sem a distribuicao efetiva das parciais.';
    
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
 🎯 TP3 : ${tp3Val ? fp(tp3Val) : "n/a"} | R:R ${reasoning.riskRewardRatio.tp3}
 🎯 TP2 : ${tp2Val ? fp(tp2Val) : "n/a"} | R:R ${reasoning.riskRewardRatio.tp2}
 🎯 TP1 : ${tp1Val ? fp(tp1Val) : "n/a"} | R:R ${reasoning.riskRewardRatio.tp1}
--------------------------------------------------------------------------
 🟢 ZONA DE ENTRADA     : ${fp(entryVal)} | Nivel indicado no plano
--------------------------------------------------------------------------
 🔴 STOP LOSS (Invalida): ${fp(slVal)} | Invalida a hipotese tecnica
${cardBorder}
 📊 Parciais, risco e break-even: consultar o plano de gestao autorizado.
${cardBorder}
`;
  }

  // 5. Cenários Detalhados (CONDIÇÕES TÉCNICAS)
  const mainRes = structure?.resistances?.[0];
  const mainSup = structure?.supports?.[0];

  // ALTA
  let bullText = "CENÁRIO COMPRADOR: O viés de alta se consolida se: ";
  if (mainRes && mainRes > price) {
    bullText += `1. Fechamento de corpo acima da resistencia estimada em ${fp(mainRes)}. `;
  } else {
    bullText += `1. Defesa de suporte por candle fechado na regiao de ${fp(price)}; absorcao permanece hipotese sem fluxo de agressores valido. `;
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
  bearText += '2. Confirmar perda de suporte/momentum; CVD, quando valido e identificado, e evidencia complementar, nao identidade institucional.';
  reasoning.bearishConditions = bearText;

  const direction = isLongTrade ? "LONG" : isShortTrade ? "SHORT" : "NO_TRADE";
  reasoning.operationalPlan.whyEnter = direction === "NO_TRADE"
    ? "Não há entrada recomendada no momento. Aguarde alinhamento das variáveis macro/micro de SMC."
    : `Entrar somente na zona de gatilho em ${fp(entryVal)}. Exija que o volume valide a estrutura de liquidez na entrada.`;
  
  reasoning.operationalPlan.whyNotEnter = direction === "NO_TRADE"
    ? "Risco de whipsaw (violinação) alto por lateralização ou BTC hostil."
    : 'Respeitar os blockers e o timing do trace oficial. Nenhum limiar adicional e autorizado por esta explicacao textual.';
  
  reasoning.operationalPlan.invalidation = slVal
    ? `A hipótese técnica deixa de valer se o preço atingir o stop indicado em ${fp(slVal)}.`
    : "Não há nível de invalidação definido; avalie o risco antes de considerar qualquer operação.";

  reasoning.operationalPlan.requiredConfirmation = smc?.bos || smc?.choch
    ? "Acompanhe se o fechamento mantém a mudança de estrutura e se o volume oferece confirmação."
    : "Aguarde confirmação do preço na região observada; a aproximação, por si só, não confirma a hipótese.";

  // 6. Trade Contextualization
  switch (tradeContext) {
    case 'COUNTER_TREND_BOUNCE':
      reasoning.tradeContextLabel = "Movimento contrário ao contexto de prazo maior";
      reasoning.tradeContextWarning = "Esta leitura contraria o contexto de prazo maior e pode ter risco elevado. Revise exposição, stop e limite de perda.";
      break;
    case 'FOLLOW_TREND':
      reasoning.tradeContextLabel = "Alinhado ao contexto de prazo maior";
      reasoning.tradeContextWarning = "O alinhamento observado não garante continuidade. Reavalie a leitura se o preço ou o contexto mudar.";
      break;
    default:
      reasoning.tradeContextLabel = "OPERAÇÃO CONFLUENTE LOCAL";
      reasoning.tradeContextWarning = "A leitura considera condições locais. Mudanças no mercado mais amplo podem invalidá-la.";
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
  const currentEma50 = calcEMA(closes, 50)?.at(-1) ?? null;
  const distEma50 = currentEma50 > 0 ? ((price - currentEma50) / currentEma50) * 100 : null;
  
  const atr = calcATR(klines, 14);
  const stretchFactor = currentEma50 > 0 && atr > 0 ? Math.abs(price - currentEma50) / atr : null;

  const context = {
    structure: smc.trend === 'bullish' ? 'Tendência de Alta Forte (HH + HL)' : smc.trend === 'bearish' ? 'Tendência de Baixa Dominante (LH + LL)' : 'Lateralização Estrita (Ranging)',
    ema50Status: distEma50 === null ? 'EMA50 indisponivel' : price > currentEma50 ? `Acima da EMA 50 (Alta) | Afastamento: +${distEma50.toFixed(2)}%` : `Abaixo da EMA 50 (Baixa) | Afastamento: ${distEma50.toFixed(2)}%`,
    atrStretch: stretchFactor === null ? 'Indisponivel sem EMA50/ATR' : stretchFactor > 2.5 ? 'Esticado / Risco Alto de Pullback' : stretchFactor > 1.5 ? 'Moderado / Expansão Saudável' : 'Estável / Próximo do Preço Médio',
    proximityToResistance: smc.lastHigh ? `${((smc.lastHigh - price) / price * 100).toFixed(2)}%` : 'n/a',
    proximityToSupport: smc.lastLow ? `${((price - smc.lastLow) / price * 100).toFixed(2)}%` : 'n/a',
  };

  // 2. ZONAS OPERACIONAIS
  const bullishOB = stage3?.orderBlocks?.find(ob => ob.type === 'bullish');
  const bearishOB = stage3?.orderBlocks?.find(ob => ob.type === 'bearish');
  
  const buyZone = {
    range: bullishOB ? `${fp(bullishOB.bottom)} – ${fp(bullishOB.top)}` : 'Indisponivel sem zona observada',
    reason: bullishOB ? 'Zona OB estimada por OHLCV; nao comprova defesa ou ordens' : 'Nenhuma zona de compra observada'
  };
  const sellZone = {
    range: bearishOB ? `${fp(bearishOB.bottom)} – ${fp(bearishOB.top)}` : 'Indisponivel sem zona observada',
    reason: bearishOB ? 'Zona OB estimada por OHLCV; nao comprova defesa ou ordens' : 'Nenhuma zona de venda observada'
  };

  // 3. LEITURA DOS INDICADORES E FLUXO
  const rsi = indicators.rsi;
  const volumeMomentumStatus = instFlow?.volumeMomentumBullish ? 'Proxy OHLCV de alta' : instFlow?.volumeMomentumBearish ? 'Proxy OHLCV de baixa' : 'Proxy sem direcao; absorcao nao demonstrada';
  
  const indicatorReading = {
    rsi: {
      value: Number.isFinite(rsi) ? rsi.toFixed(1) : 'N/D',
      interpretation: !Number.isFinite(rsi) ? 'Indisponivel' : rsi > 70 ? 'Sobrecompra pela convencao RSI' : rsi > 60 ? 'Momentum de Alta Ativo' : rsi < 30 ? 'Sobrevenda pela convencao RSI' : 'Momentum Neutro / Equilibrado'
    },
    macd: {
      status: !Number.isFinite(indicators.macdHistogram) ? 'Indisponivel' : indicators.macdHistogram > 0 ? 'Histograma positivo' : 'Histograma nao positivo',
      momentum: !Number.isFinite(indicators.macdHistogram) || !Number.isFinite(indicators.macdHistogramPrev) ? 'Indisponivel' : Math.abs(indicators.macdHistogram) > Math.abs(indicators.macdHistogramPrev) ? 'Magnitude crescendo' : 'Magnitude decrescendo'
    },
    volume: {
      status: volumeMomentumStatus,
      continuity: lastCandle.volume > (klines.slice(-20).reduce((a, b) => a + b.volume, 0) / 20) ? 'Volume acima da média recente' : 'Volume abaixo da média recente'
    }
  };

  // 4. ALERTAS DE RISCO
  const alerts = [];
  if (stretchFactor > 2.5) alerts.push({ type: 'RISK', message: 'O preço está afastado da faixa recente de volatilidade. Isso pode aumentar oscilações, mas não prevê reversão.' });
  if (lastCandle.volume < prevCandle.volume && Math.abs(lastCandle.close - lastCandle.open) > Math.abs(prevCandle.close - prevCandle.open)) {
    alerts.push({ type: 'WARNING', message: 'Divergência de esforço vs resultado: vela longa com volume baixo.' });
  }
  if (smc.choch) alerts.push({ type: 'INFO', message: 'CHOCH observado: hipotese de transicao de estrutura, nao fluxo confirmado.' });
  if (alerts.length === 0) alerts.push({ type: 'INFO', message: 'Nenhum alerta específico foi identificado. Isso não elimina o risco de mercado.' });

  // 5. LEITURA INSTITUCIONAL (SMC)
  const liqRes = stage2_exec?.liquidityZones?.find(z => z.type === 'resistance');
  const liqSup = stage2_exec?.liquidityZones?.find(z => z.type === 'support');
  
  const liquidityAbove = liqRes ? liqRes.price : smc.lastHigh || null;
  const liquidityBelow = liqSup ? liqSup.price : smc.lastLow || null;

  const institutional = {
    liquidityAbove: fp(liquidityAbove),
    liquidityBelow: fp(liquidityBelow),
    evidenceType: 'OHLCV_STRUCTURE_PROXY',
    lastMovement: smc.choch ? 'CHOCH observado' : smc.bos ? 'BOS observado' : 'Sem ruptura confirmada neste diagnostico',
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

  const rrAverage = null;

  const tradePlan = {
    action: tradeAction,
    idealEntry: fp(entryVal),
    tp: tp1Val ? fp(tp1Val) : "n/a",
    tp2: tp2Val ? fp(tp2Val) : "n/a",
    tp3: tp3Val ? fp(tp3Val) : "n/a",
    sl: slVal ? fp(slVal) : "n/a",
    riskRewardAverage: rrAverage,
    confirmation: aiResult?.signal && aiResult.signal !== 'NO_TRADE' 
      ? `Hipotese invalidada no stop ${fp(slVal)}. Alvos nao sao garantidos; parciais e break-even dependem do plano autorizado.`
      : 'Aguarde o motor central consolidar a direção estrutural.'
  };

  // 7. SCORE EXPLICADO
  const scoreBreakdown = [
    { label: 'Tendencia local/4H (observacao)', value: !smc.trend || !htfBias?.stage1_4h?.trend ? 'Indisponivel' : smc.trend === htfBias.stage1_4h.trend ? 'Alinhadas' : 'Diferentes' },
    { label: 'Estrutura (observacao)', value: smc.choch ? 'CHOCH' : smc.bos ? 'BOS' : 'Sem ruptura' },
    { label: 'Proxy de volume OHLCV (nao CVD)', value: 'Contribuicao: consultar scoreBreakdown oficial' },
    { label: 'Contribuicoes numericas', value: 'Consultar o trace oficial; este painel nao recalcula score' }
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
