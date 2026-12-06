export function partialWeightsFor(model = null) {
  const normalized = String(model || '').toLowerCase();
  if (normalized === 'principal' || normalized === 'main') return { tp1_weight: 0.50, tp2_weight: 0.25, tp3_weight: 0.25 };
  if (normalized === 'conservador' || normalized === 'conservative') return { tp1_weight: 0.70, tp2_weight: 0.20, tp3_weight: 0.10 };
  if (normalized === 'agressivo' || normalized === 'aggressive') return { tp1_weight: 0.33, tp2_weight: 0.33, tp3_weight: 0.34 };
  return null;
}

export function managementStrategyFor(setup, executionMode = 'FULL', partialModel = null) {
  const promptWeights = partialWeightsFor(partialModel);
  if (promptWeights) return promptWeights;

  const mode = String(executionMode || 'FULL').toUpperCase();
  const normalizedSetup = String(setup || '').toUpperCase();
  const isContinuation = /CONTINUATION|PULLBACK|BREAKOUT|BREAKDOWN/.test(normalizedSetup);
  if (isContinuation) {
    return mode === 'SCOUT'
      ? { tp1_weight: 0.30, tp2_weight: 0.25, tp3_weight: 0.20 }
      : { tp1_weight: 0.40, tp2_weight: 0.25, tp3_weight: 0.20 };
  }
  if (/REVERSAL/.test(normalizedSetup)) {
    return { tp1_weight: 0.50, tp2_weight: 0.25, tp3_weight: 0.15 };
  }
  return mode === 'SCOUT'
    ? { tp1_weight: 0.40, tp2_weight: 0.25, tp3_weight: 0.20 }
    : { tp1_weight: 0.50, tp2_weight: 0.30, tp3_weight: 0.20 };
}
