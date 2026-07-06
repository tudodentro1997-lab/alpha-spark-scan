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
    if (input.thesis && ratio < 0.55) warnings.push('VOLUME_TOO_WEAK_FOR_CONFIRMATION');

    return this.output(input, {
      radarMode: confirmations.length ? 'CONFIRMATION_PENDING' : 'PRE_MOVEMENT',
      status: confirmations.length ? 'WAIT_CONFIRMATION' : 'PRE_MOVEMENT',
      direction,
      confirmed: false,
      pattern: 'volume_confirmation',
      phase: 'continuation',
      currentPrice: candle.close,
      confidence: Math.min(84, Math.round(35 + ratio * 22)),
      confirmationPlan: {
        triggerPrice: input.thesis?.confirmationPlan?.triggerPrice ?? input.thesis?.triggerPrice ?? null,
        triggerType: 'VOLUME_CONFIRMATION',
        confirmationText: confirmations.length ? 'Volume ja apoia a tese; ainda validar preco/plano.' : 'Ainda falta volume acima da media para confirmar a tese.',
        retestRequired: Boolean(input.thesis?.confirmationPlan?.retestRequired),
        volumeRequired: true
      },
      earlyEntryPlan: {
        allowed: true,
        risk: confirmations.length ? 'MEDIUM' : 'HIGH',
        warning: confirmations.length ? 'Volume ajuda, mas preco/plano ainda precisam confirmar.' : 'Volume fraco aumenta risco de falso movimento.',
        suggestedBehavior: 'Manter no Radar; nao enviar para sinais automaticos apenas por volume.'
      },
      invalidationPlan: input.thesis?.invalidationPlan || null,
      missingConfirmations: confirmations.length ? ['PRICE_CONFIRMATION', 'RISK_PLAN'] : ['VOLUME', 'PRICE_CONFIRMATION', 'RISK_PLAN'],
      confirmations,
      blockers,
      warnings,
      reason: confirmations.length ? 'Volume confirma parcialmente a tese.' : 'Volume ainda nao confirma; tese pode permanecer no Radar.',
      sendToRadar: true,
      sendToAutoSignals: false,
      sendToNexus: false,
      radarOnly: true,
      executionCandidate: false,
      rawEvidence: { lastVolume: candle.volume, avgVolume: avg, ratio: Number(ratio.toFixed(2)) }
    });
  }
}
