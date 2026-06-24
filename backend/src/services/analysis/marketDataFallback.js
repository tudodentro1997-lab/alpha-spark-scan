const DATA_UNAVAILABLE = 'dados indisponíveis';

const REAL_DATA_WARNING = 'Dados reais insuficientes para gerar uma análise confiável neste momento.';

export function canUseDevelopmentMock(options = {}) {
  if (options.allowMock === true) return true;
  if (process.env.ALLOW_MARKET_INTELLIGENCE_MOCKS === 'true') return true;
  return process.env.NODE_ENV !== 'production';
}

export function buildUnavailableMarketAnalysis({ symbol, marketType, reason, missingSources = [] }) {
  const warnings = [
    REAL_DATA_WARNING,
    ...(reason ? [reason] : []),
    ...(missingSources.length ? [`Fontes indisponíveis: ${missingSources.join(', ')}.`] : [])
  ];

  const base = {
    symbol: String(symbol || '').toUpperCase(),
    marketType,
    finalBias: 'neutral',
    confidenceLevel: 'low',
    isMock: false,
    source: 'fallback_sem_dados_reais',
    technicalAnalysis: DATA_UNAVAILABLE,
    macroSectorAnalysis: DATA_UNAVAILABLE,
    flowAnalysis: DATA_UNAVAILABLE,
    catalystAnalysis: DATA_UNAVAILABLE,
    riskAnalysis: {
      summary: 'Análise bloqueada por ausência de dados reais suficientes.',
      score: 0,
      dataQuality: 'insuficiente'
    },
    warnings
  };

  if (marketType === 'stock') {
    return {
      ...base,
      fundamentalAnalysis: DATA_UNAVAILABLE,
      dividendAnalysis: DATA_UNAVAILABLE,
      valuationAnalysis: DATA_UNAVAILABLE
    };
  }

  if (marketType === 'crypto') {
    return {
      ...base,
      fundamentalAnalysis: DATA_UNAVAILABLE
    };
  }

  return base;
}
