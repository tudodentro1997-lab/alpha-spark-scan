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
    if (alignment === 'COUNTER_TREND' && this.options.mode === 'conservative') warnings.push('HTF_COUNTER_TREND_BLOCK_CONFIRMATION_ONLY');

    return this.output(input, {
      radarMode: 'PRE_MOVEMENT',
      status: alignment === 'MIXED' ? 'PRE_MOVEMENT' : 'PRE_MOVEMENT',
      direction: signalDirection,
      confirmed: false,
      confidence: alignment === 'ALIGNED' ? 78 : alignment === 'COUNTER_TREND' ? 38 : 50,
      pattern: 'multi_timeframe_bias',
      phase: 'continuation',
      currentPrice: input.candles[input.candles.length - 1]?.close ?? null,
      confirmationPlan: {
        triggerPrice: input.thesis?.confirmationPlan?.triggerPrice ?? input.thesis?.triggerPrice ?? null,
        triggerType: 'MTF_BIAS_FILTER',
        confirmationText: alignment === 'ALIGNED'
          ? 'Timeframes maiores ajudam; ainda precisa confirmacao de preco e risco.'
          : 'Timeframes maiores nao confirmam totalmente; manter como observacao ou reduzir agressividade.',
        retestRequired: Boolean(input.thesis?.confirmationPlan?.retestRequired),
        volumeRequired: Boolean(input.thesis?.confirmationPlan?.volumeRequired ?? true)
      },
      earlyEntryPlan: {
        allowed: true,
        risk: alignment === 'ALIGNED' ? 'MEDIUM' : 'HIGH',
        warning: alignment === 'COUNTER_TREND' ? 'Tese contra timeframe maior; evitar tratar como confirmada.' : 'Bias MTF ainda e filtro, nao gatilho de entrada.',
        suggestedBehavior: alignment === 'ALIGNED' ? 'Pode manter em prioridade no Radar.' : 'Manter no Radar com alerta; aguardar confirmacao mais forte.'
      },
      invalidationPlan: input.thesis?.invalidationPlan || null,
      missingConfirmations: alignment === 'ALIGNED' ? ['PRICE_CONFIRMATION', 'RISK_PLAN'] : ['HTF_ALIGNMENT_OR_STRONG_TRIGGER', 'PRICE_CONFIRMATION', 'RISK_PLAN'],
      bias,
      alignment,
      alignmentWeight: alignedCount,
      confirmations,
      blockers,
      warnings,
      reason: `Bias MTF classificado como ${alignment}.`,
      sendToRadar: true,
      sendToAutoSignals: false,
      sendToNexus: false,
      radarOnly: true,
      executionCandidate: false,
      rawEvidence: { bias, alignment }
    });
  }
}
