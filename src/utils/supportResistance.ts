import { type Kline } from "@/services/marketData";

export interface TechnicalLevels {
  support: number;
  resistance: number;
  swingHighs: number[];
  swingLows: number[];
}

/**
 * Detecta automaticamente suportes e resistências relevantes com base em topos e fundos históricos
 */
export function detectSupportResistance(candles: Kline[], windowSize = 5): TechnicalLevels {
  const lastClose = candles[candles.length - 1]?.close || 0;
  
  if (candles.length < windowSize * 2 + 1) {
    // Fallback simples se houverem poucos candles
    const highs = candles.map(c => c.high);
    const lows = candles.map(c => c.low);
    return {
      support: Math.min(...lows) || lastClose * 0.95,
      resistance: Math.max(...highs) || lastClose * 1.05,
      swingHighs: [],
      swingLows: []
    };
  }

  const swingHighs: number[] = [];
  const swingLows: number[] = [];

  // Identifica topos e fundos locais (Swing Highs e Swing Lows)
  for (let i = windowSize; i < candles.length - windowSize; i++) {
    const currentHigh = candles[i].high;
    const currentLow = candles[i].low;

    let isHigh = true;
    let isLow = true;

    for (let j = 1; j <= windowSize; j++) {
      if (candles[i - j].high >= currentHigh || candles[i + j].high > currentHigh) {
        isHigh = false;
      }
      if (candles[i - j].low <= currentLow || candles[i + j].low < currentLow) {
        isLow = false;
      }
    }

    if (isHigh) {
      swingHighs.push(currentHigh);
    }
    if (isLow) {
      swingLows.push(currentLow);
    }
  }

  // Se não encontrar swings suficientes, pega os máximos/mínimos gerais do bloco visível
  const visibleHighs = candles.slice(-30).map(c => c.high);
  const visibleLows = candles.slice(-30).map(c => c.low);

  // Filtrar os swings que estão acima do preço atual para achar resistências
  const resistancesAbove = swingHighs.filter(h => h > lastClose).sort((a, b) => a - b);
  // Filtrar os swings que estão abaixo do preço atual para achar suportes
  const supportsBelow = swingLows.filter(l => l < lastClose).sort((a, b) => b - a);

  const resistance = resistancesAbove[0] || Math.max(...visibleHighs) || lastClose * 1.05;
  const support = supportsBelow[0] || Math.min(...visibleLows) || lastClose * 0.95;

  return {
    support,
    resistance,
    swingHighs,
    swingLows
  };
}
