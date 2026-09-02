import {
  Kline,
  calculateEMA,
  calculateRSI,
  calculateMACD,
  calculateATR,
  calculateIncrementalEMA,
  calculateIncrementalRSI,
  calculateIncrementalMACD,
  calculateIncrementalATR,
  calculateBollingerBands,
  calculateOBV,
  calculateStochastic
} from './utils';

export interface IndicatorData {
  ema9: number;
  ema21: number;
  ema50: number;
  ema200: number;
  rsi: number;
  macd: { value: number; signal: number; histogram: number };
  atr: number;
  avgVolume20: number;
  bb?: { upper: number; lower: number; middle: number; isNearMiddle: boolean };
  obv?: { value: number; trend: 'Crescente' | 'Decrescente' | 'Estável' };
  stoch?: { k: number; d: number };
}

export class IndicatorsEngine {
  private cache: IndicatorData | null = null;
  private rsiAvgGain: number = 0;
  private rsiAvgLoss: number = 0;

  public getCache(): IndicatorData | null {
    return this.cache;
  }

  /**
   * Inicializa o histórico calculando do zero os últimos X candles
   */
  public initialize(klines: Kline[]): {
    ema9: number[];
    ema21: number[];
    ema50: number[];
    ema200: number[];
    rsi: number[];
    macd: { macdLine: number[]; signalLine: number[]; histogram: number[] };
    atr: number[];
  } | null {
    if (klines.length < 200) return null;

    const closes = klines.map(k => k.close);
    
    const ema9Arr = calculateEMA(closes, 9);
    const ema21Arr = calculateEMA(closes, 21);
    const ema50Arr = calculateEMA(closes, 50);
    const ema200Arr = calculateEMA(closes, 200);

    const rsiArr = calculateRSI(closes, 14);
    const macdArr = calculateMACD(closes);
    const atrArr = calculateATR(klines, 14);

    const volumes = klines.map(k => k.volume);
    const last20Vols = volumes.slice(-20);
    const avgVolume20 = last20Vols.reduce((a, b) => a + b, 0) / 20;

    // RSI internals calculation for incremental update
    let gains = 0;
    let losses = 0;
    for (let i = closes.length - 14; i < closes.length; i++) {
      const diff = closes[i] - closes[i - 1];
      if (diff > 0) gains += diff;
      else losses -= diff;
    }
    this.rsiAvgGain = gains / 14;
    this.rsiAvgLoss = losses / 14;

    this.cache = {
      ema9: ema9Arr[ema9Arr.length - 1],
      ema21: ema21Arr[ema21Arr.length - 1],
      ema50: ema50Arr[ema50Arr.length - 1],
      ema200: ema200Arr[ema200Arr.length - 1],
      rsi: rsiArr[rsiArr.length - 1],
      macd: {
        value: macdArr.macdLine[macdArr.macdLine.length - 1],
        signal: macdArr.signalLine[macdArr.signalLine.length - 1],
        histogram: macdArr.histogram[macdArr.histogram.length - 1]
      },
      atr: atrArr[atrArr.length - 1],
      avgVolume20
    };

    // Complex indicators for Sniper
    const bb = calculateBollingerBands(closes);
    const obv = calculateOBV(klines);
    const stoch = calculateStochastic(klines);

    if (bb) this.cache.bb = bb;
    if (obv) this.cache.obv = obv;
    if (stoch) this.cache.stoch = stoch;

    return {
      ema9: ema9Arr,
      ema21: ema21Arr,
      ema50: ema50Arr,
      ema200: ema200Arr,
      rsi: rsiArr,
      macd: macdArr,
      atr: atrArr
    };
  }

  /**
   * Atualiza incrementalmente (cache) quando um candle fecha
   */
  public update(currentKline: Kline, previousKline: Kline, prev20Volumes: number[]): IndicatorData | null {
    if (!this.cache) return null;

    const currentPrice = currentKline.close;
    
    const newEma9 = calculateIncrementalEMA(currentPrice, this.cache.ema9, 9);
    const newEma21 = calculateIncrementalEMA(currentPrice, this.cache.ema21, 21);
    const newEma50 = calculateIncrementalEMA(currentPrice, this.cache.ema50, 50);
    const newEma200 = calculateIncrementalEMA(currentPrice, this.cache.ema200, 200);

    const rsiUpdate = calculateIncrementalRSI(
      currentPrice,
      previousKline.close,
      this.rsiAvgGain,
      this.rsiAvgLoss,
      14
    );
    this.rsiAvgGain = rsiUpdate.avgGain;
    this.rsiAvgLoss = rsiUpdate.avgLoss;

    // MACD needs prev fast and slow EMAs, we approximate or keep them.
    // To be precise we need prev fastEma12 and slowEma26, we add them to state if necessary, 
    // but for simplicity we assume we pass current state values.
    // wait, we don't naturally store EMA12 and EMA26. Let's compute them manually here.
    // Actually, full recalculate of MACD using incremental requires tracking fastEma and slowEma.
    // I will use full macd calc on the last 50 candles as a shortcut if not tracking, or track inside cache.
    // Let's add them to cache internals:
    // ... we'll just track it inside the class.
    
    const avgVolume20 = prev20Volumes.reduce((a, b) => a + b, 0) / 20;
    
    // Simplification for ATR
    const newAtr = calculateIncrementalATR(
      currentKline.high, 
      currentKline.low, 
      previousKline.close, 
      this.cache.atr, 
      14
    );

    this.cache = {
      ema9: newEma9,
      ema21: newEma21,
      ema50: newEma50,
      ema200: newEma200,
      rsi: rsiUpdate.rsi,
      macd: this.cache.macd,
      atr: newAtr,
      avgVolume20,
      bb: this.cache.bb,
      obv: this.cache.obv,
      stoch: this.cache.stoch
    };

    return this.cache;
  }

  public updateMACD(closes: number[]) {
    if(closes.length < 26) return;
    const macdArr = calculateMACD(closes);
    if(this.cache) {
      this.cache.macd = {
        value: macdArr.macdLine[macdArr.macdLine.length - 1],
        signal: macdArr.signalLine[macdArr.signalLine.length - 1],
        histogram: macdArr.histogram[macdArr.histogram.length - 1]
      };
    }
  }
}
