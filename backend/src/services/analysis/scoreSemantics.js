export const TECHNICAL_SCORE_SEMANTICS = Object.freeze({
  version: 'technical-score-semantics-v1',
  type: 'HEURISTIC_TECHNICAL_RANKING',
  label: 'Pontuação técnica',
  scale: { min: 0, max: 100 },
  calibratedProbability: false,
  disclaimer: 'Pontuação de confluência técnica; não representa probabilidade calibrada de acerto.'
});

export function getTechnicalScoreSemantics() {
  return {
    ...TECHNICAL_SCORE_SEMANTICS,
    scale: { ...TECHNICAL_SCORE_SEMANTICS.scale }
  };
}
