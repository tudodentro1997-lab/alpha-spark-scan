import { IndicatorData } from './IndicatorsEngine';
import { Kline } from './utils';
import { TrendStatus } from './MultiTimeframeEngine';

export interface SniperSignal {
  active: boolean;
  direction: 'LONG' | 'SHORT';
  entry: number;
  stopLoss: number;
  takeProfit: number;
  confidence: {
    score: number;
    label: 'LOW' | 'MEDIUM' | 'HIGH' | 'VERY_HIGH';
  };
  type: 'SNIPER';
  timestamp: number;
}

export class SniperEngine {
  private isNum(v: unknown): v is number {
    return typeof v === 'number' && isFinite(v);
  }

  public process(
    currentPrice: number,
    indicators: IndicatorData,
    trend1h: TrendStatus,
    direction: 'LONG' | 'SHORT' | null,
    closedKlines: Kline[],
    mode: 'safe' | 'aggressive' = 'safe'
  ): SniperSignal | null {
    if (!direction || trend1h === 'neutral') return null;

    // GUARD 1: Mandatory data
    const { ema9, ema21, ema50, ema200, rsi, macd, atr, avgVolume20, bb, obv, stoch } = indicators;
    
    if (
      !this.isNum(currentPrice) ||
      !this.isNum(rsi) ||
      !this.isNum(macd.histogram) ||
      !this.isNum(ema9) ||
      !this.isNum(ema21) ||
      !this.isNum(ema50) ||
      !this.isNum(ema200) ||
      !this.isNum(atr) ||
      !this.isNum(avgVolume20)
    ) return null;

    // SETUP: EMA Alignment (Primary Filter)
    const emaAlignment = direction === 'LONG'
      ? (ema9 > ema21 && ema21 > ema50 && currentPrice > ema200)
      : (ema9 < ema21 && ema21 < ema50 && currentPrice < ema200);

    if (!emaAlignment) return null;

    // SETUP CONDITIONS (Scoring)
    const rsiOk = direction === 'LONG' ? (rsi > 45 && rsi < 68) : (rsi < 55 && rsi > 32);
    const macdOk = direction === 'LONG' ? macd.histogram > 0 : macd.histogram < 0;
    const obvConfirms = obv ? (direction === 'LONG' ? obv.trend === 'Crescente' : obv.trend === 'Decrescente') : false;
    const bbOk = bb ? !bb.isNearMiddle : true;
    const stochOk = stoch ? (direction === 'LONG' ? stoch.k > stoch.d && stoch.k < 80 : stoch.k < stoch.d && stoch.k > 20) : false;

    const conditions = [emaAlignment, rsiOk, macdOk, obvConfirms, bbOk, stochOk];
    const passed = conditions.filter(Boolean).length;
    
    if (passed < 3) return null;

    // GATILHO: Pullback Trigger (Candle fechado)
    const triggered = this.detectPullbackTrigger(direction, closedKlines, ema9, ema21, avgVolume20);
    if (!triggered) return null;

    // RISK MANAGEMENT
    const atrFactor = mode === 'aggressive' ? 1.2 : 1.5;
    const rrrFactor = mode === 'aggressive' ? 2.5 : 3.0;

    let stopLoss: number;
    let takeProfit: number;

    if (direction === 'LONG') {
      const emaStop = ema21 * 0.997;
      const atrStop = currentPrice - (atr * atrFactor);
      stopLoss = Math.min(emaStop, atrStop);
      const risk = currentPrice - stopLoss;
      if (risk <= 0) return null;
      takeProfit = currentPrice + (risk * rrrFactor);
    } else {
      const emaStop = ema21 * 1.003;
      const atrStop = currentPrice + (atr * atrFactor);
      stopLoss = Math.max(emaStop, atrStop);
      const risk = stopLoss - currentPrice;
      if (risk <= 0) return null;
      takeProfit = currentPrice - (risk * rrrFactor);
    }

    const reward = Math.abs(takeProfit - currentPrice);
    const risk = Math.abs(currentPrice - stopLoss);
    const rrr = reward / risk;

    if (rrr < 2) return null;

    // CONFIDENCE
    const score = Math.round((passed / conditions.length) * 100);
    const label = score >= 80 ? 'VERY_HIGH' : score >= 60 ? 'HIGH' : score >= 40 ? 'MEDIUM' : 'LOW';

    return {
      active: true,
      direction,
      entry: currentPrice,
      stopLoss,
      takeProfit,
      confidence: { score, label },
      type: 'SNIPER',
      timestamp: Date.now()
    };
  }

  private detectPullbackTrigger(
    direction: 'LONG' | 'SHORT',
    closedKlines: Kline[],
    ema9: number,
    ema21: number,
    avgVolume: number
  ): boolean {
    if (closedKlines.length < 3) return false;
    
    const candle = closedKlines[closedKlines.length - 1];
    const body = Math.abs(candle.close - candle.open);
    const range = candle.high - candle.low;
    const bodyRatio = range > 0 ? body / range : 0;

    // Corpo dominante (> 50%)
    if (bodyRatio < 0.5) return false;

    // Volume expressivo
    if (candle.volume < avgVolume * 0.9) return false;

    if (direction === 'LONG') {
      const touchedEMA = candle.low <= ema21 * 1.003 && candle.low >= ema21 * 0.993;
      const closedAbove = candle.close > ema9;
      const hasLowerWick = (Math.min(candle.open, candle.close) - candle.low) > (body * 0.15);
      return touchedEMA && closedAbove && hasLowerWick;
    } else {
      const touchedEMA = candle.high >= ema21 * 0.997 && candle.high <= ema21 * 1.007;
      const closedBelow = candle.close < ema9;
      const hasUpperWick = (candle.high - Math.max(candle.open, candle.close)) > (body * 0.15);
      return touchedEMA && closedBelow && hasUpperWick;
    }
  }
}
