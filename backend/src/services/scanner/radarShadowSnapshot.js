// Agent output is observational and must not be inherited from an older analysis.
export function refreshRadarShadowSnapshot(data, analysis) {
  const result = { ...(data || {}), nexusAgentsShadow: analysis?.nexusAgentsShadow ?? null };
  const observed = analysis?.movementStageObservation;
  const identity = analysis?.analysisIdentity;
  if (observed || Object.hasOwn(data || {}, 'movementStageObservation')) {
    const matches = observed?.version === 'movement-stage-observation-v1' && observed.operational === false &&
      observed.executionPermission === 'NOT_EVALUATED' && Number.isFinite(observed.decisionAt) &&
      /^[a-f0-9]{64}$/.test(observed.snapshotHash || '') && typeof analysis?.opportunityId === 'string' &&
      analysis.opportunityId.length > 0 && identity?.symbol && identity?.exchange && identity?.marketType &&
      identity.symbol === observed.identity?.symbol && identity.exchange === observed.identity?.exchange &&
      identity.marketType === observed.identity?.marketType;
    result.movementStageObservation = matches ? { ...observed, opportunityId: analysis.opportunityId } : null;
  }
  return result;
}
