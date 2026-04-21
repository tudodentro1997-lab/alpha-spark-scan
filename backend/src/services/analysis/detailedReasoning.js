/**
 * Detailed Strategic Reasoning Engine
 * Generates descriptive text for market movements and scenarios.
 */

const fp = (price) => price >= 1 ? `$${price.toFixed(2)}` : `$${price.toFixed(6)}`;

export function generateDetailedReasoning(data) {
  const { 
    symbol, 
    price, 
    trend1d, 
    trend4h, 
    indicators, 
    patterns, 
    structure, 
    trade, 
    manipulation,
    scoreData
  } = data;

  const reasoning = {
    movementReasoning: "",
    targetExplanation: "",
    bullishConditions: "",
    bearishConditions: "",
    continuationConditions: ""
  };

  // 1. Movement Reasoning
  let moveText = `O ativo ${symbol} está atualmente em uma fase de `;
  if (trend1d === "BULL") {
    moveText += "tendência de alta no gráfico diário, ";
  } else if (trend1d === "BEAR") {
    moveText += "tendência de baixa no gráfico diário, ";
  } else {
    moveText += "lateralização (acumulação/distribuição), ";
  }

  if (trend4h === "BULL") {
    moveText += "com força compradora dominante no curto prazo (4H). ";
  } else {
    moveText += "com pressão vendedora no curto prazo (4H). ";
  }

  if (indicators.rsi > 60) {
    moveText += "O RSI indica que o momentum está forte, aproximando-se de zonas de sobrecompra. ";
  } else if (indicators.rsi < 40) {
    moveText += "O RSI mostra fraqueza no momentum, aproximando-se de zonas de sobrevenda. ";
  } else {
    moveText += "O momentum (RSI) está equilibrado em zona neutra. ";
  }

  if (manipulation && manipulation.detected) {
    moveText += `Atenção: Detectamos um padrão de "${manipulation.type}", o que sugere que grandes players (Smart Money) podem estar induzindo o varejo ao erro. `;
  }

  reasoning.movementReasoning = moveText;

  // 2. Target Explanation
  if (trade && trade.tp1) {
    let targetText = `Nossos alvos foram calculados com base na volatilidade atual (ATR) e níveis institucionais de oferta e demanda. `;
    targetText += `O primeiro alvo (TP1) em ${fp(trade.tp1)} representa uma zona de resistência imediata onde esperamos realização de lucros. `;
    if (trade.tp2) {
      targetText += `O segundo alvo (TP2) em ${fp(trade.tp2)} projeta uma expansão do movimento caso a tendência se mantenha forte. `;
    }
    targetText += `O Stop Loss em ${fp(trade.stopLoss)} foi posicionado abaixo de suportes técnicos para proteger o capital contra reversões inesperadas.`;
    reasoning.targetExplanation = targetText;
  } else {
    reasoning.targetExplanation = "Aguardando definição de níveis claros de suporte e resistência para projetar alvos seguros.";
  }

  // 3. What needs to happen?
  // BULLISH
  let bullText = "Para iniciar ou confirmar um movimento de ALTA, o preço precisa: ";
  if (structure && structure.resistances && structure.resistances[0]) {
    bullText += `1. Romper e sustentar acima da resistência de ${fp(structure.resistances[0])}. `;
  } else {
    bullText += `1. Romper a máxima recente com volume crescente. `;
  }
  bullText += "2. Manter o RSI acima de 50 e as médias móveis (EMA 9/21) alinhadas para cima.";
  reasoning.bullishConditions = bullText;

  // BEARISH
  let bearText = "Para uma queda ou correção de BAIXA, é necessário: ";
  if (structure && structure.supports && structure.supports[0]) {
    bearText += `1. Perder o suporte crítico de ${fp(structure.supports[0])} com candle de corpo cheio. `;
  } else {
    bearText += `1. Perder a mínima recente com aumento de volume vendedor. `;
  }
  bearText += "2. Cruzamento das médias rápidas para baixo e RSI caindo abaixo de 40.";
  reasoning.bearishConditions = bearText;

  // CONTINUATION
  let contText = "Para continuar a TENDÊNCIA ATUAL, o preço deve: ";
  if (trend1d === "BULL") {
    contText += "Respeitar a EMA 50 como suporte e continuar fazendo topos e fundos ascendentes.";
  } else if (trend1d === "BEAR") {
    contText += "Continuar abaixo das médias principais e não romper a última resistência de topo descendente.";
  } else {
    contText += "Romper as extremidades do canal lateral com volume institucional confirmado.";
  }
  reasoning.continuationConditions = contText;

  return reasoning;
}
