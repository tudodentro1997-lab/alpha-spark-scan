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
    const isLong = signal.rawSignal === 'LONG';
    const isShort = signal.rawSignal === 'SHORT';
    const isExecutable = signal.isExecutable === true && signal.signalStage === 'EXECUTABLE';
    const hasStructuralTarget = signal.tradeStrategy?.hasStructuralTarget === true
      && signal.tradeStrategy?.tpSource !== 'Mathematical RR 3:1';
    const hasNoExecutionBlockers = !signal.executionBlockers || signal.executionBlockers.length === 0;
    
    // Filtro básico de liquidez (pelo menos 1 Milhão de Dólares em 24h)
    // Evita que a Bebel entre em moedas mortas ou manipuláveis
    const hasVolume = (signal.volume24h || 0) >= 1000000;
    
    // O motor principal já consolida VWAP, Volume, SMC e MTF no confidenceScore.
    // O antigo proxy de CVD era apenas Volume Momentum; a decisao fica no score calibrado e na liquidez.
    return hasScore && (isLong || isShort) && hasVolume && isExecutable && hasStructuralTarget && hasNoExecutionBlockers;
  });
}
