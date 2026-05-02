/**
 * Ranking Dinâmico de Ativos
 * Organiza os resultados da varredura por pontuação de confiança.
 */
export function rankAssets(results) {
  if (!results || !Array.isArray(results)) return [];

  return [...results].sort((a, b) => {
    // 1. Prioridade por Confidence Score
    if (b.confidenceScore !== a.confidenceScore) {
      return b.confidenceScore - a.confidenceScore;
    }
    
    // 2. Prioridade por Volume (Liquidez) como desempate
    return (b.volume24h || 0) - (a.volume24h || 0);
  });
}

/**
 * Filtro de Elite para o Bot Bebel
 * ✅ FIX: CVD normalizado como % do volume total para comparação em escala correta
 */
export function getEliteSignals(rankedResults, minScore = 85) {
  return rankedResults.filter(signal => {
    const hasScore = signal.confidenceScore >= minScore;
    const instFlow = signal.institutionalFlow;
    
    const cvd = instFlow?.cvd || 0;
    const cvdBullish = cvd > 0;
    const cvdBearish = cvd < 0;

    // ✅ FIX: Verificar flow institucional via flags da análise (escala correta)
    const hasLongFlow = instFlow?.long?.cvdBullish || instFlow?.long?.absorptionBullish;
    const hasShortFlow = instFlow?.short?.cvdBearish || instFlow?.short?.absorptionBearish;
    
    // Fluxo mínimo via ADX (confirmação de tendência com força)
    const hasAdxFlow = instFlow?.adx?.value > 25;

    const isTopFlow = hasLongFlow || hasShortFlow || hasAdxFlow;

    // CVD deve confirmar a direção do sinal
    const cvdAligned = signal.rawSignal === 'LONG' ? cvdBullish : cvdBearish;

    return hasScore && isTopFlow && cvdAligned;
  });
}
