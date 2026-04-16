export class RiskEngine {
  /**
   * LONG stop = close - (atr * 1.5)
   * SHORT stop = close + (atr * 1.5)
   * TP = close ± (atr * M) onde M = [1.5, 3.0, 5.0]
   */
  public process(
    direction: 'LONG' | 'SHORT',
    close: number,
    atr: number
  ): { entry: number; stop: number; takeProfits: number[] } {
    const atr1_5 = atr * 1.5;
    const atr3_0 = atr * 3.0;
    const atr5_0 = atr * 5.0;

    const stop = direction === 'LONG' ? close - atr1_5 : close + atr1_5;
    
    let takeProfits: number[];
    if (direction === 'LONG') {
      takeProfits = [
        close + atr1_5,
        close + atr3_0,
        close + atr5_0
      ];
    } else {
      takeProfits = [
        close - atr1_5,
        close - atr3_0,
        close - atr5_0
      ];
    }

    return { entry: close, stop, takeProfits };
  }
}
