import { BaseAgent } from './BaseAgent.js';
import { avgVolume, candleBodyRatio, last } from './agentUtils.js';

export class VolumeConfirmationAgent extends BaseAgent {
  constructor(options = {}) {
    super('VolumeConfirmationAgent', { minCandles: 25, ...options });
  }

  evaluate(input) {
    const candle = last(input.candles);
    const avg = avgVolume(input.candles.slice(0, -1), 20);
    const direction = input.thesis?.direction || input.direction || 'NEUTRAL';
    const confirmations = [];
    const blockers = [];
    const warnings = [];
    const ratio = avg > 0 ? candle.volume / avg : 0;
    const bullish = candle.close > candle.open;
    const bearish = candle.close < candle.open;

    if (ratio >= 1.25) confirmations.push('volume_above_average');
    if (ratio >= 1.8 && candleBodyRatio(candle) < 0.25) warnings.push('POSSIBLE_ABSORPTION');
    if (ratio < 0.75) warnings.push('LOW_RELATIVE_VOLUME');
    if (direction === 'LONG' && bearish && ratio > 1.2) warnings.push('HIGH_VOLUME_AGAINST_LONG');
    if (direction === 'SHORT' && bullish && ratio > 1.2) warnings.push('HIGH_VOLUME_AGAINST_SHORT');
    if (input.thesis && ratio < 0.55) blockers.push('VOLUME_TOO_WEAK_FOR_CONFIRMATION');

    return this.output(input, {
      status: blockers.length ? 'BLOCKED' : confirmations.length ? 'SETUP' : 'WATCHING',
      direction,
      pattern: 'volume_confirmation',
      phase: 'continuation',
      confidence: Math.min(84, Math.round(35 + ratio * 22)),
      confirmations,
      blockers,
      warnings,
      reason: blockers.length ? 'Volume nao confirma a tese operacional.' : 'Volume avaliado como filtro confirmador.',
      sendToNexus: false,
      radarOnly: true,
      executionCandidate: false,
      rawEvidence: { lastVolume: candle.volume, avgVolume: avg, ratio: Number(ratio.toFixed(2)) }
    });
  }
}
