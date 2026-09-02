import { type Kline } from "@/services/marketData";

export interface ProjectionPoint {
  time: number;
  price: number;
  index: number;
}

export interface BTCCompassProjectionResult {
  scenario: string;
  direction: "LONG" | "SHORT" | "NEUTRAL";
  target: number;
  invalidation: number;
  confidence: number;
  explanation: string;
  points: ProjectionPoint[];
}

/**
 * Motor técnico de prospecção do BTC Compass.
 * Calcula matematicamente a trajetória futura de preços e retorna pontos projetados com tempo e preço.
 */
export function generateBTCCompassProjection(
  candles: Kline[],
  timeframe: string,
  support: number,
  resistance: number,
  trendStatus = "NEUTRAL",
  atr: number,
  volumeRatio: number,
  rsi: number
): BTCCompassProjectionResult {
  const lastIndex = candles.length - 1;
  const lastCandle = candles[lastIndex];
  const lastClose = lastCandle ? lastCandle.close : 0;
  const lastTime = lastCandle ? lastCandle.time : Date.now();

  // Mapeamento de duração de vela para timestamps futuros
  const tfLower = timeframe.toLowerCase();
  const msPerPeriod = 
    tfLower === "4h" ? 4 * 60 * 60 * 1000 :
    tfLower === "1d" ? 24 * 60 * 60 * 1000 :
    tfLower === "1w" ? 7 * 24 * 60 * 60 * 1000 :
    tfLower === "1m" ? 30 * 24 * 60 * 60 * 1000 :
    4 * 60 * 60 * 1000;

  // Normalização da tendência
  const isBullTrend = trendStatus === "BULLISH";
  const isBearTrend = trendStatus === "BEARISH";

  let scenario = "Consolidação";
  let direction: "LONG" | "SHORT" | "NEUTRAL" = "NEUTRAL";
  let target = lastClose;
  let invalidation = lastClose;
  let confidence = 40;
  let explanation = "";

  // Auxiliar para preencher o array de pontos futuros com tempos reais
  const buildPoints = (prices: number[]): ProjectionPoint[] => {
    // Começa exatamente no último candle real
    const resultPoints: ProjectionPoint[] = [{ time: lastTime, price: lastClose, index: lastIndex }];
    
    prices.forEach((p, offsetIndex) => {
      const stepIndex = lastIndex + 1 + offsetIndex;
      const stepTime = lastTime + (offsetIndex + 1) * msPerPeriod;
      resultPoints.push({ time: stepTime, price: p, index: stepIndex });
    });
    
    return resultPoints;
  };

  // 1. Cenário de exaustão de sobrevenda (RSI <= 33)
  if (rsi <= 33) {
    scenario = "Rebote Técnico de Sobrevenda";
    direction = "LONG";
    const targetPrice = lastClose + 1.8 * atr;
    target = targetPrice;
    invalidation = Math.min(support, lastClose - 1.2 * atr);
    confidence = Math.round(Math.max(50, 100 - rsi));
    explanation = `Indicadores indicam forte sobrevenda (RSI em ${rsi.toFixed(1)}). Expectativa de sweep no suporte de $${Math.round(support).toLocaleString("pt-BR")} seguido por reversão de repique em direção aos alvos superiores.`;
    
    return {
      scenario,
      direction,
      target,
      invalidation,
      confidence,
      explanation,
      points: buildPoints([
        lastClose - 0.22 * atr, // varredura de fundo
        lastClose + 0.6 * atr, // impulso inicial
        lastClose + 0.4 * atr, // fundo mais alto
        lastClose + 1.2 * atr, // onda de continuação
        targetPrice // alvo atingido
      ])
    };
  }

  // 2. Cenário de exaustão de sobrecompra (RSI >= 67)
  if (rsi >= 67) {
    scenario = "Correção de Sobrecompra / Rejeição de Topo";
    direction = "SHORT";
    const targetPrice = lastClose - 1.8 * atr;
    target = targetPrice;
    invalidation = Math.max(resistance, lastClose + 1.2 * atr);
    confidence = Math.round(Math.max(50, rsi - 30));
    explanation = `BTC sobrecarregado na compra (RSI em ${rsi.toFixed(1)}). A estrutura sugere distribuição no topo próximo à resistência de $${Math.round(resistance).toLocaleString("pt-BR")}, abrindo espaço para correção de pullback.`;

    return {
      scenario,
      direction,
      target,
      invalidation,
      confidence,
      explanation,
      points: buildPoints([
        lastClose + 0.22 * atr, // topo final
        lastClose - 0.6 * atr, // recuo inicial
        lastClose - 0.4 * atr, // topo mais baixo
        lastClose - 1.2 * atr, // queda corretiva
        targetPrice // alvo de recuo atingido
      ])
    };
  }

  // 3. Rompimento de Resistência (Breakout)
  if (isBullTrend && lastClose >= resistance - 1.2 * atr && volumeRatio >= 1.1) {
    scenario = "Rompimento Confirmado de Resistência";
    direction = "LONG";
    const targetPrice = resistance + 2.5 * atr;
    target = targetPrice;
    invalidation = support;
    confidence = Math.min(88, Math.round(60 + volumeRatio * 8));
    explanation = `Pressão compradora relevante perto do topo em $${Math.round(resistance).toLocaleString("pt-BR")}. O volume comprador superou as médias, apontando para breakout e aceleração em busca de novos patamares de preço.`;

    return {
      scenario,
      direction,
      target,
      invalidation,
      confidence,
      explanation,
      points: buildPoints([
        resistance + 0.6 * atr, // pico do rompimento
        resistance + 0.2 * atr, // reteste de suporte
        resistance + 1.3 * atr, // aceleração
        targetPrice // topo do canal atingido
      ])
    };
  }

  // 4. Perda de Suporte (Breakdown)
  if (isBearTrend && lastClose <= support + 1.2 * atr && volumeRatio >= 1.1) {
    scenario = "Perda Confirmada de Suporte (Breakdown)";
    direction = "SHORT";
    const targetPrice = Math.max(0, support - 2.5 * atr);
    target = targetPrice;
    invalidation = resistance;
    confidence = Math.min(88, Math.round(60 + volumeRatio * 8));
    explanation = `Perda eminente da barreira compradora em $${Math.round(support).toLocaleString("pt-BR")}. O volume vendedor está acelerando e as médias móveis inclinam para baixo, gerando canal descendente livre até os próximos alvos de fundo.`;

    return {
      scenario,
      direction,
      target,
      invalidation,
      confidence,
      explanation,
      points: buildPoints([
        support - 0.6 * atr, // queda inicial
        support - 0.2 * atr, // reteste da perda
        support - 1.3 * atr, // continuação
        targetPrice // alvo do breakdown
      ])
    };
  }

  // 5. Pullback em Tendência de Alta
  if (isBullTrend) {
    scenario = "Pullback de Alta / Suporte de Média";
    direction = "LONG";
    target = resistance;
    invalidation = Math.max(support, lastClose - 1.5 * atr);
    confidence = 68;
    explanation = `Correção normal dentro da estrutura de alta. O BTC recuou até a região de médias para capturar liquidez de suporte. A leitura favorece a defesa compradora e retomada em direção ao topo.`;

    return {
      scenario,
      direction,
      target,
      invalidation,
      confidence,
      explanation,
      points: buildPoints([
        lastClose - 0.15 * atr, // exaustão de fundo
        lastClose + (resistance - lastClose) * 0.4, // repique
        lastClose + (resistance - lastClose) * 0.25, // fundo mais alto
        resistance // reteste do topo
      ])
    };
  }

  // 6. Repique em Tendência de Baixa
  if (isBearTrend) {
    scenario = "Repique Técnico em Resistência";
    direction = "SHORT";
    target = support;
    invalidation = Math.min(resistance, lastClose + 1.5 * atr);
    confidence = 68;
    explanation = `Movimento corretivo temporário em tendência de baixa. O preço tende a buscar as médias para reteste de resistência dinâmica antes de sofrer nova rejeição e testar os fundos do canal.`;

    return {
      scenario,
      direction,
      target,
      invalidation,
      confidence,
      explanation,
      points: buildPoints([
        lastClose + 0.15 * atr, // topo do repique
        lastClose - (lastClose - support) * 0.4, // queda
        lastClose - (lastClose - support) * 0.25, // topo descendente
        support // reteste do fundo
      ])
    };
  }

  // 7. Consolidação Lateral Neutra (Default)
  scenario = "Consolidação Lateral (Range)";
  direction = "NEUTRAL";
  target = lastClose;
  invalidation = resistance;
  confidence = 42;
  explanation = `O ativo permanece oscilando dentro de um canal lateral sem rompimento de extremidades em $${Math.round(support).toLocaleString("pt-BR")} e $${Math.round(resistance).toLocaleString("pt-BR")}. O RSI neutro sinaliza equilíbrio e favorece movimentos em zigue-zague.`;

  const mid = (support + resistance) / 2;
  const goDownFirst = lastClose > mid;

  return {
    scenario,
    direction,
    target,
    invalidation,
    confidence,
    explanation,
    points: buildPoints(
      goDownFirst
        ? [
            lastClose - (lastClose - support) * 0.4,
            lastClose - (lastClose - support) * 0.15,
            lastClose - (lastClose - support) * 0.55,
            mid
          ]
        : [
            lastClose + (resistance - lastClose) * 0.4,
            lastClose + (resistance - lastClose) * 0.15,
            lastClose + (resistance - lastClose) * 0.55,
            mid
          ]
    )
  };
}
