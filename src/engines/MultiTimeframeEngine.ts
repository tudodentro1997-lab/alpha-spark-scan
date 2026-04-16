import { calculateEMA } from './utils';

export type TrendStatus = 'bullish' | 'bearish' | 'neutral';

export class MultiTimeframeEngine {
  public currentTrend: TrendStatus = 'neutral';

  /**
   * Processa o timeframe 1h para identificar a macro tendência
   * bullish: EMA9(1h) > EMA21(1h) E preço > EMA200(1h)
   * bearish: EMA9(1h) < EMA21(1h) E preço < EMA200(1h)
   */
  public process(closes: number[]): { trend: TrendStatus } {
    if (closes.length < 200) {
      return { trend: 'neutral' };
    }

    const ema9 = calculateEMA(closes, 9);
    const ema21 = calculateEMA(closes, 21);
    const ema200 = calculateEMA(closes, 200);

    const lastClose = closes[closes.length - 1];
    const lastEma9 = ema9[ema9.length - 1];
    const lastEma21 = ema21[ema21.length - 1];
    const lastEma200 = ema200[ema200.length - 1];

    if (lastEma9 > lastEma21 && lastClose > lastEma200) {
      this.currentTrend = 'bullish';
    } else if (lastEma9 < lastEma21 && lastClose < lastEma200) {
      this.currentTrend = 'bearish';
    } else {
      this.currentTrend = 'neutral';
    }

    return { trend: this.currentTrend };
  }
}
