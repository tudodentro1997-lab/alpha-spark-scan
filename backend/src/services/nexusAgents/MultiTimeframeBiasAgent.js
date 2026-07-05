import { BaseAgent } from './BaseAgent.js';
import { classifyBias } from './agentUtils.js';

export class MultiTimeframeBiasAgent extends BaseAgent {
  constructor(options = {}) {
    super('MultiTimeframeBiasAgent', { minCandles: 20, mode: 'balanced', ...options });
  }

  evaluate(input) {
    const signalDirection = input.thesis?.direction || input.direction || 'NEUTRAL';
    const htf = input.higherTimeframes || {};
    const bias = {
      '1D': classifyBias(htf['1D'] || htf['1d'] || []),
      '4H': classifyBias(htf['4H'] || htf['4h'] || []),
      '1H': classifyBias(htf['1H'] || htf['1h'] || []),
      [input.timeframe]: classifyBias(input.candles)
    };
    const macro = [bias['1D'], bias['4H']];
    const confirmations = [];
    const blockers = [];
    const warnings = [];
    const desired = signalDirection === 'LONG' ? 'BULLISH' : signalDirection === 'SHORT' ? 'BEARISH' : null;
    const opposite = signalDirection === 'LONG' ? 'BEARISH' : signalDirection === 'SHORT' ? 'BULLISH' : null;
    const alignedCount = desired ? Object.values(bias).filter(value => value === desired).length : 0;
    const oppositeMacro = opposite ? macro.filter(value => value === opposite).length : 0;
    let alignment = 'MIXED';
    if (!desired) alignment = Object.values(bias).includes('RANGE') ? 'RANGE_TRADE' : 'MIXED';
    else if (alignedCount >= 3) alignment = 'ALIGNED';
    else if (oppositeMacro >= 1) alignment = 'COUNTER_TREND';
    else if (Object.values(bias).includes('RANGE')) alignment = 'RANGE_TRADE';

    if (alignment === 'ALIGNED') confirmations.push('mtf_aligned');
    if (alignment === 'COUNTER_TREND') warnings.push('SIGNAL_COUNTER_HIGHER_TIMEFRAME');
    if (alignment === 'COUNTER_TREND' && this.options.mode === 'conservative') blockers.push('HTF_COUNTER_TREND_BLOCK');

    return this.output(input, {
      status: blockers.length ? 'BLOCKED' : alignment === 'MIXED' ? 'WATCHING' : 'NO_SIGNAL',
      direction: signalDirection,
      confidence: alignment === 'ALIGNED' ? 78 : alignment === 'COUNTER_TREND' ? 38 : 50,
      pattern: 'multi_timeframe_bias',
      phase: 'continuation',
      bias,
      alignment,
      alignmentWeight: alignedCount,
      confirmations,
      blockers,
      warnings,
      reason: `Bias MTF classificado como ${alignment}.`,
      sendToNexus: false,
      radarOnly: true,
      executionCandidate: false,
      rawEvidence: { bias, alignment }
    });
  }
}
