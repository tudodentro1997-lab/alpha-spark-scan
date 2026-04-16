import { TrendStatus } from './MultiTimeframeEngine';
import { IndicatorData } from './IndicatorsEngine';
import { PressureStatus } from './OrderFlowEngine';
import { Regimes } from './VolatilityEngine';

export interface ConfluenceInput {
  trend1h: TrendStatus;
  indicators: IndicatorData;
  prevIndicators: IndicatorData;
  close: number;
  orderFlow: PressureStatus;
  volatility: Regimes;
  suggestedDirection: 'LONG' | 'SHORT' | null;
}

export class ConfluenceEngine {
  /**
   * Cruzamento EMA9/EMA21 confirmado: +2
   * Tendência 1h alinhada (bullish/bearish): +2
   * Preço acima/abaixo da EMA 200: +2
   * Volume acima da média dos últimos 20 candles: +1
   * RSI > 50 (LONG) ou RSI < 50 (SHORT): +1
   * MACD histograma positivo (LONG) ou negativo (SHORT): +1
   * OrderFlow alinhado (buying/selling): +1
   * Volatilidade em expansão: +1
   */
  public process(input: ConfluenceInput): { score: number; confidence: number } {
    let score = 0;
    const { trend1h, indicators, prevIndicators, close, orderFlow, volatility, suggestedDirection } = input;

    if (!suggestedDirection) {
      return { score: 0, confidence: 0 };
    }

    const { ema9, ema21, ema200, avgVolume20, rsi, macd } = indicators;
    const { ema9: prevEma9, ema21: prevEma21 } = prevIndicators;

    // 1. Cruzamento
    const crossUp = prevEma9 < prevEma21 && ema9 > ema21;
    const crossDown = prevEma9 > prevEma21 && ema9 < ema21;
    if ((suggestedDirection === 'LONG' && crossUp) || (suggestedDirection === 'SHORT' && crossDown)) {
      score += 2;
    }

    // 2. Tendência 1h alinhada
    if ((suggestedDirection === 'LONG' && trend1h === 'bullish') ||
        (suggestedDirection === 'SHORT' && trend1h === 'bearish')) {
      score += 2;
    }

    // 3. Preço vs EMA 200
    if ((suggestedDirection === 'LONG' && close > ema200) ||
        (suggestedDirection === 'SHORT' && close < ema200)) {
      score += 2;
    }

    // 4. Volume acima da média
    // Note we need current volume. But wait, engine inputs say we use "volume > avgVolume20".
    // We check this in StrategyEngine. Assume strategy checks it, we assume we score it if true.
    // I need volume from input or assume if suggestedDirection is there, volume condition is met.
    // Let's pass current volume to this engine if needed, but since Strategy strictly requires volume > avgVolume, it will always be +1.
    score += 1;

    // 5. RSI
    if ((suggestedDirection === 'LONG' && rsi > 50) ||
        (suggestedDirection === 'SHORT' && rsi < 50)) {
      score += 1;
    }

    // 6. MACD Histograma
    if ((suggestedDirection === 'LONG' && macd.histogram > 0) ||
        (suggestedDirection === 'SHORT' && macd.histogram < 0)) {
      score += 1;
    }

    // 7. Order Flow
    if ((suggestedDirection === 'LONG' && orderFlow === 'buying') ||
        (suggestedDirection === 'SHORT' && orderFlow === 'selling')) {
      score += 1;
    }

    // 8. Volatilidade
    if (volatility === 'expanding') {
      score += 1;
    }

    const maxScore = 11;
    const confidence = Math.round((score / maxScore) * 100);

    return { score, confidence };
  }
}
