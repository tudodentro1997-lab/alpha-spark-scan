import { createAgentOutput } from './agentOutputSchema.js';
import { toClosedCandles } from './agentUtils.js';

export class BaseAgent {
  constructor(name, options = {}) {
    this.name = name;
    this.options = options;
  }

  analyze(input = {}) {
    const normalized = this.normalizeInput(input);
    if (normalized.candles.length < (this.options.minCandles || 20)) {
      return this.output(normalized, {
        status: 'BLOCKED',
        blockers: ['INSUFFICIENT_CLOSED_CANDLES'],
        reason: 'Dados insuficientes de candles fechados para analise deterministica.'
      });
    }
    return this.evaluate(normalized);
  }

  normalizeInput(input = {}) {
    return {
      ...input,
      symbol: input.symbol || '',
      market: input.market || input.marketType || 'crypto',
      timeframe: input.timeframe || '15m',
      candles: toClosedCandles(input.candles || input.klines || []),
      indicators: input.indicators || {},
      levels: input.levels || {},
      marketContext: input.marketContext || {},
      higherTimeframes: input.higherTimeframes || {},
      scanScope: input.scanScope || {},
      timestamp: input.timestamp || new Date().toISOString()
    };
  }

  output(input, overrides = {}) {
    return createAgentOutput(this.name, input, overrides);
  }

  evaluate(input) {
    return this.output(input);
  }
}
