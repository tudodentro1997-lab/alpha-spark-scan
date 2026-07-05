import { BaseAgent } from './BaseAgent.js';
import { calcATR, isFiniteNumber, last, makeEntryZone, riskReward, validDirectionalPlan } from './agentUtils.js';

export class RiskPlanAgent extends BaseAgent {
  constructor(options = {}) {
    super('RiskPlanAgent', { minCandles: 5, minRiskReward: 1.15, ...options });
  }

  evaluate(input) {
    const thesis = input.thesis || input.signal || input.opportunity || {};
    const direction = thesis.direction || input.direction || 'NEUTRAL';
    const candle = last(input.candles);
    const entry = Number(thesis.triggerPrice ?? thesis.entry ?? thesis.entryZone?.midpoint ?? candle?.close);
    const stopLoss = Number(thesis.stopLoss);
    const takeProfit = Array.isArray(thesis.takeProfit) ? thesis.takeProfit.map(Number) : [Number(thesis.takeProfit1 ?? thesis.takeProfit)];
    const atr = Number(input.indicators?.atr ?? calcATR(input.candles));
    const blockers = [];
    const warnings = [];
    const confirmations = [];

    if (!['LONG', 'SHORT'].includes(direction)) blockers.push('NO_DIRECTION');
    if (!isFiniteNumber(entry)) blockers.push('NO_ENTRY');
    if (!isFiniteNumber(stopLoss)) blockers.push('NO_TECHNICAL_STOP');
    if (!isFiniteNumber(takeProfit[0])) blockers.push('NO_LOGICAL_TP1');
    if (isFiniteNumber(entry) && isFiniteNumber(stopLoss) && atr > 0 && Math.abs(entry - stopLoss) < atr * 0.35) {
      blockers.push('STOP_INSIDE_ATR_NOISE');
    }

    const rr = riskReward(direction, entry, stopLoss, takeProfit);
    if (rr !== null) confirmations.push('entry_stop_tp1_present');
    if (rr !== null && rr < this.options.minRiskReward) blockers.push('RR_BELOW_MINIMUM');
    if (!validDirectionalPlan(direction, entry, stopLoss, takeProfit)) blockers.push('INVALID_DIRECTIONAL_PLAN');

    const status = blockers.length
      ? 'BLOCKED'
      : rr >= Math.max(this.options.minRiskReward, 1.4)
        ? 'EXECUTABLE'
        : 'ENTRY';
    const confidence = blockers.length ? 20 : rr >= 1.8 ? 88 : rr >= 1.4 ? 78 : 68;

    return this.output(input, {
      status,
      direction,
      confidence,
      phase: thesis.phase || 'continuation',
      pattern: thesis.pattern || 'risk_plan',
      entryZone: thesis.entryZone || makeEntryZone(entry, atr),
      triggerPrice: entry,
      stopLoss,
      takeProfit: takeProfit.filter(isFiniteNumber),
      invalidationPrice: stopLoss,
      riskReward: rr,
      riskPlanQuality: blockers.length ? 'POOR' : rr >= 2 ? 'EXCELLENT' : rr >= 1.5 ? 'GOOD' : 'ACCEPTABLE',
      confirmations,
      blockers,
      warnings,
      sendToNexus: blockers.length === 0,
      radarOnly: blockers.length > 0,
      executionCandidate: blockers.length === 0 && rr >= Math.max(this.options.minRiskReward, 1.4),
      reason: blockers.length
        ? `Plano bloqueado: ${blockers.join(', ')}.`
        : `Plano validado com RR ${rr}.`,
      rawEvidence: { entry, stopLoss, takeProfit, atr, minRiskReward: this.options.minRiskReward }
    });
  }
}
