import { BaseAgent } from './BaseAgent.js';
import { calcATR, isFiniteNumber, last, makeEntryZone, riskReward, validDirectionalPlan } from './agentUtils.js';
import { buildAutoSignalExecutionContract } from '../autoSignalFeedService.js';

export class RiskPlanAgent extends BaseAgent {
  constructor(options = {}) {
    super('RiskPlanAgent', { minCandles: 5, minRiskReward: 1.15, ...options });
  }

  evaluate(input) {
    const thesis = input.thesis || input.signal || input.opportunity || {};
    const direction = thesis.direction || input.direction || 'NEUTRAL';
    const candle = last(input.candles);
    const executionPlan = thesis.executionPlan || input.executionPlan || input.marketContext?.executionPlan || {};
    const levels = executionPlan?.levels || {};
    const tradeStrategy = thesis.tradeStrategy || input.tradeStrategy || input.marketContext?.tradeStrategy || {};
    const opportunityQuality = thesis.opportunityQuality || input.opportunityQuality || input.marketContext?.opportunityQuality || {};
    const entry = Number(
      thesis.triggerPrice ??
      thesis.entry ??
      thesis.entryPrice ??
      thesis.entryZone?.midpoint ??
      levels.entry ??
      levels.entryPrice ??
      levels.entryRange?.midpoint ??
      tradeStrategy.plannedEntry ??
      tradeStrategy.entry ??
      tradeStrategy.entryZone?.midpoint ??
      candle?.close
    );
    const stopLoss = Number(thesis.stopLoss ?? levels.stopLoss ?? levels.stop ?? tradeStrategy.stopLoss ?? tradeStrategy.stop);
    const takeProfit = normalizeTargets(thesis, levels, tradeStrategy);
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
    if (!hasDirectionalGeometry(direction, entry, stopLoss, takeProfit)) blockers.push('NO_DIRECTIONAL_GEOMETRY');

    const mathematicalTargetOnly = isMathematicalTargetOnly({ thesis, levels, tradeStrategy, opportunityQuality, takeProfit });
    if (mathematicalTargetOnly) warnings.push('MATHEMATICAL_TARGET_ONLY');

    const thesisPreMovement = thesis.confirmed === false || ['PRE_MOVEMENT', 'WATCHING', 'WAIT_CONFIRMATION', 'SETUP', 'SCOUT_READY'].includes(String(thesis.status || '').toUpperCase());
    let status = blockers.length
      ? thesisPreMovement ? 'WAIT_CONFIRMATION' : 'BLOCKED'
      : rr >= Math.max(this.options.minRiskReward, 1.4)
        ? 'EXECUTABLE'
        : 'ENTRY';
    if (status === 'EXECUTABLE' && mathematicalTargetOnly) status = 'ENTRY';

    const contract = validateAgainstAutoSignalContract({
      input,
      thesis,
      direction,
      status,
      entry,
      stopLoss,
      takeProfit,
      rr,
      executionPlan,
      tradeStrategy
    });
    if (status === 'EXECUTABLE' && contract.allowed !== true) {
      blockers.push(contract.reason || 'AUTO_SIGNAL_CONTRACT_REJECTED');
      status = thesisPreMovement ? 'WAIT_CONFIRMATION' : 'BLOCKED';
    }
    const confidence = blockers.length ? 20 : rr >= 1.8 ? 88 : rr >= 1.4 ? 78 : 68;
    const planState = blockers.length
      ? thesisPreMovement
        ? (!isFiniteNumber(stopLoss) || !isFiniteNumber(takeProfit[0]) ? 'PRE_MOVEMENT_NO_PLAN' : 'EARLY_ENTRY_HIGH_RISK')
        : 'CONFIRMATION_PENDING'
      : status === 'EXECUTABLE'
        ? 'CONFIRMED_PLAN_READY'
        : 'CONFIRMATION_PENDING';

    return this.output(input, {
      radarMode: status === 'EXECUTABLE' || status === 'ENTRY' ? 'CONFIRMED' : 'CONFIRMATION_PENDING',
      status,
      direction,
      confirmed: status === 'ENTRY' || status === 'EXECUTABLE',
      confidence,
      phase: thesis.phase || 'continuation',
      pattern: thesis.pattern || 'risk_plan',
      currentPrice: candle?.close ?? entry,
      confirmationPlan: thesis.confirmationPlan || {
        triggerPrice: entry,
        triggerType: 'RISK_PLAN_VALIDATION',
        confirmationText: blockers.length ? 'Plano de risco ainda incompleto para confirmacao operacional.' : 'Plano de risco validado.',
        retestRequired: false,
        volumeRequired: false
      },
      earlyEntryPlan: {
        allowed: thesisPreMovement,
        risk: blockers.length ? 'HIGH' : 'MEDIUM',
        warning: blockers.length ? 'Sem plano completo, entrada antecipada tem risco elevado.' : 'Plano existe, mas validar confirmacao do movimento.',
        suggestedBehavior: blockers.length ? 'Manter no Radar; nao enviar para sinais automaticos.' : 'Pode acompanhar como scout, mas Auto Signals so com confirmacao completa.'
      },
      entryZone: thesis.entryZone || makeEntryZone(entry, atr),
      triggerPrice: entry,
      stopLoss,
      takeProfit: takeProfit.filter(isFiniteNumber),
      invalidationPrice: stopLoss,
      invalidationPlan: thesis.invalidationPlan || {
        invalidationPrice: isFiniteNumber(stopLoss) ? stopLoss : null,
        invalidationText: isFiniteNumber(stopLoss) ? `Invalida se atingir ${stopLoss}.` : 'Invalida se a estrutura que sustenta a tese for perdida.'
      },
      riskReward: rr,
      riskPlanQuality: blockers.length ? 'POOR' : rr >= 2 ? 'EXCELLENT' : rr >= 1.5 ? 'GOOD' : 'ACCEPTABLE',
      riskPlanState: planState,
      missingConfirmations: blockers.length ? ['RISK_PLAN'] : [],
      confirmations,
      blockers,
      warnings,
      sendToRadar: true,
      sendToAutoSignals: status === 'EXECUTABLE' && blockers.length === 0,
      sendToNexus: blockers.length === 0,
      radarOnly: blockers.length > 0 || thesisPreMovement,
      executionCandidate: status === 'EXECUTABLE' && blockers.length === 0,
      reason: blockers.length
        ? `Plano bloqueado: ${blockers.join(', ')}.`
        : mathematicalTargetOnly
          ? `Plano tem RR ${rr}, mas alvo parece apenas matematico; nao liberar EXECUTABLE.`
          : `Plano validado com RR ${rr}.`,
      rawEvidence: {
        entry,
        stopLoss,
        takeProfit,
        atr,
        minRiskReward: this.options.minRiskReward,
        executionPlanLevels: levels,
        tradeStrategy,
        opportunityQuality,
        autoSignalContract: contract
      }
    });
  }
}

function normalizeTargets(thesis = {}, levels = {}, tradeStrategy = {}) {
  const targets = [
    ...(Array.isArray(thesis.takeProfit) ? thesis.takeProfit : [thesis.takeProfit, thesis.takeProfit1, thesis.tp1]),
    ...(Array.isArray(levels.targets) ? levels.targets : []),
    levels.takeProfit1,
    levels.tp1,
    tradeStrategy.takeProfit,
    tradeStrategy.takeProfit1,
    tradeStrategy.tp1
  ];
  return targets.map(Number).filter(Number.isFinite);
}

function hasDirectionalGeometry(direction, entry, stopLoss, takeProfit = []) {
  if (!['LONG', 'SHORT'].includes(direction)) return false;
  if (![entry, stopLoss, takeProfit[0]].every(isFiniteNumber)) return false;
  return direction === 'LONG'
    ? stopLoss < entry && takeProfit[0] > entry
    : stopLoss > entry && takeProfit[0] < entry;
}

function isMathematicalTargetOnly({ thesis = {}, levels = {}, tradeStrategy = {}, opportunityQuality = {}, takeProfit = [] }) {
  if (!isFiniteNumber(takeProfit[0])) return false;
  const explicitStructural = [
    thesis.hasStructuralTarget,
    thesis.structuralTarget,
    levels.hasStructuralTarget,
    levels.structuralTarget,
    tradeStrategy.hasStructuralTarget,
    opportunityQuality.hasStructuralTarget
  ].some(Boolean);
  if (explicitStructural) return false;

  const targetSource = [
    thesis.targetPlanType,
    thesis.targetSource,
    levels.targetPlanType,
    levels.targetSource,
    levels.tp1Source,
    tradeStrategy.targetPlanType,
    tradeStrategy.targetSource,
    tradeStrategy.planSource,
    opportunityQuality.targetSource
  ].filter(Boolean).join(' ').toUpperCase();
  if (/STRUCTURAL|LEVEL|SUPPORT|RESISTANCE|SWING|LIQUIDITY/.test(targetSource)) return false;
  if (/MATH|MATHEMATICAL|RR|RISK_REWARD|FALLBACK|ATR/.test(targetSource)) return true;
  return !targetSource && takeProfit.length === 1;
}

function validateAgainstAutoSignalContract({ input, thesis, direction, status, entry, stopLoss, takeProfit, rr, executionPlan, tradeStrategy }) {
  if (!['ENTRY', 'EXECUTABLE'].includes(status)) return { allowed: false, reason: 'AUTO_SIGNAL_NOT_ENTRY_READY' };
  try {
    const contractMarket = normalizeContractMarket(input.market);
    return buildAutoSignalExecutionContract({
      ...thesis,
      symbol: input.symbol,
      marketType: contractMarket,
      rawSignal: direction,
      signal: direction,
      direction,
      signalStage: status,
      confidenceScore: thesis.confidence || thesis.score || 70,
      entry,
      entryPrice: entry,
      stopLoss,
      takeProfit: takeProfit[0],
      takeProfit1: takeProfit[0],
      takeProfit2: takeProfit[1],
      takeProfit3: takeProfit[2],
      riskReward: rr,
      executionPlan,
      tradeStrategy
    }, { market: contractMarket });
  } catch (error) {
    return { allowed: false, reason: 'AUTO_SIGNAL_CONTRACT_ERROR', error: error.message };
  }
}

function normalizeContractMarket(value) {
  const normalized = String(value || '').toLowerCase();
  if (!normalized || normalized === 'crypto') return 'spot';
  if (normalized === 'future') return 'futures';
  return normalized;
}
