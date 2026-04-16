export interface TradeSignal {
  type: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  takeProfits: number[];
  confidence: number;
  timestamp: number;
}

export class SignalEngine {
  public generate(
    direction: 'LONG' | 'SHORT' | null,
    risk: { entry: number; stop: number; takeProfits: number[] },
    confidence: number,
    timestamp: number
  ): TradeSignal | null {
    if (!direction) return null;

    return {
      type: direction,
      entry: risk.entry,
      stop: risk.stop,
      takeProfits: risk.takeProfits,
      confidence,
      timestamp
    };
  }
}
