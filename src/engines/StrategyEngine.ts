import { IndicatorData } from './IndicatorsEngine';
import { Kline } from './utils';

export class StrategyEngine {
  /**
   * 🟢 LONG:
   * 1. EMA9 cruzou acima da EMA21 neste candle
   * 2. close > ema200
   * 3. close > ema9 E close > ema21
   * 4. volume > avgVolume20
   * 
   * 🔴 SHORT:
   * 1. EMA9 cruzou abaixo da EMA21 neste candle
   * 2. close < ema200
   * 3. close < ema9 E close < ema21
   * 4. volume > avgVolume20
   */
  public process(
    currentIndicators: IndicatorData,
    prevIndicators: IndicatorData,
    kline: Kline
  ): { direction: 'LONG' | 'SHORT' | null } {
    const { close, volume } = kline;
    const { ema9, ema21, ema200, avgVolume20 } = currentIndicators;
    const { ema9: prevEma9, ema21: prevEma21 } = prevIndicators;

    const crossUp = prevEma9 <= prevEma21 && ema9 > ema21;
    const crossDown = prevEma9 >= prevEma21 && ema9 < ema21;

    // LONG Conditions
    const longCond1 = crossUp;
    const longCond2 = close > ema200;
    const longCond3 = close > ema9 && close > ema21;
    const longCond4 = volume > avgVolume20;

    if (longCond1 && longCond2 && longCond3 && longCond4) {
      return { direction: 'LONG' };
    }

    // SHORT Conditions
    const shortCond1 = crossDown;
    const shortCond2 = close < ema200;
    const shortCond3 = close < ema9 && close < ema21;
    const shortCond4 = volume > avgVolume20;

    if (shortCond1 && shortCond2 && shortCond3 && shortCond4) {
      return { direction: 'SHORT' };
    }

    return { direction: null };
  }
}
