import { calcADX, calcMACD, calcRSI } from '../analysis/indicators.js';
import { BaseAgent } from './BaseAgent.js';
import { last } from './agentUtils.js';

export class MomentumConfirmationAgent extends BaseAgent {
  constructor(options = {}) {
    super('MomentumConfirmationAgent', { minCandles: 35, ...options });
  }

  evaluate(input) {
    const thesis = input.thesis || null;
    const direction = thesis?.direction || input.direction || 'NEUTRAL';
    const candle = last(input.candles);
    if (!thesis || !['LONG', 'SHORT'].includes(direction)) {
      return this.output(input, {
        status: 'NO_SIGNAL',
        direction: 'NEUTRAL',
        pattern: 'momentum_confirmation',
        phase: 'filter',
        reason: 'Momentum nao gera tese sozinho; aguarda tese estrutural.'
      });
    }

    const closes = input.candles.map(item => item.close);
    const rsi = Number(input.indicators?.rsi ?? calcRSI(closes));
    const macd = input.indicators?.macd || calcMACD(closes);
    const adx = input.indicators?.adx || calcADX(input.candles);
    const histogram = Number(macd?.histogram);
    const adxValue = Number(adx?.value);
    const confirmations = [];
    const warnings = [];
    const blockers = [];
    const bullish = direction === 'LONG';

    if (Number.isFinite(rsi)) {
      if (bullish && rsi >= 45 && rsi <= 70) confirmations.push('rsi_supports_long');
      if (!bullish && rsi <= 55 && rsi >= 30) confirmations.push('rsi_supports_short');
      if (bullish && rsi > 76) warnings.push('RSI_OVERBOUGHT_LONG_CHASE_RISK');
      if (!bullish && rsi < 24) warnings.push('RSI_OVERSOLD_SHORT_CHASE_RISK');
      if (bullish && rsi < 38) warnings.push('RSI_WEAK_FOR_LONG');
      if (!bullish && rsi > 62) warnings.push('RSI_WEAK_FOR_SHORT');
    } else {
      warnings.push('RSI_UNAVAILABLE');
    }

    if (Number.isFinite(histogram)) {
      if (bullish && histogram > 0) confirmations.push('macd_histogram_positive');
      if (!bullish && histogram < 0) confirmations.push('macd_histogram_negative');
      if (bullish && histogram < 0) warnings.push('MACD_AGAINST_LONG');
      if (!bullish && histogram > 0) warnings.push('MACD_AGAINST_SHORT');
    } else {
      warnings.push('MACD_UNAVAILABLE');
    }

    if (Number.isFinite(adxValue)) {
      if (adxValue >= 18) confirmations.push('adx_trend_strength_available');
      if (adxValue < 14 && ['ENTRY', 'EXECUTABLE'].includes(thesis.status)) warnings.push('ADX_TOO_WEAK_FOR_CONFIRMATION');
    } else {
      warnings.push('ADX_UNAVAILABLE');
    }

    const hardMomentumAgainst = warnings.filter(item => /AGAINST|WEAK_FOR/.test(item)).length >= 2;
    if (hardMomentumAgainst && ['ENTRY', 'EXECUTABLE'].includes(thesis.status)) blockers.push('MOMENTUM_AGAINST_CONFIRMED_ENTRY');
    const thesisStatus = String(thesis.status || '').toUpperCase();
    let status = blockers.length
      ? 'BLOCKED'
      : confirmations.length >= 2 && !warnings.some(item => /AGAINST/.test(item))
        ? 'ENTRY'
        : 'WAIT_CONFIRMATION';
    if (['WATCHING', 'PRE_MOVEMENT'].includes(thesisStatus) && status !== 'BLOCKED') status = 'PRE_MOVEMENT';
    if (thesisStatus === 'SETUP' && status === 'ENTRY') status = 'SETUP';

    return this.output(input, {
      radarMode: status === 'ENTRY' ? 'CONFIRMED' : 'CONFIRMATION_PENDING',
      status,
      direction,
      confirmed: status === 'ENTRY',
      confidence: blockers.length ? 24 : Math.min(82, 42 + confirmations.length * 12 - warnings.length * 5),
      pattern: 'momentum_confirmation',
      phase: 'filter',
      currentPrice: candle?.close ?? null,
      confirmationPlan: thesis.confirmationPlan || null,
      earlyEntryPlan: {
        allowed: status !== 'BLOCKED',
        risk: status === 'ENTRY' ? 'MEDIUM' : 'HIGH',
        warning: status === 'ENTRY' ? 'Momentum apoia, mas nao substitui preco/plano.' : 'Momentum ainda nao confirma totalmente a tese.',
        suggestedBehavior: status === 'ENTRY' ? 'Usar apenas como confirmacao secundaria.' : 'Aguardar melhora de RSI/MACD/ADX ou confirmacao de preco.'
      },
      invalidationPlan: thesis.invalidationPlan || null,
      missingConfirmations: status === 'ENTRY' ? ['RISK_PLAN'] : ['MOMENTUM', 'PRICE_CONFIRMATION', 'RISK_PLAN'],
      confirmations,
      warnings,
      blockers,
      reason: blockers.length
        ? 'Momentum bloqueia confirmacao porque RSI/MACD estao contra a tese.'
        : confirmations.length >= 2
          ? 'Momentum apoia a tese como confirmacao secundaria.'
          : 'Momentum ainda insuficiente; manter como aguardando confirmacao.',
      sendToRadar: true,
      sendToAutoSignals: false,
      sendToNexus: false,
      radarOnly: true,
      executionCandidate: false,
      rawEvidence: {
        rsi: Number.isFinite(rsi) ? Number(rsi.toFixed(2)) : null,
        macdHistogram: Number.isFinite(histogram) ? Number(histogram.toFixed(8)) : null,
        adx: Number.isFinite(adxValue) ? Number(adxValue.toFixed(2)) : null
      }
    });
  }
}
