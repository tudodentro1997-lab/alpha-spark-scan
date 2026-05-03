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

  if (instFlow?.cvdBullish || instFlow?.cvdBearish) {
    moveText += `A agressão no CVD (Cumulative Volume Delta) confirma que há participação institucional ativa na direção do sinal. `;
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
