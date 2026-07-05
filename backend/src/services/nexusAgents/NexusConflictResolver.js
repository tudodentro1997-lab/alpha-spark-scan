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
        decisionTrace: { route: 'no_active_agents', scores: {}, thresholds: this.thresholds(), rr: null, freshness: null, reasons: ['Nenhum agente encontrou padrao relevante.'] }
      });
    }

    const longScore = sideScore(active, 'LONG');
    const shortScore = sideScore(active, 'SHORT');
    const hasLong = longScore > 0;
    const hasShort = shortScore > 0;
    if (hasLong && hasShort && Math.abs(longScore - shortScore) <= this.options.conflictTolerance) {
      return this.finalize({
        symbol, market, timeframe,
        finalStatus: 'CONFLICT',
        finalDirection: 'NEUTRAL',
        finalConfidence: Math.max(longScore, shortScore),
        opportunityState: 'WATCH',
        mergedAgents: active.map(output => output.agent),
        rejectedTheses: summarizeRejected(active),
        blockers: [...blockers, 'DIRECTIONAL_CONFLICT'],
        confirmations,
        warnings,
        sendToRadar: true,
        executionCandidate: false,
        decisionTrace: { route: 'conflict_wait', scores: { LONG: longScore, SHORT: shortScore }, thresholds: this.thresholds(), rr: null, freshness: null, reasons: ['Agentes apontam direcoes opostas com forca semelhante.'] }
      });
    }

    const finalDirection = longScore >= shortScore ? 'LONG' : 'SHORT';
    const aligned = active.filter(output => output.direction === finalDirection || output.direction === 'NEUTRAL');
    const directional = aligned.filter(output => output.direction === finalDirection);
    const winner = directional.sort((a, b) => statusRank(b.status) - statusRank(a.status) || b.confidence - a.confidence)[0] || aligned[0];
    const riskBlock = active.find(output => output.agent === 'RiskPlanAgent' && output.status === 'BLOCKED');
    const mtfBlock = active.find(output => output.agent === 'MultiTimeframeBiasAgent' && output.status === 'BLOCKED');
    const strongestStatus = riskBlock || mtfBlock ? 'BLOCKED' : chooseFinalStatus(directional);
    const entry = winner?.entryZone?.midpoint ?? winner?.triggerPrice;
    const planOk = validDirectionalPlan(finalDirection, Number(entry), Number(winner?.stopLoss), winner?.takeProfit || []);
    const finalStatus = planOk || ['WATCHING', 'SETUP', 'BLOCKED'].includes(strongestStatus)
      ? strongestStatus
      : strongestStatus === 'EXECUTABLE' || strongestStatus === 'ENTRY'
        ? 'BLOCKED'
        : strongestStatus;
    const finalConfidence = Math.min(this.options.confidenceCap, Math.round(sideScore(directional, finalDirection) + confirmationBonus(aligned)));
    const rr = Number(winner?.riskReward);
    const finalBlockers = [...blockers];
    if (!planOk && ['ENTRY', 'EXECUTABLE'].includes(strongestStatus)) finalBlockers.push('PLAN_INCOMPLETE');
    if (Number.isFinite(rr) && rr < this.options.minRiskReward) finalBlockers.push('RR_BELOW_MINIMUM');

    return this.finalize({
      symbol, market, timeframe,
      finalStatus: finalBlockers.length && ['ENTRY', 'EXECUTABLE'].includes(finalStatus) ? 'BLOCKED' : finalStatus,
      finalDirection,
      finalConfidence,
      opportunityState: opportunityState(finalStatus, finalBlockers),
      mergedAgents: aligned.map(output => output.agent),
      winningThesis: winner?.reason || '',
      rejectedTheses: summarizeRejected(active.filter(output => output.direction && output.direction !== finalDirection && output.direction !== 'NEUTRAL')),
      entryZone: winner?.entryZone || null,
      stopLoss: winner?.stopLoss ?? null,
      takeProfit: winner?.takeProfit || [],
      riskReward: winner?.riskReward ?? null,
      blockers: unique(finalBlockers),
      confirmations,
      warnings,
      sendToRadar: ['WATCHING', 'SETUP', 'ENTRY', 'EXECUTABLE', 'CONFLICT'].includes(finalStatus),
      executionCandidate: finalStatus === 'EXECUTABLE' && !finalBlockers.length,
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
      finalStatus: FINAL_STATUS_SET.has(result.finalStatus) ? result.finalStatus : 'NO_SIGNAL',
      finalDirection: result.finalDirection || 'NEUTRAL',
      finalConfidence: Math.max(0, Math.min(100, Number(result.finalConfidence || 0))),
      opportunityState: result.opportunityState || 'WATCH',
      mergedAgents: result.mergedAgents || [],
      winningThesis: result.winningThesis || '',
      rejectedTheses: result.rejectedTheses || [],
      entryZone: result.entryZone || null,
      stopLoss: result.stopLoss ?? null,
      takeProfit: result.takeProfit || [],
      riskReward: result.riskReward ?? null,
      blockers: unique(result.blockers || []),
      confirmations: unique(result.confirmations || []),
      warnings: unique(result.warnings || []),
      decisionTrace: result.decisionTrace || { route: '', scores: {}, thresholds: this.thresholds(), rr: null, freshness: null, reasons: [] },
      sendToRadar: Boolean(result.sendToRadar),
      executionCandidate: Boolean(result.executionCandidate)
    };
  }
}

function sideScore(outputs, direction) {
  const directional = outputs.filter(output => output.direction === direction);
  if (!directional.length) return 0;
  const strongest = Math.max(...directional.map(output => Number(output.confidence || 0)));
  const support = directional.slice(1).reduce((sum, output) => sum + Math.min(8, Number(output.confidence || 0) * 0.08), 0);
  return Math.round(Math.min(100, strongest + support));
}

function chooseFinalStatus(outputs) {
  if (outputs.some(output => output.status === 'EXECUTABLE')) return 'EXECUTABLE';
  if (outputs.some(output => output.status === 'ENTRY')) return 'ENTRY';
  if (outputs.some(output => output.status === 'SETUP')) return 'SETUP';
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
  if (status === 'SETUP') return 'SCOUT_READY';
  if (status === 'WATCHING') return 'WATCH';
  if (status === 'BLOCKED') return 'BLOCKED';
  return 'WATCH';
}

function summarizeRejected(outputs) {
  return outputs.map(output => ({
    agent: output.agent,
    direction: output.direction,
    status: output.status,
    confidence: output.confidence,
    reason: output.reason
  }));
}

function unique(values) {
  return [...new Set((values || []).map(value => String(value || '').trim()).filter(Boolean))];
}
