export function buildNexusAgentExplanation(finalResult = {}) {
  const status = finalResult.status || finalResult.finalStatus || 'NO_SIGNAL';
  const direction = finalResult.direction || finalResult.finalDirection || 'NEUTRAL';
  const signalType = finalResult.signalType || classifySignalType(status);
  const missing = finalResult.missingConfirmations || [];
  const blockers = finalResult.blockers || [];
  const warnings = finalResult.warnings || [];
  const why = finalResult.why?.length ? finalResult.why : buildWhy(finalResult);

  return {
    title: titleFor(signalType, status),
    subtitle: subtitleFor({ status, direction, missing, blockers }),
    why,
    warnings,
    blockers,
    risk: finalResult.riskLevel || 'HIGH',
    nextSteps: finalResult.nextSteps?.length ? finalResult.nextSteps : buildNextSteps(finalResult),
    agents: (finalResult.agents || finalResult.agentTrace || []).map(agent => ({
      agent: agent.agent,
      label: agent.uiLabel || agent.agent,
      status: agent.status,
      direction: agent.direction,
      score: agent.score ?? agent.confidence,
      explain: agent.explain || []
    }))
  };
}

function classifySignalType(status) {
  if (status === 'EXECUTABLE' || status === 'ENTRY') return 'confirmed_signal';
  if (status === 'PRE_MOVEMENT' || status === 'SETUP' || status === 'SCOUT_READY') return 'early_opportunity';
  if (status === 'WAIT_CONFIRMATION' || status === 'WATCHING' || status === 'CONFLICT') return 'wait';
  return 'no_trade';
}

function titleFor(signalType, status) {
  if (status === 'CONFLICT') return 'Zona de decisao detectada';
  if (signalType === 'confirmed_signal') return 'Sinal confirmado pelos agentes';
  if (signalType === 'early_opportunity') return 'Oportunidade antecipada detectada';
  if (signalType === 'wait') return 'Aguardando confirmacao';
  return 'Sem oportunidade operacional';
}

function subtitleFor({ status, direction, missing, blockers }) {
  if (blockers.length) return `Bloqueado por: ${blockers.slice(0, 2).join(', ')}.`;
  if (status === 'CONFLICT') return 'Agentes apontam direcoes opostas; aguardar resolucao.';
  if (direction === 'NEUTRAL') return 'Sem direcao dominante no momento.';
  if (missing.length) return `${direction} em avaliacao; falta ${missing.slice(0, 2).join(', ')}.`;
  return `${direction} com leitura dos agentes consolidada.`;
}

function buildWhy(finalResult) {
  return [
    finalResult.summary,
    finalResult.winningThesis,
    ...(finalResult.confirmations || []).slice(0, 4).map(item => `Confirmacao: ${item}`)
  ].filter(Boolean);
}

function buildNextSteps(finalResult) {
  const steps = [];
  if (finalResult.confirmationPlan?.confirmationText) steps.push(finalResult.confirmationPlan.confirmationText);
  if (finalResult.missingConfirmations?.length) steps.push(`Aguardar: ${finalResult.missingConfirmations.slice(0, 3).join(', ')}.`);
  if (finalResult.invalidationPlan?.invalidationText) steps.push(finalResult.invalidationPlan.invalidationText);
  if (!steps.length) steps.push('Manter monitoramento; nao executar sem confirmacao e plano de risco.');
  return steps;
}
