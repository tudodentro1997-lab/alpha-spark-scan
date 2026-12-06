/**
 * Stock Intelligence Service
 * Integrates real-time stock market data from Yahoo Finance via Exchange facade.
 * Computes technical indicators, fundamental ratios (EPS, BVPS), dividend yields,
 * valuation multiples (PE, PB) and fallbacks.
 */

import { exchange } from '../exchange.js';
import logger from '../../utils/logger.js';
import { prepareTraditionalTechnicalData } from './traditionalTechnicalData.js';
import { buildUnavailableMarketAnalysis, canUseDevelopmentMock } from './marketDataFallback.js';

/**
 * Calculates exponential moving average.
 */
function calculateEMA(prices, period) {
  if (prices.length < period) return null;
  const k = 2 / (period + 1);
  let ema = prices.slice(0, period).reduce((sum, p) => sum + p, 0) / period;
  for (let i = period; i < prices.length; i++) {
    ema = prices[i] * k + ema * (1 - k);
  }
  return ema;
}

/**
 * Calculates Relative Strength Index (RSI).
 */
function calculateRSI(prices, period = 14) {
  if (prices.length <= period) return null;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = prices[i] - prices[i - 1];
    if (diff > 0) gains += diff;
    else losses -= diff;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  for (let i = period + 1; i < prices.length; i++) {
    const diff = prices[i] - prices[i - 1];
    if (diff > 0) {
      avgGain = (avgGain * (period - 1) + diff) / period;
      avgLoss = (avgLoss * (period - 1)) / period;
    } else {
      avgGain = (avgGain * (period - 1)) / period;
      avgLoss = (avgLoss * (period - 1) - diff) / period;
    }
  }
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - (100 / (1 + rs));
}

/**
 * Identifies support/resistance zones based on recent price extrema.
 */
function calculateSupportResistance(candles) {
  if (!candles || candles.length === 0) return [];
  const highs = candles.map(c => c.high);
  const lows = candles.map(c => c.low);
  const maxHigh = Math.max(...highs);
  const minLow = Math.min(...lows);
  const mid = (maxHigh + minLow) / 2;
  return [
    minLow.toFixed(2),
    mid.toFixed(2),
    maxHigh.toFixed(2)
  ];
}

/**
 * Analyzes a stock market asset.
 * 
 * @param {string} symbol - The stock symbol (e.g. AAPL, PETR4).
 * @param {Object} options - Analysis options.
 * @returns {Object} Standardized analysis data.
 */
export async function analyzeStock(symbol, options = {}) {
  const activeExchange = options.exchangeService || exchange;
  const timeframe = options.timeframe || '1d';

  let tickerData = null;
  let candlesData = null;

  try {
    const normalizedSymbol = activeExchange.normalizeSymbol(symbol, 'stock');
    const fetchPromises = [];

    // Fetch live quote/ticker
    const tickerPromise = activeExchange.fetchTicker(normalizedSymbol, 'yahoo', 'stock')
      .then(t => { tickerData = t; })
      .catch(err => logger.warn(`[Stock Intelligence] Erro fetchTicker para ${symbol}: ${err.message}`));
    fetchPromises.push(tickerPromise);

    // Fetch candles (100 limit for calculations)
    const candlesPromise = activeExchange.fetchOHLCV(normalizedSymbol, timeframe, 100, 'yahoo', 'stock')
      .then(c => { candlesData = c; })
      .catch(err => logger.warn(`[Stock Intelligence] Erro fetchOHLCV para ${symbol}: ${err.message}`));
    fetchPromises.push(candlesPromise);

    await Promise.all(fetchPromises);
  } catch (err) {
    logger.error(`[Stock Intelligence] Erro inesperado ao consultar dados reais para ${symbol}: ${err.message}`);
  }

  const mockFallback = getMockFallback(symbol);
  const technicalData = prepareTraditionalTechnicalData(candlesData || [], timeframe, options.asOfTime ?? Date.now());
  if (candlesData?.length && !technicalData.readiness.ready && !tickerData) return {
    ...buildUnavailableMarketAnalysis({ symbol, marketType: 'stock', reason: 'Historico fechado insuficiente ou invalido.' }), technicalReadiness: technicalData.readiness
  };
  candlesData = technicalData.candles;

  const hasRealTicker = !!tickerData;
  const hasRealCandles = candlesData && candlesData.length > 0;

  // Fallback complete if no real data retrieved
  if (!hasRealTicker && !hasRealCandles) {
    if (!canUseDevelopmentMock(options)) {
      return buildUnavailableMarketAnalysis({
        symbol,
        marketType: 'stock',
        reason: 'Não foi possível obter cotação nem candles reais do Yahoo Finance.',
        missingSources: ['Yahoo Finance ticker', 'Yahoo Finance OHLCV']
      });
    }

    return {
      ...mockFallback,
      isMock: true,
      source: 'mock_desenvolvimento'
    };
  }

  const warnings = [];
  if (!hasRealTicker || !hasRealCandles) {
    warnings.push('Dados de ações limitados: Não foi possível obter cotações completas do Yahoo Finance.');
  }

  const info = tickerData?.info || {};

  // 1. Technical Analysis Block
  let technicalAnalysis = 'dados indisponíveis';
  let finalBias = 'neutral';
  let trend = 'neutral';

  if (hasRealCandles) {
    let score = 50;
    let rsi = 50;
    let ema9Value = null;
    let ema21Value = null;
    let supRes = [];
    let summaryParts = [];

    if (hasRealCandles) {
      const closePrices = candlesData.map(c => c.close);
      const currentPrice = closePrices[closePrices.length - 1];

      rsi = calculateRSI(closePrices, 14);
      ema9Value = calculateEMA(closePrices, 9);
      ema21Value = calculateEMA(closePrices, 21);
      supRes = calculateSupportResistance(candlesData);

      const isAboveEma9 = Number.isFinite(ema9Value) && currentPrice > ema9Value;
      const isAboveEma21 = Number.isFinite(ema21Value) && currentPrice > ema21Value;

      if (isAboveEma9 && isAboveEma21) {
        trend = rsi > 70 ? 'bullish' : 'bullish_weak';
        score = rsi > 70 ? 85 : 70;
        summaryParts.push(`Ativo opera acima das médias móveis rápidas (EMA 9 e 21), indicando força compradora no curto prazo.`);
      } else if (!isAboveEma9 && !isAboveEma21) {
        trend = rsi < 30 ? 'bearish' : 'bearish_weak';
        score = rsi < 30 ? 20 : 35;
        summaryParts.push(`Ativo opera abaixo das médias móveis rápidas (EMA 9 e 21), sinalizando pressão vendedora no curto prazo.`);
      } else {
        trend = 'neutral';
        score = 50;
        summaryParts.push(`Preço oscila em torno das médias rápidas, indicando indefinição de tendência local.`);
      }

      summaryParts.push(`O RSI de 14 períodos está em ${Math.round(rsi)}, caracterizando um estado de ${rsi > 70 ? 'sobrecompra' : rsi < 30 ? 'sobrevenda' : 'equilíbrio de força'}.`);
    } else if (hasRealTicker) {
      const pct = tickerData.percentage || 0;
      if (pct > 2) {
        trend = 'bullish_weak';
        score = 65;
        summaryParts.push(`Ativo apresenta alta diária de ${pct.toFixed(2)}%, sugerindo aceleração de alta local.`);
      } else if (pct < -2) {
        trend = 'bearish_weak';
        score = 35;
        summaryParts.push(`Ativo apresenta queda diária de ${pct.toFixed(2)}%, sugerindo aceleração de baixa local.`);
      } else {
        trend = 'neutral';
        score = 50;
        summaryParts.push(`Ativo opera com estabilidade de preços, variação diária de ${pct.toFixed(2)}%.`);
      }
    }

    if (trend.startsWith('bullish')) finalBias = 'bullish';
    else if (trend.startsWith('bearish')) finalBias = 'bearish';

    technicalAnalysis = {
      score,
      summary: summaryParts.join(' '),
      trend,
      indicators: {
        rsi: Math.round(rsi),
        price: hasRealCandles ? candlesData[candlesData.length - 1].close : null,
        change24h: tickerData?.percentage ?? null,
        ...(ema9Value && { ema9: Number(ema9Value.toFixed(2)) }),
        ...(ema21Value && { ema21: Number(ema21Value.toFixed(2)) })
      },
      supportResistance: supRes.length > 0 ? supRes : (mockFallback.technicalAnalysis?.supportResistance || [])
    };
  }

  // 2. Fundamental Analysis Block
  let fundamentalAnalysis = 'dados indisponíveis';
  if (hasRealTicker) {
    const lpa = Number(info.epsTrailingTwelveMonths ?? info.epsForward ?? 0);
    const vpa = Number(info.bookValue ?? 0);
    const shares = Number(info.sharesOutstanding ?? 0);
    const mcap = Number(info.marketCap ?? 0);

    const metrics = {};
    if (lpa !== 0) metrics.lpa = lpa.toFixed(2);
    if (vpa !== 0) metrics.vpa = vpa.toFixed(2);
    if (shares > 0) metrics.sharesOutstanding = shares.toLocaleString();
    if (mcap > 0) metrics.marketCap = `$${mcap.toLocaleString()}`;

    let score = 50;
    if (lpa > 0) score += 15;
    if (vpa > 0) score += 10;
    if (info.revenueGrowth > 0) score += 10;

    const companyName = info.longName || info.shortName || symbol.toUpperCase();

    fundamentalAnalysis = {
      score,
      summary: `Perfil fundamental de ${companyName}. Análise com base nas demonstrações financeiras publicadas, receitas operacionais e dados de lucro líquido retrospectivos.`,
      metrics: Object.keys(metrics).length > 0 ? metrics : 'dados indisponíveis'
    };
  }

  // 3. Dividend Analysis Block
  let dividendAnalysis = 'dados indisponíveis';
  if (hasRealTicker) {
    const divYieldVal = info.trailingAnnualDividendYield || info.dividendYield || 0;
    const divRateVal = info.trailingAnnualDividendRate || 0;
    const payoutRatioVal = info.payoutRatio || 0;

    // Dividendos só existem se o Yield for maior que 0
    if (divYieldVal > 0 || divRateVal > 0) {
      const yieldPct = (divYieldVal * 100).toFixed(2) + '%';
      const rateStr = divRateVal > 0 ? `$${divRateVal.toFixed(2)}` : 'dados indisponíveis';
      const payoutStr = payoutRatioVal > 0 ? (payoutRatioVal * 100).toFixed(1) + '%' : 'dados indisponíveis';

      dividendAnalysis = {
        summary: `Distribuição regular de proventos aos acionistas com base nos lucros acumulados da companhia.`,
        dividendYield: yieldPct,
        payoutRatio: payoutStr,
        metrics: {
          dividendRate: rateStr
        }
      };
    }
  }

  // 4. Valuation Analysis Block
  let valuationAnalysis = 'dados indisponíveis';
  if (hasRealTicker) {
    const pe = Number(info.trailingPE ?? info.forwardPE ?? 0);
    const pb = Number(info.priceToBook ?? 0);
    const evEbitda = Number(info.enterpriseToEbitda ?? 0);

    // Valuation existe se P/L ou P/VPA forem maiores que 0
    if (pe > 0 || pb > 0) {
      let score = 50;
      let valSummary = `Múltiplos de mercado indicam precificação atual equilibrada.`;

      if (pe > 0 && pe < 15) {
        score = 80;
        valSummary = `Preço descontado em relação ao lucro (P/L de ${pe.toFixed(1)}), indicando margem de segurança favorável.`;
      } else if (pe > 30) {
        score = 40;
        valSummary = `Múltiplo de lucro elevado (P/L de ${pe.toFixed(1)}), sugerindo prêmio de preço expressivo ou forte expectativa de crescimento.`;
      }

      valuationAnalysis = {
        score,
        summary: valSummary,
        peRatio: pe > 0 ? Number(pe.toFixed(1)) : 'dados indisponíveis',
        pbRatio: pb > 0 ? Number(pb.toFixed(1)) : 'dados indisponíveis',
        evToEbitda: evEbitda > 0 ? Number(evEbitda.toFixed(1)) : 'dados indisponíveis'
      };
    }
  }

  // 5. Macro Sector Analysis Block
  let macroSectorAnalysis = 'dados indisponíveis';
  if (hasRealTicker) {
    const companySector = info.sector || 'Ações Globais';
    const companyIndustry = info.industry || 'Indústrias Gerais';

    macroSectorAnalysis = {
      score: technicalAnalysis?.score || 60,
      summary: `Dinâmica setorial para ${info.longName || symbol.toUpperCase()} dentro de ${companySector} (${companyIndustry}). Setor impactado por custo de capital, taxas de juros (Fed/B3) e ciclos de consumo global.`,
      sector: companySector,
      macroImpact: finalBias === 'bullish' ? 'positivo' : finalBias === 'bearish' ? 'negativo' : 'neutro'
    };
  }

  // 6. Flow Analysis Block
  let flowAnalysis = 'dados indisponíveis';
  if (hasRealTicker) {
    const baseVol = info.regularMarketVolume || 0;
    const price = tickerData?.last || 0;
    const finVol = baseVol * price;

    flowAnalysis = {
      score: finalBias === 'bullish' ? 70 : finalBias === 'bearish' ? 40 : 50,
      summary: finVol > 0
        ? `Volume financeiro estimado: $${finVol.toLocaleString()}. Nao identifica participantes ou agressores.`
        : 'Volume indisponivel; nao ha evidencia para afirmar ausencia de anomalias.',
      orderFlow: finalBias === 'bullish' ? 'bullish' : finalBias === 'bearish' ? 'bearish' : 'equilibrado',
      institutionalParticipation: 'indisponivel',
      evidenceType: 'OHLCV_PRICE_PROXY',
      volumeProfile: 'Perfil volume-at-price nao medido'
    };
  }

  // 7. Catalyst Analysis Block
  let catalystAnalysis = 'dados indisponíveis';
  if (hasRealTicker) {
    const upcomingEvents = [];
    if (info.earningsTimestamp || info.earningsTimestampStart) {
      const stamp = info.earningsTimestamp || info.earningsTimestampStart;
      upcomingEvents.push(`Divulgação de balanço corporativo em ${new Date(stamp * 1000).toLocaleDateString()}`);
    } else {
      upcomingEvents.push('Reuniões trimestrais de conselho de administração');
    }

    catalystAnalysis = {
      score: finalBias === 'bullish' ? 65 : finalBias === 'bearish' ? 35 : 50,
      summary: `Acompanhamento de calendário corporativo de divulgação de balanços e decisões de juros.`,
      upcomingEvents,
      newsSentiment: finalBias === 'bullish' ? 'positivo' : finalBias === 'bearish' ? 'negativo' : 'neutro'
    };
  }

  // 8. Risk Analysis Block
  let riskAnalysis = {
    summary: `Perfil de risco atrelado a volatilidade operacional, oscilações regulatórias do setor e riscos de mercado global.`,
    volatilityRisk: tickerData?.percentage && Math.abs(tickerData.percentage) > 2.0 ? 'alta' : 'moderada',
    liquidityRisk: 'baixa',
    regulatoryRisk: 'moderada'
  };

  let confidenceLevel = 'high';
  if (!hasRealTicker || !hasRealCandles) {
    confidenceLevel = 'medium';
  }

  return {
    symbol: symbol.toUpperCase(),
    marketType: 'stock',
    finalBias,
    confidenceLevel,
    isMock: false,
    source: 'dados_tempo_real',
    technicalAnalysis,
    technicalReadiness: technicalData.readiness,
    intrabarObservation: technicalData.observation,
    fundamentalAnalysis,
    dividendAnalysis,
    macroSectorAnalysis,
    flowAnalysis,
    catalystAnalysis,
    valuationAnalysis,
    riskAnalysis,
    warnings: [...warnings]
  };
}

/**
 * Returns static mock fallback data.
 */
function getMockFallback(symbol) {
  const isApple = symbol.toUpperCase().includes('AAPL');
  const isPetrobras = symbol.toUpperCase().includes('PETR');

  const warnings = [
    'DADOS SIMULADOS: As análises e notas exibidas neste bloco de ações são mockadas para fins de homologação.'
  ];

  if (isApple) {
    return {
      symbol: 'AAPL',
      marketType: 'stock',
      finalBias: 'bullish',
      confidenceLevel: 'high',
      isMock: true,
      source: 'mock_desenvolvimento',
      technicalAnalysis: {
        score: 85,
        summary: '[MOCK] Apple mantém forte tendência de alta acima de suas médias móveis de 20 e 50 períodos.',
        trend: 'bullish',
        indicators: { rsi: 65, macd: 'bullish crossover' },
        supportResistance: ['178.00', '180.00', '185.00']
      },
      fundamentalAnalysis: {
        score: 90,
        summary: '[MOCK] Resultados sólidos com crescimento consistente em serviços e ecossistema de dispositivos.',
        metrics: { revenueGrowth: '8.5%', profitMargin: '26.3%', debtToEquity: '1.2' }
      },
      dividendAnalysis: {
        summary: '[MOCK] Distribuição constante com payout ratio controlado.',
        dividendYield: '0.52%',
        payoutRatio: '15.4%'
      },
      macroSectorAnalysis: {
        score: 75,
        summary: '[MOCK] Setor de tecnologia forte beneficiado por investimentos em processamento local e IA generativa.',
        sector: 'Tecnologia',
        macroImpact: 'positivo'
      },
      flowAnalysis: {
        score: 70,
        summary: '[MOCK] Acúmulo de posições de fundos de longo prazo nas últimas semanas.',
        orderFlow: 'bullish',
        volumeProfile: 'Forte suporte em 181.20',
        institutionalParticipation: 'alta'
      },
      catalystAnalysis: {
        score: 80,
        summary: '[MOCK] Expectativas positivas antes do anúncio anual de inovações de hardware.',
        upcomingEvents: ['Divulgação de Resultados Trimestrais'],
        newsSentiment: 'positivo'
      },
      valuationAnalysis: {
        score: 72,
        summary: '[MOCK] Múltiplos históricos elevados que são justificados por alta rentabilidade e ROE.',
        peRatio: 28.5,
        pbRatio: 35.2,
        evToEbitda: 21.3
      },
      riskAnalysis: {
        summary: '[MOCK] Risco moderado, atrelado a gargalos regulatórios globais.',
        volatilityRisk: 'baixa',
        liquidityRisk: 'baixa',
        regulatoryRisk: 'moderada'
      },
      aiSummary: '[MOCK] Análise de desenvolvimento indica Apple com fortes fundamentos e momentum técnico favorável.',
      warnings
    };
  }

  if (isPetrobras) {
    return {
      symbol: symbol.toUpperCase(),
      marketType: 'stock',
      finalBias: 'neutral',
      confidenceLevel: 'medium',
      isMock: true,
      source: 'mock_desenvolvimento',
      technicalAnalysis: {
        score: 70,
        summary: `[MOCK] ${symbol.toUpperCase()} está em consolidação lateral testando a EMA 50.`,
        trend: 'neutral',
        indicators: { rsi: 52, macd: 'neutro' },
        supportResistance: ['32.50', '34.00', '36.20']
      },
      fundamentalAnalysis: {
        score: 80,
        summary: '[MOCK] Geração de caixa robusta, altamente influenciada por cotações internacionais de petróleo.',
        metrics: { revenueGrowth: '2.1%', profitMargin: '18.4%', debtToEquity: '0.8' }
      },
      dividendAnalysis: {
        summary: '[MOCK] Pagamentos elevados de dividendos extraordinários recentes.',
        dividendYield: '14.2%',
        payoutRatio: '65%'
      },
      macroSectorAnalysis: {
        score: 65,
        summary: '[MOCK] Setor de energia tradicional com foco em transição de matriz energética e produção de combustíveis.',
        sector: 'Energia / Petróleo e Gás',
        macroImpact: 'neutro'
      },
      flowAnalysis: {
        score: 60,
        summary: '[MOCK] Saída moderada de capital estrangeiro compensada por investidores locais.',
        orderFlow: 'lateral',
        volumeProfile: 'Alta liquidez na faixa de 34.00',
        institutionalParticipation: 'alta'
      },
      catalystAnalysis: {
        score: 55,
        summary: '[MOCK] Oscilações na política de preços de combustíveis e alterações gerenciais na empresa.',
        upcomingEvents: ['Assembleia de Acionistas', 'Leilão de novas áreas de exploração'],
        newsSentiment: 'misto'
      },
      valuationAnalysis: {
        score: 85,
        summary: '[MOCK] Ação descontada em termos de P/E e EV/EBITDA em relação a pares internacionais.',
        peRatio: 4.2,
        pbRatio: 1.1,
        evToEbitda: 3.1
      },
      riskAnalysis: {
        summary: '[MOCK] Risco elevado associado a políticas governamentais e interferência estatal.',
        volatilityRisk: 'alta',
        liquidityRisk: 'baixa',
        regulatoryRisk: 'alta'
      },
      aiSummary: `[MOCK] Petrobras apresenta desconto atrativo e dividendos sólidos, mas com risco regulatório relevante.`,
      warnings
    };
  }

  // Generic Mock Stock Response
  return {
    symbol: symbol.toUpperCase(),
    marketType: 'stock',
    finalBias: 'neutral',
    confidenceLevel: 'medium',
    isMock: true,
    source: 'mock_desenvolvimento',
    technicalAnalysis: {
      score: 60,
      summary: `[MOCK] ${symbol.toUpperCase()} oscila próximo da média móvel simples de 50 dias.`,
      trend: 'neutral',
      indicators: { rsi: 50 },
      supportResistance: ['90.00', '100.00', '110.00']
    },
    fundamentalAnalysis: {
      score: 70,
      summary: '[MOCK] Dados fundamentalistas genéricos indicam crescimento estável.',
      metrics: { revenueGrowth: '5.0%', profitMargin: '12.0%', debtToEquity: '1.0' }
    },
    dividendAnalysis: {
      summary: '[MOCK] Dividendos regulares distribuídos trimestralmente.',
      dividendYield: '2.5%',
      payoutRatio: '40%'
    },
    macroSectorAnalysis: {
      score: 60,
      summary: '[MOCK] Dinâmica macroeconômica neutra afetando o setor de consumo/indústria.',
      sector: 'Indústria / Varejo',
      macroImpact: 'neutro'
    },
    flowAnalysis: {
      score: 50,
      summary: '[MOCK] Sem grandes desvios de fluxo de ordens ou blocos de negociação institucional.',
      orderFlow: 'equilibrado',
      volumeProfile: 'POC centralizada no preço atual',
      institutionalParticipation: 'moderada'
    },
    catalystAnalysis: {
      score: 50,
      summary: '[MOCK] Sem eventos corporativos de grande impacto agendados no curto prazo.',
      upcomingEvents: ['Divulgação de balanço daqui a 45 dias'],
      newsSentiment: 'neutro'
    },
    valuationAnalysis: {
      score: 60,
      summary: '[MOCK] Múltiplos em linha com a média do setor.',
      peRatio: 15.0,
      pbRatio: 2.0,
      evToEbitda: 8.0
    },
    riskAnalysis: {
      summary: '[MOCK] Risco de mercado moderado de acordo com o beta do ativo.',
      volatilityRisk: 'moderada',
      liquidityRisk: 'baixa',
      regulatoryRisk: 'baixa'
    },
    aiSummary: `[MOCK] Ativo ${symbol.toUpperCase()} apresenta comportamento neutro com múltiplos e tendências em linha com a média histórica.`,
    warnings
  };
}
