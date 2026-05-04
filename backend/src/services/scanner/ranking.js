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
    
    // Fluxo mínimo via ADX (compatível com formatos legados: adx.value ou adx.adx)
    const adxValueRaw = instFlow?.adx?.value ?? instFlow?.adx?.adx ?? instFlow?.adx;
    const adxValue = typeof adxValueRaw === 'number' ? adxValueRaw : Number(adxValueRaw);
    const hasAdxFlow = Number.isFinite(adxValue) && adxValue > 25;

    const isTopFlow = hasLongFlow || hasShortFlow || hasAdxFlow;

    // CVD como gate direcional (com fallback neutro para não matar setup válido)
    const isLong = signal.rawSignal === 'LONG';
    const isShort = signal.rawSignal === 'SHORT';
    const cvdNeutral = Math.abs(cvd) < 1e-8;
    const cvdAligned = isLong ? (cvdBullish || cvdNeutral) : isShort ? (cvdBearish || cvdNeutral) : false;

    return hasScore && isTopFlow && cvdAligned;
  });
}
