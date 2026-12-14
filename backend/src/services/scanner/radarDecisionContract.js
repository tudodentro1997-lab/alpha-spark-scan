import { normalizeTechnicalDirection } from '../analysis/signalDirection.js';

export function resolveRadarOperationalDecision(analysis = {}) {
  const direction = normalizeTechnicalDirection(analysis.rawSignal || analysis.direction || analysis.signal);
  return Object.freeze({
    direction,
    technicalScore: Number(analysis.technicalScore ?? analysis.score100 ?? analysis.confidenceScore ?? 0),
    analysisStage: analysis.analysisStage || analysis.signalStage || 'NEUTRAL',
    eligibleForDirectionalRadar: direction === 'LONG' || direction === 'SHORT',
  });
}
