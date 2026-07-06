import { detectPatterns } from '../analysis/patternEngine.js';
import { BaseAgent } from './BaseAgent.js';
import { calcATR, last, makeEntryZone, riskReward } from './agentUtils.js';

const PATTERN_SLUGS = [
  [/Ascending Triangle/i, 'ascending_triangle'],
  [/Descending Triangle/i, 'descending_triangle'],
  [/Symmetrical Triangle|Triangle/i, 'symmetrical_triangle'],
  [/Rectangle/i, 'rectangle'],
  [/Channel Up|Canal de alta/i, 'ascending_channel'],
  [/Channel Down|Canal de baixa/i, 'descending_channel'],
  [/Wedge|Cunha/i, 'wedge'],
  [/Flag|Bandeira/i, 'flag'],
  [/Pennant|Flamula/i, 'pennant'],
  [/Double Top/i, 'double_top'],
  [/Double Bottom/i, 'double_bottom'],
  [/Head & Shoulders|OCO\)/i, 'head_and_shoulders'],
  [/Inverse Head & Shoulders|OCOI/i, 'inverse_head_and_shoulders']
];

export class ChartPatternAgent extends BaseAgent {
  constructor(options = {}) {
    super('ChartPatternAgent', { minCandles: 35, minRiskReward: 1.1, ...options });
  }

  evaluate(input) {
    const stage1 = input.marketContext?.stage1 || input.marketContext || {};
    const patterns = detectPatterns(input.candles, stage1, input.timeframe);
    const pattern = patterns[0];
    if (!pattern) {
      return this.output(input, { status: 'NO_SIGNAL', phase: 'pre_breakout', reason: 'Nenhum padrao grafico relevante detectado.' });
    }

    const slug = slugPattern(pattern.name);
    const direction = pattern.direction === 'LONG' || pattern.direction === 'SHORT'
      ? pattern.direction
      : inferDirection(slug, pattern);
    const phase = mapLifecycle(pattern);
    const atr = calcATR(input.candles);
    const close = last(input.candles)?.close;
    const entry = Number(pattern.entry ?? pattern.details?.entry ?? close);
    const stopLoss = Number(pattern.invalidation ?? pattern.details?.invalidation ?? pattern.lifecycle?.invalidation);
    const target = Number(pattern.target ?? pattern.details?.target ?? pattern.lifecycle?.target);
    const takeProfit = Number.isFinite(target) ? [target] : [];
    const rr = riskReward(direction, entry, stopLoss, takeProfit);
    const confirmations = [];
    const blockers = [];
    const warnings = [];
    if (pattern.confirmed) confirmations.push('pattern_breakout_confirmed');
    if (pattern.lifecycle?.retestConfirmed) confirmations.push('pattern_retest_confirmed');
    if (pattern.lifecycle?.directAcceptance) confirmations.push('direct_acceptance');
    if (!pattern.confirmed) confirmations.push('pattern_forming');
    if (pattern.visualOnly) warnings.push('PATTERN_VISUAL_ONLY');
    if (pattern.details?.touches && pattern.details.touches < 3) blockers.push('FEW_VALID_TOUCHES');
    if (pattern.confirmed && !pattern.tradable) warnings.push('WAIT_RETEST_OR_ACCEPTANCE');
    if (pattern.tradable && rr === null) blockers.push('INCOMPLETE_PATTERN_PLAN');
    if (rr !== null && rr < this.options.minRiskReward) blockers.push('RR_BELOW_MINIMUM');

    const status = blockers.length
      ? 'BLOCKED'
      : !pattern.confirmed
        ? 'PRE_MOVEMENT'
        : !pattern.tradable
          ? 'WAIT_CONFIRMATION'
          : rr >= 1.4
            ? 'EXECUTABLE'
            : 'ENTRY';
    const triggerPrice = Number(pattern.triggerPrice ?? pattern.breakoutLevel ?? pattern.details?.neckline ?? entry);

    return this.output(input, {
      radarMode: pattern.tradable ? 'CONFIRMED' : pattern.confirmed ? 'CONFIRMATION_PENDING' : 'PRE_MOVEMENT',
      status,
      direction,
      confirmed: Boolean(pattern.tradable),
      phase,
      pattern: slug,
      currentPrice: close,
      confidence: Math.min(92, Math.round(Number(pattern.confidence || 50) + (pattern.tradable ? 12 : 0))),
      triggerPrice,
      confirmationPlan: {
        triggerPrice,
        triggerType: pattern.confirmed ? 'RETEST_OR_ACCEPTANCE' : 'CLOSED_PATTERN_BREAKOUT',
        confirmationText: !pattern.confirmed
          ? `${pattern.name} ainda esta formando. Confirmar somente com candle fechado rompendo ${triggerPrice}.`
          : pattern.tradable
            ? `${pattern.name} ja confirmou rompimento e aceitacao/reteste.`
            : `${pattern.name} rompeu; aguardar reteste ou aceitacao direta antes de entrada.`,
        retestRequired: !pattern.tradable,
        volumeRequired: true
      },
      earlyEntryPlan: {
        allowed: !pattern.tradable,
        risk: !pattern.confirmed ? 'HIGH' : 'MEDIUM',
        warning: !pattern.tradable ? 'Padrao ainda nao tem confirmacao operacional completa.' : '',
        suggestedBehavior: !pattern.tradable ? 'Usar o Radar para monitorar o rompimento; antecipar apenas pequeno e com invalidacao clara.' : 'Plano confirmado; validar risco.'
      },
      entryZone: ['ENTRY', 'EXECUTABLE'].includes(status) ? makeEntryZone(entry, atr) : null,
      stopLoss: Number.isFinite(stopLoss) ? stopLoss : null,
      takeProfit,
      invalidationPrice: Number.isFinite(stopLoss) ? stopLoss : null,
      invalidationPlan: {
        invalidationPrice: Number.isFinite(stopLoss) ? stopLoss : null,
        invalidationText: Number.isFinite(stopLoss)
          ? `Invalida se fechar contra a estrutura em ${stopLoss}.`
          : 'Invalida se o padrao perder os toques/estrutura que sustentam a tese.'
      },
      riskReward: rr,
      missingConfirmations: pattern.tradable ? [] : [
        ...(!pattern.confirmed ? ['CLOSED_BREAKOUT'] : []),
        ...(!pattern.tradable ? ['RETEST_OR_ACCEPTANCE'] : []),
        'VOLUME',
        ...(!Number.isFinite(stopLoss) || !takeProfit.length ? ['RISK_PLAN'] : [])
      ],
      confirmations,
      blockers,
      warnings,
      reason: !pattern.confirmed
        ? `${pattern.name} em formacao; aguardando rompimento por candle fechado.`
        : !pattern.tradable
          ? `${pattern.name} rompeu, mas ainda exige reteste ou aceitacao direta.`
          : `${pattern.name} confirmado com plano tecnico.`,
      sendToRadar: ['PRE_MOVEMENT', 'WAIT_CONFIRMATION', 'ENTRY', 'EXECUTABLE'].includes(status),
      sendToAutoSignals: pattern.tradable && status === 'EXECUTABLE' && blockers.length === 0,
      sendToNexus: pattern.tradable && ['ENTRY', 'EXECUTABLE'].includes(status),
      radarOnly: ['PRE_MOVEMENT', 'WAIT_CONFIRMATION'].includes(status),
      executionCandidate: status === 'EXECUTABLE',
      rawEvidence: { pattern }
    });
  }
}

function slugPattern(name = '') {
  return PATTERN_SLUGS.find(([regex]) => regex.test(name))?.[1] || String(name || 'chart_pattern').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

function inferDirection(slug, pattern) {
  if (['double_top', 'head_and_shoulders', 'ascending_wedge'].includes(slug)) return 'SHORT';
  if (['double_bottom', 'inverse_head_and_shoulders', 'descending_wedge'].includes(slug)) return 'LONG';
  return pattern.confirmed ? (pattern.breakoutDirection || 'NEUTRAL') : 'NEUTRAL';
}

function mapLifecycle(pattern) {
  const state = String(pattern.lifecycle?.state || '').toUpperCase();
  if (state.includes('RETEST')) return 'retest';
  if (state.includes('BREAK')) return 'breakout';
  if (state.includes('ACCEPTANCE')) return 'post_breakout';
  if (pattern.confirmed) return 'post_breakout';
  return 'pre_breakout';
}
