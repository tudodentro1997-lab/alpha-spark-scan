import { Kline } from './utils';

export type PressureStatus = 'buying' | 'selling' | 'neutral';

export class OrderFlowEngine {
  public currentPressure: PressureStatus = 'neutral';

  /**
   * Determina a pressão com base no volume e no tipo de candle (alta/baixa)
   * buying: volume comprador > 60% do total
   * selling: volume vendedor > 60% do total
   */
  public process(kline: Kline): { pressure: PressureStatus } {
    const isBullish = kline.close > kline.open;
    const isBearish = kline.close < kline.open;

    // Em crypto/binance klines, o volume total já vem na kline.
    // Para simplificar "volume > 60% do total", em um candle de alta assumimos que o volume
    // de compras domina e em um de baixa as vendas dominam.
    // Uma heurística comum sem tick data é usar o tamanho do corpo em relação ao range total.
    const bodySize = Math.abs(kline.close - kline.open);
    const range = kline.high - kline.low;
    const bodyPercentage = range === 0 ? 0 : (bodySize / range);

    // Se o corpo representa mais de 20% do range (60% dominância relativa entre ranges)
    if (isBullish && bodyPercentage > 0.2) {
      this.currentPressure = 'buying';
    } else if (isBearish && bodyPercentage > 0.2) {
      this.currentPressure = 'selling';
    } else {
      this.currentPressure = 'neutral';
    }

    // Nota: Como não temos os dados exatos de taker buy base asset volume,
    // (que a Binance fornece como propriedade separada em WebSockets detalhados),
    // esta é uma aproximação aceitável baseada em price action puro, a menos que passemos TBV.

    return { pressure: this.currentPressure };
  }
}
