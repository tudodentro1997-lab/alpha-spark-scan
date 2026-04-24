/**
 * Detailed Strategic Reasoning Engine - Smart Money Edition
 * Generates descriptive text based on SMC (Order Blocks, FVG, Liquidity)
 */

const fp = (price) => {
  if (!price || price === Infinity) return "n/a";
  return price >= 1 ? `$${price.toLocaleString()}` : `$${price.toFixed(6)}`;
};

export function generateDetailedReasoning(data) {
  const { 
    symbol, 
    price, 
    trend1d, 
    trend4h, 
    indicators, 
    structure, 
    trade, 
    scoreData 
  } = data;

  const reasoning = {
    movementReasoning: "",
    targetExplanation: "",
    bullishConditions: "",
    bearishConditions: "",
    continuationConditions: ""
  };

  const isBullish = trend4h === "BULLISH";

  // 1. Movement Reasoning
  let moveText = `O par ${symbol} apresenta uma configuração de `;
  if (isBullish) {
    moveText += `tendência de ALTA em 4H, com o preço sendo negociado acima de zonas de demanda importantes. `;
  } else {
    moveText += `tendência de BAIXA em 4H, indicando pressão vendedora dominante e busca por liquidez inferior. `;
  }

  if (scoreData.score >= 8) {
    moveText += `A confluência institucional é ALTA (Score ${scoreData.score}/10), sugerindo uma janela de oportunidade premium. `;
  } else if (scoreData.score >= 6) {
    moveText += `Existe confluência moderada, mas recomenda-se cautela com a volatilidade local. `;
  }

  if (indicators.rsi > 70) moveText += "O momentum (RSI) está em zona de exaustão de compra. ";
  else if (indicators.rsi < 30) moveText += "O momentum (RSI) indica exaustão de venda. ";

  reasoning.movementReasoning = moveText;

  // 2. Target Explanation
  if (trade && trade.tp1) {
    let targetText = `Nossos alvos são projetados em zonas de liquidez externa. `;
    targetText += `O Alvo Principal (TP1) em ${fp(trade.tp1)} coincide com uma zona de interesse institucional onde esperamos realização de lucros. `;
    targetText += `O Stop Loss em ${fp(trade.stopLoss)} está estrategicamente posicionado além da zona de invalidação da estrutura (Order Block).`;
    reasoning.targetExplanation = targetText;
  }

  // 3. What needs to happen? (Specific Prices)
  const mainRes = structure?.resistances?.[0];
  const mainSup = structure?.supports?.[0];

  // BULLISH
  let bullText = "CENÁRIO DE ALTA: Para confirmar a força compradora, o preço deve: ";
  if (mainRes) {
    bullText += `1. Romper e fechar candle acima da resistência institucional em ${fp(mainRes)}. `;
  } else {
    const maxima = isBullish ? trade?.tp1 : trade?.stopLoss;
    bullText += `1. Superar a máxima recente de resistência em ${fp(maxima || price * 1.02)} com volume institucional. `;
  }
  const supRefBull = mainSup || (isBullish ? trade?.stopLoss : trade?.tp1) || (price * 0.98);
  bullText += `2. Manter o RSI acima de 50 e respeitar a zona de demanda em ${fp(supRefBull)}.`;
  reasoning.bullishConditions = bullText;

  // BEARISH
  let bearText = "CENÁRIO DE BAIXA: Para uma correção ou reversão, é necessário: ";
  if (mainSup) {
    bearText += `1. Perder o suporte institucional em ${fp(mainSup)} com volume vendedor. `;
  } else {
    const minima = isBullish ? trade?.stopLoss : trade?.tp1;
    bearText += `1. Perder a mínima de proteção recente em ${fp(minima || price * 0.98)}. `;
  }
  bearText += `2. O RSI deve cair abaixo de 40, confirmando a perda de momentum dos compradores.`;
  reasoning.bearishConditions = bearText;

  // CONTINUATION
  const direcaoAtual = isBullish ? 'ALTA' : 'BAIXA';
  let contText = `CENÁRIO ATUAL (${direcaoAtual}): Para manter a tendência atual, o preço precisa: `;
  if (isBullish) {
    const suporteCont = mainSup || trade?.stopLoss || (price * 0.98);
    contText += `Respeitar os recuos até a zona de suporte em ${fp(suporteCont)} e continuar rompendo estruturas de topo (BOS).`;
  } else {
    const resCont = mainRes || trade?.stopLoss || (price * 1.02);
    contText += `Não romper a barreira de resistência em ${fp(resCont)} e buscar as zonas de liquidez inferior.`;
  }
  reasoning.continuationConditions = contText;

  return reasoning;
}
