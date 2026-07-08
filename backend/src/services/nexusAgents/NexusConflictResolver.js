import { FINAL_STATUSES, statusRank } from './agentOutputSchema.js';
import { stableSignalId, validDirectionalPlan } from './agentUtils.js';

const FINAL_STATUS_SET = new Set(FINAL_STATUSES);

export class NexusConflictResolver {
  constructor(options = {}) {
    this.options = { confidenceCap: 96, conflictTolerance: 12, minRiskReward: 1.15, ...options };
  }

  resolve(agentOutputs = [], context = {}) {
    const outputs = (Array.isArray(agentOutputs) ? agentOutputs : []).filter(Boolean);
    const symbol = context.symbol || outputs[0]?.symbol || '';
    const market = context.market || outputs[0]?.market || 'crypto';
    const timeframe = context.timeframe || outputs[0]?.timeframe || '15m';
    const active = outputs.filter(output => output.status !== 'NO_SIGNAL');
    const agentTrace = buildAgentTrace(outputs);
    const blockers = unique(active.flatMap(output => output.blockers || []));
    const confirmations = unique(active.flatMap(output => output.confirmations || []));
    const warnings = unique(active.flatMap(output => output.warnings || []));

    if (!active.length) {
      return this.finalize({
        symbol, market, timeframe,
        finalStatus: 'NO_SIGNAL',
        finalDirection: 'NEUTRAL',
        finalConfidence: 0,
        opportunityState: 'WATCH',
        mergedAgents: [],
        sendToRadar: false,
        executionCandidate: false,
        agentTrace,
        decisionTrace: { route: 'no_active_agents', scores: {}, thresholds: this.thresholds(), rr: null, freshness: null, reasons: ['Nenhum agente encontrou padrao relevante.'] }
      });
    }

    const longScore = sideScore(active, 'LONG');
    const shortScore = sideScore(active, 'SHORT');
    const hasLong = longScore > 0;
    const hasShort = shortScore > 0;
    if (!hasLong && !hasShort) {
      return this.finalize({
        symbol, market, timeframe,
        radarMode: 'PRE_MOVEMENT',
        finalStatus: 'WATCHING',
        finalDirection: 'NEUTRAL',
        confirmed: false,
        finalConfidence: Math.max(...active.map(output => Number(output.confidence || 0)), 0),
        opportunityState: 'WATCH',
        mergedAgents: active.map(output => output.agent),
        blockers,
        confirmations,
        warnings,
        missingConfirmations: unique(active.flatMap(output => output.missingConfirmations || [])),
        sendToRadar: true,
        sendToAutoSignals: false,
        executionCandidate: false,
        agentTrace,
        decisionTrace: { route: 'neutral_watch', scores: { LONG: longScore, SHORT: shortScore }, thresholds: this.thresholds(), rr: null, freshness: null, reasons: active.map(output => `${output.agent}: ${output.reason || output.status}`) }
      });
    }
    if (hasLong && hasShort && Math.abs(longScore - shortScore) <= this.options.conflictTolerance) {
      const longThesis = bestForDirection(active, 'LONG');
      const shortThesis = bestForDirection(active, 'SHORT');
      return this.finalize({
        symbol, market, timeframe,
        radarMode: 'PRE_MOVEMENT',
        finalStatus: 'CONFLICT',
        finalDirection: 'NEUTRAL',
        confirmed: false,
        finalConfidence: Math.max(longScore, shortScore),
        opportunityState: 'WATCH',
        mergedAgents: active.map(output => output.agent),
        rejectedTheses: summarizeRejected(active),
        confirmationPlan: {
          triggerPrice: null,
          triggerType: 'DECISION_ZONE',
          confirmationText: `Ativo em zona de decisao: LONG acima de ${formatLevel(longThesis?.confirmationPlan?.triggerPrice ?? longThesis?.triggerPrice)}; SHORT abaixo de ${formatLevel(shortThesis?.confirmationPlan?.triggerPrice ?? shortThesis?.triggerPrice)}.`,
          retestRequired: true,
          volumeRequired: true
        },
        earlyEntryPlan: {
          allowed: false,
          risk: 'HIGH',
          warning: 'Conflito direcional; entrada antecipada nao recomendada.',
          suggestedBehavior: 'Aguardar um dos lados confirmar com candle fechado.'
        },
        invalidationPlan: {
          invalidationPrice: null,
          invalidationText: 'Sem invalidacao unica enquanto houver conflito direcional.'
        },
        missingConfirmations: ['DIRECTION_RESOLUTION', 'PRICE_CONFIRMATION', 'VOLUME', 'RISK_PLAN'],
        blockers: [...blockers, 'DIRECTIONAL_CONFLICT'],
        confirmations,
        warnings,
        sendToRadar: true,
        sendToAutoSignals: false,
        executionCandidate: false,
        agentTrace,
        decisionTrace: { route: 'conflict_wait', scores: { LONG: longScore, SHORT: shortScore }, thresholds: this.thresholds(), rr: null, freshness: null, reasons: ['Agentes apontam direcoes opostas com forca semelhante.'] }
      });
    }

    const finalDirection = longScore >= shortScore ? 'LONG' : 'SHORT';
    const aligned = active.filter(output => output.direction === finalDirection || output.direction === 'NEUTRAL');
    const directional = aligned.filter(output => output.direction === finalDirection);
    const winner = directional.sort((a, b) => statusRank(b.status) - statusRank(a.status) || b.confidence - a.confidence)[0] || aligned[0];
    const riskBlock = active.find(output => output.agent === 'RiskPlanAgent' && output.status === 'BLOCKED');
    const mtfBlock = active.find(output => output.agent === 'MultiTimeframeBiasAgent' && output.status === 'BLOCKED');
    const volumeWeak = active.find(output => output.agent === 'VolumeConfirmationAgent' && output.warnings?.some(warning => ['VOLUME_TOO_WEAK_FOR_CONFIRMATION', 'LOW_RELATIVE_VOLUME'].includes(warning)));
    const mtfCounter = active.find(output => output.agent === 'MultiTimeframeBiasAgent' && output.warnings?.includes('SIGNAL_COUNTER_HIGHER_TIMEFRAME'));
    const riskBlocksWinner = riskBlock && isSameThesis(riskBlock, winner);
    const strongestStatus = riskBlocksWinner || mtfBlock ? 'BLOCKED' : chooseFinalStatus(directional);
    const entry = winner?.entryZone?.midpoint ?? winner?.triggerPrice;
    const planOk = validDirectionalPlan(finalDirection, Number(entry), Number(winner?.stopLoss), winner?.takeProfit || []);
    let finalStatus = planOk || ['WATCHING', 'SETUP', 'BLOCKED'].includes(strongestStatus)
      ? strongestStatus
      : strongestStatus === 'EXECUTABLE' || strongestStatus === 'ENTRY'
        ? 'BLOCKED'
        : strongestStatus;
    let finalConfidence = Math.min(this.options.confidenceCap, Math.round(sideScore(directional, finalDirection) + confirmationBonus(aligned)));
    const rr = Number(winner?.riskReward);
    const finalBlockers = [...blockers];
    if (!planOk && ['ENTRY', 'EXECUTABLE'].includes(strongestStatus)) finalBlockers.push('PLAN_INCOMPLETE');
    if (Number.isFinite(rr) && rr < this.options.minRiskReward) finalBlockers.push('RR_BELOW_MINIMUM');
    if (volumeWeak && ['ENTRY', 'EXECUTABLE'].includes(finalStatus)) finalBlockers.push('VOLUME_TOO_WEAK_FOR_CONFIRMED_SIGNAL');
    if (mtfCounter) finalConfidence = Math.max(0, finalConfidence - 12);
    if (mtfCounter && finalStatus === 'EXECUTABLE') finalStatus = 'ENTRY';
    const confirmed = winner?.confirmed === true && ['ENTRY', 'EXECUTABLE'].includes(finalStatus) && !finalBlockers.length;

    return this.finalize({
      symbol, market, timeframe,
      radarMode: confirmed ? 'CONFIRMED' : finalStatus === 'WAIT_CONFIRMATION' || finalStatus === 'SETUP' ? 'CONFIRMATION_PENDING' : 'PRE_MOVEMENT',
      finalStatus: finalBlockers.length && ['ENTRY', 'EXECUTABLE'].includes(finalStatus) ? 'BLOCKED' : finalStatus,
      finalDirection,
      confirmed,
      finalConfidence,
      finalScore: finalConfidence,
      opportunityState: opportunityState(finalStatus, finalBlockers),
      mergedAgents: aligned.map(output => output.agent),
      winningThesis: winner?.reason || '',
      rejectedTheses: summarizeRejected([
        ...active.filter(output => output.direction && output.direction !== finalDirection && output.direction !== 'NEUTRAL'),
        ...(riskBlock && !riskBlocksWinner ? [riskBlock] : [])
      ]),
      entryZone: winner?.entryZone || null,
      stopLoss: winner?.stopLoss ?? null,
      takeProfit: winner?.takeProfit || [],
      riskReward: winner?.riskReward ?? null,
      confirmationPlan: winner?.confirmationPlan || null,
      earlyEntryPlan: winner?.earlyEntryPlan || null,
      invalidationPlan: winner?.invalidationPlan || null,
      missingConfirmations: unique([
        ...(winner?.missingConfirmations || []),
        ...aligned.flatMap(output => output.missingConfirmations || [])
      ]),
      blockers: unique(finalBlockers),
      confirmations,
      warnings,
      sendToRadar: true,
      sendToAutoSignals: confirmed && finalStatus === 'EXECUTABLE',
      executionCandidate: confirmed && finalStatus === 'EXECUTABLE',
      agentTrace,
      agents: buildAgentsForUi(outputs),
      decisionTrace: {
        route: `merged_${finalDirection.toLowerCase()}`,
        scores: { LONG: longScore, SHORT: shortScore },
        thresholds: this.thresholds(),
        rr: winner?.riskReward ?? null,
        freshness: context.freshness ?? null,
        stableId: stableSignalId({ symbol, timeframe, direction: finalDirection, pattern: winner?.pattern, phase: winner?.phase, entryZone: winner?.entryZone }),
        reasons: aligned.map(output => `${output.agent}: ${output.status} ${output.reason || ''}`.trim())
      }
    });
  }

  thresholds() {
    return {
      confidenceCap: this.options.confidenceCap,
      conflictTolerance: this.options.conflictTolerance,
      minRiskReward: this.options.minRiskReward
    };
  }

  finalize(result) {
    return {
      symbol: result.symbol || '',
      market: result.market || 'crypto',
      timeframe: result.timeframe || '15m',
      radarMode: result.radarMode || 'PRE_MOVEMENT',
      finalStatus: FINAL_STATUS_SET.has(result.finalStatus) ? result.finalStatus : 'NO_SIGNAL',
      finalDirection: result.finalDirection || 'NEUTRAL',
      confirmed: Boolean(result.confirmed),
      finalConfidence: Math.max(0, Math.min(100, Number(result.finalConfidence || 0))),
      finalScore: Math.max(0, Math.min(100, Number(result.finalScore ?? result.finalConfidence ?? 0))),
      confidence: Math.max(0, Math.min(100, Number(result.confidence ?? result.finalConfidence ?? 0))),
      direction: result.direction || result.finalDirection || 'NEUTRAL',
      status: FINAL_STATUS_SET.has(result.status || result.finalStatus) ? (result.status || result.finalStatus) : 'NO_SIGNAL',
      signalType: result.signalType || signalTypeFor(result.finalStatus),
      riskLevel: result.riskLevel || riskLevelFor(result.finalStatus, result.blockers || [], result.warnings || []),
      entryAllowed: Boolean(result.entryAllowed ?? (['ENTRY', 'EXECUTABLE'].includes(result.finalStatus) && !(result.blockers || []).length)),
      summary: result.summary || buildSummary(result),
      why: result.why || buildWhy(result),
      nextSteps: result.nextSteps || buildNextSteps(result),
      opportunityState: result.opportunityState || 'WATCH',
      mergedAgents: result.mergedAgents || [],
      winningThesis: result.winningThesis || '',
      rejectedTheses: result.rejectedTheses || [],
      entryZone: result.entryZone || null,
      stopLoss: result.stopLoss ?? null,
      takeProfit: result.takeProfit || [],
      riskReward: result.riskReward ?? null,
      confirmationPlan: result.confirmationPlan || null,
      earlyEntryPlan: result.earlyEntryPlan || null,
      invalidationPlan: result.invalidationPlan || null,
      missingConfirmations: unique(result.missingConfirmations || []),
      blockers: unique(result.blockers || []),
      confirmations: unique(result.confirmations || []),
      warnings: unique(result.warnings || []),
      agents: result.agents || buildAgentsForUi(result.agentTrace || []),
      agentTrace: result.agentTrace || [],
      decisionTrace: result.decisionTrace || { route: '', scores: {}, thresholds: this.thresholds(), rr: null, freshness: null, reasons: [] },
      sendToRadar: Boolean(result.sendToRadar),
      sendToAutoSignals: Boolean(result.sendToAutoSignals),
      executionCandidate: Boolean(result.executionCandidate)
    };
  }
}

function sideScore(outputs, direction) {
  const directional = outputs.filter(output => output.direction === direction);
  if (!directional.length) return 0;
  const weighted = directional.map(output => Number(output.score ?? output.confidence ?? 0) * Number(output.weight || 1));
  const strongest = Math.max(...weighted);
  const support = directional.slice(1).reduce((sum, output) => sum + Math.min(8, Number(output.score ?? output.confidence ?? 0) * Number(output.weight || 1) * 0.08), 0);
  return Math.round(Math.min(100, strongest + support));
}

function chooseFinalStatus(outputs) {
  if (outputs.some(output => output.status === 'EXECUTABLE')) return 'EXECUTABLE';
  if (outputs.some(output => output.status === 'ENTRY')) return 'ENTRY';
  if (outputs.some(output => output.status === 'SCOUT_READY')) return 'SCOUT_READY';
  if (outputs.some(output => output.status === 'WAIT_CONFIRMATION')) return 'WAIT_CONFIRMATION';
  if (outputs.some(output => output.status === 'SETUP')) return 'SETUP';
  if (outputs.some(output => output.status === 'PRE_MOVEMENT')) return 'PRE_MOVEMENT';
  if (outputs.some(output => output.status === 'WATCHING')) return 'WATCHING';
  if (outputs.some(output => output.status === 'BLOCKED')) return 'BLOCKED';
  return 'NO_SIGNAL';
}

function confirmationBonus(outputs) {
  return Math.min(12, unique(outputs.flatMap(output => output.confirmations || [])).length * 2);
}

function opportunityState(status, blockers) {
  if (blockers?.length) return 'BLOCKED';
  if (status === 'EXECUTABLE') return 'FULL_EXECUTABLE';
  if (status === 'ENTRY') return 'ENTRY_READY';
  if (status === 'SCOUT_READY' || status === 'SETUP') return 'SCOUT_READY';
  if (status === 'WAIT_CONFIRMATION') return 'WAIT_CONFIRMATION';
  if (status === 'PRE_MOVEMENT' || status === 'WATCHING') return 'WATCH';
  if (status === 'BLOCKED') return 'BLOCKED';
  return 'WATCH';
}

function summarizeRejected(outputs) {
  return outputs.map(output => ({
    agent: output.agent,
    direction: output.direction,
    status: output.status,
    confidence: output.confidence,
    reason: output.reason || (output.blockers?.length ? `Rejeitada por ${output.blockers.join(', ')}` : '')
  }));
}

function buildAgentTrace(outputs) {
  return outputs.map(output => ({
    agent: output.agent,
    uiLabel: output.uiLabel || output.agent,
    status: output.status,
    radarMode: output.radarMode,
    direction: output.direction,
    bias: output.bias,
    confirmed: Boolean(output.confirmed),
    confidence: output.confidence,
    score: output.score ?? output.confidence,
    weight: output.weight ?? 1,
    riskLevel: output.riskLevel,
    pattern: output.pattern,
    phase: output.phase,
    reason: output.reason,
    explain: output.explain || [],
    blockers: output.blockers || [],
    warnings: output.warnings || [],
    confirmations: output.confirmations || [],
    missingConfirmations: output.missingConfirmations || [],
    confirmationPlan: output.confirmationPlan || null,
    invalidationPlan: output.invalidationPlan || null
  }));
}

function buildAgentsForUi(outputs) {
  return (outputs || []).map(output => ({
    agent: output.agent,
    uiLabel: output.uiLabel || output.agent,
    status: output.status,
    direction: output.direction,
    bias: output.bias || (output.direction === 'LONG' ? 'bullish' : output.direction === 'SHORT' ? 'bearish' : 'neutral'),
    score: Number(output.score ?? output.confidence ?? 0),
    confidence: Number(output.confidence ?? output.score ?? 0),
    weight: Number(output.weight || 1),
    riskLevel: output.riskLevel || 'MEDIUM',
    explain: output.explain || [],
    confirmations: output.confirmations || [],
    warnings: output.warnings || [],
    blockers: output.blockers || []
  }));
}

function signalTypeFor(status) {
  if (status === 'ENTRY' || status === 'EXECUTABLE') return 'confirmed_signal';
  if (status === 'PRE_MOVEMENT' || status === 'SETUP' || status === 'SCOUT_READY') return 'early_opportunity';
  if (status === 'WATCHING' || status === 'WAIT_CONFIRMATION' || status === 'CONFLICT') return 'wait';
  return 'no_trade';
}

function riskLevelFor(status, blockers = [], warnings = []) {
  if (blockers.length || status === 'BLOCKED' || status === 'CONFLICT') return 'HIGH';
  if (warnings.some(warning => /WEAK|COUNTER|CHASE|LATE|AGAINST/.test(warning))) return 'HIGH';
  if (status === 'ENTRY' || status === 'EXECUTABLE') return 'LOW';
  return 'MEDIUM';
}

function buildSummary(result) {
  const direction = result.finalDirection || 'NEUTRAL';
  const status = result.finalStatus || 'NO_SIGNAL';
  if (status === 'CONFLICT') return 'Agentes detectaram zona de decisao com leituras opostas.';
  if (status === 'NO_SIGNAL') return 'Nenhum agente encontrou tese relevante.';
  if (status === 'BLOCKED') return `Tese ${direction} bloqueada pelos filtros dos agentes.`;
  if (status === 'ENTRY' || status === 'EXECUTABLE') return `Tese ${direction} confirmada pelos agentes, sujeita ao plano de risco.`;
  return `Tese ${direction} em observacao; ainda falta confirmacao.`;
}

function buildWhy(result) {
  return unique([
    result.winningThesis,
    ...(result.confirmations || []).slice(0, 5).map(item => `Confirmacao: ${item}`),
    ...(result.decisionTrace?.reasons || []).slice(0, 3)
  ]);
}

function buildNextSteps(result) {
  const steps = [];
  if (result.confirmationPlan?.confirmationText) steps.push(result.confirmationPlan.confirmationText);
  if (result.missingConfirmations?.length) steps.push(`Aguardar: ${result.missingConfirmations.slice(0, 3).join(', ')}.`);
  if (result.invalidationPlan?.invalidationText) steps.push(result.invalidationPlan.invalidationText);
  if (result.blockers?.length) steps.push(`Resolver bloqueios: ${result.blockers.slice(0, 3).join(', ')}.`);
  return unique(steps).slice(0, 5);
}

function isSameThesis(blocker, winner) {
  if (!blocker || !winner) return false;
  if (blocker.direction && winner.direction && blocker.direction !== winner.direction) return false;
  const blockerPattern = String(blocker.pattern || '').toLowerCase();
  const winnerPattern = String(winner.pattern || '').toLowerCase();
  if (blockerPattern && winnerPattern && blockerPattern !== winnerPattern && blockerPattern !== 'risk_plan') return false;
  return true;
}

function bestForDirection(outputs, direction) {
  return outputs
    .filter(output => output.direction === direction)
    .sort((a, b) => statusRank(b.status) - statusRank(a.status) || Number(b.confidence || 0) - Number(a.confidence || 0))[0] || null;
}

function formatLevel(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 'nivel pendente';
  if (Math.abs(parsed) >= 1000) return parsed.toFixed(2);
  if (Math.abs(parsed) >= 1) return parsed.toFixed(4);
  return parsed.toFixed(6);
}

function unique(values) {
  return [...new Set((values || []).map(value => String(value || '').trim()).filter(Boolean))];
}
