export type Regimes = 'expanding' | 'contracting' | 'normal';

export class VolatilityEngine {
  public currentRegime: Regimes = 'normal';

  /**
   * input: atr do IndicatorsEngine + close atual
   * atrPct = (atr / close) * 100
   * expanding = atrPct > 1.0%
   * contracting = atrPct < 0.5% -> bloquear sinais
   * normal = entre 0.5% e 1.0%
   */
  public process(atr: number, close: number): { regime: Regimes } {
    const atrPct = (atr / close) * 100;

    if (atrPct > 1.0) {
      this.currentRegime = 'expanding';
    } else if (atrPct < 0.5) {
      this.currentRegime = 'contracting';
    } else {
      this.currentRegime = 'normal';
    }

    return { regime: this.currentRegime };
  }
}
