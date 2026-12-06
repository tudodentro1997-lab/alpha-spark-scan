/**
 * Commodity Intelligence Service
 * Integrates real-time commodity market data from Yahoo Finance via Exchange facade.
 * Computes technical indicators, macro correlations (Dollar/Fed), supply/demand dynamics,
 * COT/EIA reports and fallbacks.
 */

import { exchange } from '../exchange.js';
import logger from '../../utils/logger.js';
import { prepareTraditionalTechnicalData } from './traditionalTechnicalData.js';
import { buildUnavailableMarketAnalysis, canUseDevelopmentMock } from './marketDataFallback.js';

/**
 * Categorizes and normalizes commodity symbols.
 * 
 * @param {string} symbol - Commodity symbol
 * @returns {Object} Normalized commodity details
 */
export function getCommodityDetails(symbol) {
  if (!symbol) return { name: 'GENERIC', sector: 'Mercadorias / Commodities Globais', type: 'generic', id: 'GENERIC' };
  const clean = symbol.toUpperCase().trim();
  
  if (clean.includes('GOLD') || clean.includes('GC') || clean.includes('XAU')) {
    return {
      name: 'Ouro Futuros',
      sector: 'Metais Preciosos / Refúgio Financeiro',
      type: 'metal',
      id: 'GC=F'
    };
  }
  if (clean.includes('SILVER') || clean.includes('SI') || clean.includes('XAG')) {
    return {
      name: 'Prata Futuros',
      sector: 'Metais Preciosos / Aplicação Industrial',
      type: 'metal',
      id: 'SI=F'
    };
  }
  if (clean.includes('OIL') || clean.includes('CL')) {
    return {
      name: 'Petróleo Bruto WTI Futuros',
      sector: 'Mercadorias / Energia & Petróleo',
      type: 'energy',
      id: 'CL=F'
    };
  }
  if (clean.includes('BRENT') || clean.includes('BZ')) {
    return {
      name: 'Petróleo Brent Futuros',
      sector: 'Mercadorias / Energia & Petróleo',
      type: 'energy',
      id: 'BZ=F'
    };
  }
  if (clean.includes('NATURAL_GAS') || clean.includes('NG')) {
    return {
      name: 'Gás Natural Futuros',
      sector: 'Mercadorias / Energia & Utilidades',
      type: 'energy',
      id: 'NG=F'
    };
  }
  
  return {
    name: clean,
    sector: 'Mercadorias / Commodities Globais',
    type: 'generic',
    id: clean
  };
}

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
 * Analyzes a commodity market asset.
 * 
 * @param {string} symbol - The commodity symbol (e.g. GOLD, BRENT).
 * @param {Object} options - Analysis options.
 * @returns {Object} Standardized analysis data.
 */
export async function analyzeCommodity(symbol, options = {}) {
  const activeExchange = options.exchangeService || exchange;
  const timeframe = options.timeframe || '1d';

  const { name, sector, type } = getCommodityDetails(symbol);

  let tickerData = null;
  let candlesData = null;

  try {
    const normalizedSymbol = activeExchange.normalizeSymbol(symbol, 'commodity');
    const fetchPromises = [];

    // Fetch live quote/ticker
    const tickerPromise = activeExchange.fetchTicker(normalizedSymbol, 'yahoo', 'commodity')
      .then(t => { tickerData = t; })
      .catch(err => logger.warn(`[Commodity Intelligence] Erro fetchTicker para ${symbol}: ${err.message}`));
    fetchPromises.push(tickerPromise);

    // Fetch candles (100 limit for calculations)
    const candlesPromise = activeExchange.fetchOHLCV(normalizedSymbol, timeframe, 100, 'yahoo', 'commodity')
      .then(c => { candlesData = c; })
      .catch(err => logger.warn(`[Commodity Intelligence] Erro fetchOHLCV para ${symbol}: ${err.message}`));
    fetchPromises.push(candlesPromise);

    await Promise.all(fetchPromises);
  } catch (err) {
    logger.error(`[Commodity Intelligence] Erro inesperado ao consultar dados reais para ${symbol}: ${err.message}`);
  }

  const mockFallback = getMockFallback(symbol);
  const technicalData = prepareTraditionalTechnicalData(candlesData || [], timeframe, options.asOfTime ?? Date.now());
  if (candlesData?.length && !technicalData.readiness.ready && !tickerData) return {
    ...buildUnavailableMarketAnalysis({ symbol, marketType: 'commodity', reason: 'Historico fechado insuficiente ou invalido.' }), technicalReadiness: technicalData.readiness
  };
  candlesData = technicalData.candles;

  const hasRealTicker = !!tickerData;
  const hasRealCandles = candlesData && candlesData.length > 0;

  // Fallback complete if no real data retrieved
  if (!hasRealTicker && !hasRealCandles) {
    if (!canUseDevelopmentMock(options)) {
      return buildUnavailableMarketAnalysis({
        symbol,
        marketType: 'commodity',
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
    warnings.push('Dados de commodities limitados: Não foi possível obter cotações completas do Yahoo Finance.');
  }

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
      if (pct > 1) {
        trend = 'bullish_weak';
        score = 65;
        summaryParts.push(`Ativo apresenta alta diária de ${pct.toFixed(2)}%, sugerindo aceleração de alta local.`);
      } else if (pct < -1) {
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

  // 2. Macro Sector Analysis Block
  let macroSectorAnalysis = 'dados indisponíveis';
  let macroScore = 50;
  if (finalBias === 'bullish') macroScore = 70;
  else if (finalBias === 'bearish') macroScore = 30;

  let correlationSummary = `Por ser precificado em dólares, possui correlação inversa clássica com a variação do índice do dólar (DXY) e com o rendimento dos títulos de tesouro americanos (Treasuries/Fed).`;
  let supplyDemandSummary = '';

  if (type === 'metal') {
    supplyDemandSummary = `Metais preciosos sob impacto de tensões geopolíticas, demanda de joalheria física na Ásia e acúmulo contínuo de reservas por bancos centrais globais como refúgio inflacionário.`;
  } else if (type === 'energy') {
    supplyDemandSummary = `Dinâmica de energia fortemente atrelada aos cortes de oferta voluntários da OPEP+, nível de atividade fabril das grandes economias (EUA/China) e tensões de transporte marítimo no Oriente Médio.`;
  } else {
    supplyDemandSummary = `Ativo influenciado por ciclos de crescimento econômico global, custos logísticos de frete marítimo e gargalos na cadeia de suprimentos global.`;
  }

  macroSectorAnalysis = {
    score: macroScore,
    summary: `${correlationSummary} ${supplyDemandSummary}`,
    sector,
    macroImpact: finalBias === 'bullish' ? 'positivo' : finalBias === 'bearish' ? 'negativo' : 'neutro'
  };

  // 3. Flow Analysis Block
  let flowAnalysis = 'dados indisponíveis';
  const rawVol = tickerData?.volume || 0;
  let flowSummary = `Fluxo comercial de contratos futuros em bolsas de derivativos reguladas (COMEX/NYMEX/ICE).`;

  if (rawVol > 0) {
    flowSummary += ` Volume informado: ${rawVol.toLocaleString()}; nao e open interest nem identifica fundos ou investidores.`;
  } else {
    flowSummary += ' Volume indisponivel; COT e identidade de participantes nao foram consultados.';
  }

  flowAnalysis = {
    score: 50,
    summary: flowSummary,
    orderFlow: finalBias === 'bullish' ? 'bullish' : finalBias === 'bearish' ? 'bearish' : 'equilibrado',
    volumeProfile: 'Perfil volume-at-price nao medido',
    institutionalParticipation: 'indisponivel', evidenceType: 'OHLCV_PRICE_PROXY'
  };

  // 4. Catalyst Analysis Block
  let catalystAnalysis = 'dados indisponíveis';
  const upcomingEvents = [
    'Decisão de taxa de juros do Fed / Ata do FOMC',
    'Indicadores macro de inflação (CPI) e emprego (NFP) dos EUA'
  ];

  if (type === 'metal') {
    upcomingEvents.push('Relatório de posicionamento de traders CFTC (COT) na sexta-feira');
    upcomingEvents.push('Dados de demanda de varejo físico da China/Índia');
  } else if (type === 'energy') {
    upcomingEvents.push('Relatório semanal de estoques de petróleo da EIA na quarta-feira');
    upcomingEvents.push('Anúncios e comunicados da OPEP+ sobre quotas de produção');
  } else {
    upcomingEvents.push('Atualizações sazonais sobre estoques comerciais globais');
  }

  let newsSentiment = 'neutro';
  if (tickerData?.percentage && Math.abs(tickerData.percentage) > 0.8) {
    newsSentiment = tickerData.percentage > 0 ? 'positivo' : 'negativo';
  }

  catalystAnalysis = {
    score: finalBias === 'bullish' ? 65 : finalBias === 'bearish' ? 35 : 50,
    summary: `Principais gatilhos de volatilidade que afetam a precificação do ativo no curto prazo.`,
    upcomingEvents,
    newsSentiment
  };

  // 5. Risk Analysis Block
  let riskAnalysis = {
    summary: `Riscos de volatilidade física e especulativa. Sensibilidade a dados econômicos americanos inesperados e variações repentinas no câmbio global.`,
    volatilityRisk: tickerData?.percentage && Math.abs(tickerData.percentage) > 1.2 ? 'alta' : 'moderada',
    liquidityRisk: 'baixa',
    regulatoryRisk: 'baixa'
  };

  let confidenceLevel = 'high';
  if (!hasRealTicker || !hasRealCandles) {
    confidenceLevel = 'medium';
  }

  return {
    symbol: symbol.toUpperCase(),
    marketType: 'commodity',
    finalBias,
    confidenceLevel,
    isMock: false,
    source: 'dados_tempo_real',
    technicalAnalysis,
    technicalReadiness: technicalData.readiness,
    intrabarObservation: technicalData.observation,
    macroSectorAnalysis,
    flowAnalysis,
    catalystAnalysis,
    riskAnalysis,
    warnings: [...warnings]
  };
}

/**
 * Returns static mock fallback data.
 */
function getMockFallback(symbol) {
  const normalizedSymbol = symbol.toUpperCase();
  const isGold = normalizedSymbol.includes('GOLD') || normalizedSymbol.includes('GC') || normalizedSymbol.includes('XAU');

  const warnings = [
    'DADOS SIMULADOS: As análises e notas exibidas neste bloco de Commodities são mockadas para fins de homologação.'
  ];

  if (isGold) {
    return {
      symbol: 'GOLD',
      marketType: 'commodity',
      finalBias: 'bullish',
      confidenceLevel: 'medium',
      isMock: true,
      source: 'mock_desenvolvimento',
      technicalAnalysis: {
        score: 80,
        summary: '[MOCK] Ouro em forte rompimento de consolidação de gráfico diário, buscando novas máximas históricas.',
        trend: 'bullish',
        indicators: { rsi: 58, macd: 'impulso ativo' },
        supportResistance: ['2280.00', '2300.00', '2350.00']
      },
      macroSectorAnalysis: {
        score: 75,
        summary: '[MOCK] Tensões geopolíticas e desvalorização cambial global impulsionam demanda física por metais preciosos.',
        sector: 'Metais Preciosos / Refúgio Financeiro',
        macroImpact: 'altamente positivo'
      },
      flowAnalysis: {
        score: 70,
        summary: '[MOCK] Compras contínuas e acumulação de reservas por bancos centrais internacionais.',
        orderFlow: 'bullish',
        volumeProfile: 'Forte densidade de ordens na região de 2300',
        institutionalParticipation: 'alta'
      },
      catalystAnalysis: {
        score: 65,
        summary: '[MOCK] Expectativas sobre ajustes das taxas de juros americanas pelo Fed.',
        upcomingEvents: ['Leilão de títulos públicos', 'CPI americano'],
        newsSentiment: 'positivo'
      },
      riskAnalysis: {
        summary: '[MOCK] Risco moderado ligado ao fortalecimento repentino do dólar.',
        volatilityRisk: 'moderada',
        liquidityRisk: 'baixa',
        regulatoryRisk: 'baixa'
      },
      aiSummary: '[MOCK] Ouro segue como excelente tese de refúgio por confluência macro geopolítica e força técnica.',
      warnings
    };
  }

  // Generic Mock Commodity Response
  return {
    symbol: symbol.toUpperCase(),
    marketType: 'commodity',
    finalBias: 'neutral',
    confidenceLevel: 'medium',
    isMock: true,
    source: 'mock_desenvolvimento',
    technicalAnalysis: {
      score: 55,
      summary: `[MOCK] O ativo ${symbol.toUpperCase()} segue em padrão de consolidação técnica.`,
      trend: 'neutral',
      indicators: { rsi: 49 },
      supportResistance: ['70.00', '75.00', '80.00']
    },
    macroSectorAnalysis: {
      score: 60,
      summary: '[MOCK] Dinâmica de oferta e demanda global (CME/ICE) influencia as oscilações do preço.',
      sector: 'Mercadorias / Energia',
      macroImpact: 'neutro'
    },
    flowAnalysis: {
      score: 50,
      summary: '[MOCK] Fluxo comercial de contratos futuros equilibrado nos níveis atuais.',
      orderFlow: 'equilibrado',
      volumeProfile: 'dados indisponíveis',
      institutionalParticipation: 'moderada'
    },
    catalystAnalysis: {
      score: 50,
      summary: '[MOCK] Sem novas mudanças de cotas de produção ou embargos de impacto iminente.',
      upcomingEvents: ['Divulgação semanal de estoques de reservas'],
      newsSentiment: 'neutro'
    },
    riskAnalysis: {
      summary: '[MOCK] Riscos atrelados a quebras de cadeias de suprimento e políticas cambiais.',
      volatilityRisk: 'moderada',
      liquidityRisk: 'baixa',
      regulatoryRisk: 'baixa'
    },
    aiSummary: `[MOCK] Análise de ${symbol.toUpperCase()} indica estabilidade na faixa técnica atual por equilíbrio de oferta/demanda.`,
    warnings
  };
}
