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
 */
export function getEliteSignals(rankedResults, minScore = 85) {
  return rankedResults.filter(signal => {
    const hasScore = signal.confidenceScore >= minScore;
    const instFlow = signal.institutionalFlow;
    
    // Filtro CVD (FASE 4): Volume Delta deve confirmar a direção ou mostrar absorção
    const cvdBullish = instFlow.cvd > 0;
    const cvdBearish = instFlow.cvd < 0;

    const isTopFlow = instFlow?.long?.cvdBullish || instFlow?.short?.cvdBearish || Math.abs(instFlow.cvd) > (signal.volume24h / 5000); // 0.02% do vol 24h em 100 trades

    return hasScore && isTopFlow && (signal.rawSignal === 'LONG' ? cvdBullish : cvdBearish);
  });
}
