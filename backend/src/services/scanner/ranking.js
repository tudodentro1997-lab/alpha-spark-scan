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
    
    // ✅ FIX V3.0: Fluxo mínimo via ADX não substitui mais a necessidade de agressão real (CVD)
    const adxValueRaw = instFlow?.adx?.value ?? instFlow?.adx?.adx ?? instFlow?.adx;
    const adxValue = typeof adxValueRaw === 'number' ? adxValueRaw : Number(adxValueRaw);
    const hasAdxFlow = Number.isFinite(adxValue) && adxValue > 25;

    // Para ser Top Flow, deve haver sinal claro de agressão/absorção de Smart Money
    const isTopFlow = hasLongFlow || hasShortFlow;

    // ✅ FIX V3.0: CVD estrito. Removemos o fallback de 'cvdNeutral'. O dinheiro tem que estar empurrando.
    const isLong = signal.rawSignal === 'LONG';
    const isShort = signal.rawSignal === 'SHORT';
    
    const cvdAligned = isLong ? cvdBullish : isShort ? cvdBearish : false;

    // Exigimos Score, Fluxo Direto de Agressão e CVD a favor da operação
    return hasScore && isTopFlow && cvdAligned;
  });
}
