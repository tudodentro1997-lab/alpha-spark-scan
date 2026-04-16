export type MarketRegime = 'trending' | 'ranging';

export class MarketRegimeEngine {
  public currentRegime: MarketRegime = 'ranging';

  /**
   * input: EMA9, EMA21 + close
   * emaDiffPct = Math.abs(ema9 - ema21) / close * 100
   * trending = emaDiffPct >= 0.3%
   * ranging = emaDiffPct < 0.3% -> bloquear sinais
   */
  public process(ema9: number, ema21: number, close: number): { regime: MarketRegime } {
    const emaDiffPct = (Math.abs(ema9 - ema21) / close) * 100;

    if (emaDiffPct >= 0.3) {
      this.currentRegime = 'trending';
    } else {
      this.currentRegime = 'ranging';
    }

    return { regime: this.currentRegime };
  }
}
