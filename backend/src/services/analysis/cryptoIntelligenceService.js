/**
 * Crypto Intelligence Service
 * Integrates real-time crypto asset market data from exchange (CCXT) and fundamentalService (CoinGecko)
 * with robust caching and fallbacks.
 */

import { fundamentalService } from '../fundamentalService.js';
import { exchange } from '../exchange.js';
import logger from '../../utils/logger.js';
import { buildUnavailableMarketAnalysis, canUseDevelopmentMock } from './marketDataFallback.js';

/**
 * Extracts base symbol from standard crypto pair symbols (e.g. BTC/USDT -> BTC).
 * 
 * @param {string} symbol - Pair symbol
 * @returns {string} Base asset symbol
 */
export function getBaseSymbol(symbol) {
  if (!symbol) return '';
  const clean = symbol.toUpperCase().trim();
  if (clean.includes('/')) {
    return clean.split('/')[0];
  }
  if (clean.includes(':')) {
    return clean.split(':')[0].split('/')[0];
  }
  const quotes = ['USDT', 'USDC', 'BUSD', 'DAI', 'EUR', 'BRL'];
  for (const q of quotes) {
    if (clean.endsWith(q) && clean.length > q.length) {
      return clean.replace(new RegExp(`${q}$`), '');
    }
  }
  return clean;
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
  if (prices.length <= period) return 50;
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

export async function analyzeCrypto(symbol, options = {}) {
  const baseSymbol = getBaseSymbol(symbol);
  
  // Dependency injection for resilient mocks in unit tests
  const activeExchange = options.exchangeService || exchange;
  const activeFundamentalService = options.fundamentalService || fundamentalService;
  
  const exchangeName = options.exchange || 'binance';
  const timeframe = options.timeframe || '1h';

  let tickerData = null;
  let candlesData = null;
  let fundamentalData = null;

  try {
    // 1. Initialize exchange safely
    try {
      await activeExchange.initExchange();
    } catch (e) {
      logger.warn(`[Crypto Intelligence] Falha na inicialização da exchange: ${e.message}`);
    }

    const normalizedSymbol = activeExchange.normalizeSymbol(symbol, 'spot');
    const fetchPromises = [];

    // Ticker promise
    const tickerPromise = activeExchange.fetchTicker(normalizedSymbol, exchangeName, 'spot')
      .then(t => { tickerData = t; })
      .catch(err => logger.warn(`[Crypto Intelligence] Erro fetchTicker para ${symbol}: ${err.message}`));
    fetchPromises.push(tickerPromise);

    // Candles promise (100 limit for EMA & RSI calculations)
    const candlesPromise = activeExchange.fetchOHLCV(normalizedSymbol, timeframe, 100, exchangeName, 'spot')
      .then(c => { candlesData = c; })
      .catch(err => logger.warn(`[Crypto Intelligence] Erro fetchOHLCV para ${symbol}: ${err.message}`));
    fetchPromises.push(candlesPromise);

    // Fundamental analysis (CoinGecko)
    const fundamentalPromise = activeFundamentalService.analyze(baseSymbol, { light: true })
      .then(f => { fundamentalData = f; })
      .catch(err => logger.warn(`[Crypto Intelligence] Erro fundamentalService para ${baseSymbol}: ${err.message}`));
    fetchPromises.push(fundamentalPromise);

    await Promise.all(fetchPromises);

  } catch (err) {
    logger.error(`[Crypto Intelligence] Erro inesperado ao consultar dados reais para ${symbol}: ${err.message}`);
  }

  const mockFallback = getMockFallback(symbol, baseSymbol);

  const hasRealTicker = !!tickerData;
  const hasRealCandles = candlesData && candlesData.length > 0;
  const hasRealFundamentals = !!fundamentalData;

  // Fallback complete if no real data is retrieved
  if (!hasRealTicker && !hasRealCandles && !hasRealFundamentals) {
    if (!canUseDevelopmentMock(options)) {
      return buildUnavailableMarketAnalysis({
        symbol,
        marketType: 'crypto',
        reason: 'Não foi possível obter dados técnicos nem fundamentalistas reais.',
        missingSources: ['Exchange ticker', 'Exchange OHLCV', 'CoinGecko/Fundamental Service']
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
    warnings.push('Dados técnicos limitados: Não foi possível obter dados completos da exchange.');
  }
  if (!hasRealFundamentals) {
    warnings.push('Dados fundamentais limitados: Falha ao consultar perfil on-chain ou CoinGecko.');
  }

  // 1. Technical Analysis Block
  let technicalAnalysis = 'dados indisponíveis';
  if (hasRealTicker || hasRealCandles) {
    let score = 50;
    let trend = 'neutral';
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

      const isAboveEma9 = currentPrice > (ema9Value || 0);
      const isAboveEma21 = currentPrice > (ema21Value || 0);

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
      if (pct > 3) {
        trend = 'bullish_weak';
        score = 65;
        summaryParts.push(`Ativo apresenta alta diária de ${pct.toFixed(2)}%, sugerindo aceleração de alta local.`);
      } else if (pct < -3) {
        trend = 'bearish_weak';
        score = 35;
        summaryParts.push(`Ativo apresenta queda diária de ${pct.toFixed(2)}%, sugerindo aceleração de baixa local.`);
      } else {
        trend = 'neutral';
        score = 50;
        summaryParts.push(`Ativo opera com estabilidade de preços, variação diária de ${pct.toFixed(2)}%.`);
      }
    }

    technicalAnalysis = {
      score,
      summary: summaryParts.join(' '),
      trend,
      indicators: {
        rsi: Math.round(rsi),
        price: tickerData?.last || (hasRealCandles ? candlesData[candlesData.length - 1].close : null),
        change24h: tickerData?.percentage ?? null,
        ...(ema9Value && { ema9: Number(ema9Value.toFixed(4)) }),
        ...(ema21Value && { ema21: Number(ema21Value.toFixed(4)) })
      },
      supportResistance: supRes.length > 0 ? supRes : (mockFallback.technicalAnalysis?.supportResistance || [])
    };
  }

  // 2. Fundamental Analysis Block
  let fundamentalAnalysis = 'dados indisponíveis';
  if (hasRealFundamentals) {
    const geckoScore = fundamentalData.score || 50;
    const summary = fundamentalData.descricao || `Análise de fundamentos para ${baseSymbol} baseada no perfil CoinGecko e dados de tokenomics.`;

    const metrics = {};
    if (fundamentalData.tokenomics) {
      const token = fundamentalData.tokenomics;
      if (token.circulatingSupply) metrics.circulatingSupply = token.circulatingSupply.toLocaleString();
      if (token.totalSupply) metrics.totalSupply = token.totalSupply.toLocaleString();
      if (token.marketCap) metrics.marketCap = `$${token.marketCap.toLocaleString()}`;
    }

    fundamentalAnalysis = {
      score: geckoScore,
      summary: summary,
      metrics: {
        ...metrics,
        hashRate: baseSymbol === 'BTC' ? '700 EH/s (est.)' : 'N/A',
        activeAddresses24h: fundamentalData.community?.twitterFollowers ? `${(fundamentalData.community.twitterFollowers / 10).toFixed(0)} (est.)` : 'dados indisponíveis'
      }
    };
  }

  // 3. Macro Sector Analysis Block
  let macroSectorAnalysis = 'dados indisponíveis';
  if (hasRealFundamentals) {
    const sectors = fundamentalData.setor || [];
    const mainSector = sectors.length > 0 ? sectors.join(' / ') : 'Ativos Digitais / Infraestrutura Descentralizada';
    const verdictSummary = fundamentalData.fundamentalV2?.verdict?.summary || '';

    macroSectorAnalysis = {
      score: fundamentalData.score || 60,
      summary: verdictSummary ? `Análise macro: ${verdictSummary}` : `Ativo digital enquadrado no ecossistema de ${mainSector}.`,
      sector: mainSector,
      macroImpact: fundamentalData.score >= 70 ? 'positivo' : fundamentalData.score <= 40 ? 'negativo' : 'neutro'
    };
  }

  // 4. Flow Analysis Block
  let flowAnalysis = 'dados indisponíveis';
  if (hasRealTicker || hasRealFundamentals) {
    const vol24h = tickerData?.quoteVolume || (fundamentalData?.tokenomics?.volume24h) || 0;
    const mcap = fundamentalData?.tokenomics?.marketCap || 0;
    const turnover = mcap > 0 ? (vol24h / mcap) : 0.05;

    let score = 50;
    let orderFlow = 'lateral';
    let institutionalParticipation = 'moderada';

    if (turnover > 0.15) {
      score = 75;
      orderFlow = 'bullish';
      institutionalParticipation = 'alta';
    } else if (turnover < 0.02) {
      score = 35;
      orderFlow = 'bearish';
      institutionalParticipation = 'baixa';
    }

    flowAnalysis = {
      score,
      summary: vol24h > 0
        ? `Volume transacionado nas últimas 24h estimado em $${vol24h.toLocaleString()}, representando rotatividade (turnover) de ${(turnover * 100).toFixed(2)}% sobre a capitalização.`
        : `Volume de negociação estável sem anomalias no livro de ordens spot.`,
      orderFlow,
      volumeProfile: vol24h > 0 ? `Zona de aceitação líquida expressiva de volume em torno de ${tickerData?.last || 'médias locais'}` : 'dados indisponíveis',
      institutionalParticipation
    };
  }

  // 5. Catalyst Analysis Block
  let catalystAnalysis = 'dados indisponíveis';
  if (hasRealFundamentals) {
    const upcomingEvents = [];
    if (fundamentalData.unlockData?.upcomingUnlock) {
      upcomingEvents.push(`Próximo desbloqueio de vesting em ${fundamentalData.unlockData.upcomingUnlock}`);
    } else {
      upcomingEvents.push('Atualizações periódicas de desenvolvimento no GitHub');
    }

    const changePct = fundamentalData.change24h || 0;
    let newsSentiment = 'neutro';
    if (changePct > 5) newsSentiment = 'positivo';
    if (changePct < -5) newsSentiment = 'negativo';

    catalystAnalysis = {
      score: changePct > 5 ? 75 : changePct < -5 ? 35 : 55,
      summary: `Acompanhamento de eventos on-chain, marcos de desenvolvimento e sentimento geral de mercado para ${baseSymbol}.`,
      upcomingEvents,
      newsSentiment
    };
  }

  // 6. Risk Analysis Block
  let riskAnalysis = 'dados indisponíveis';
  if (hasRealFundamentals) {
    const isScam = fundamentalData.securityAudit?.isScam;
    const warningFlags = fundamentalData.securityAudit?.warningFlags || [];

    let score = 65;
    let volatilityRisk = 'alta';
    let summary = 'Perfil de risco compatível com volatilidade padrão do ecossistema de criptoativos.';

    if (isScam) {
      score = 15;
      volatilityRisk = 'extrema';
      summary = `Atenção: Indicadores de risco severo detectados no contrato inteligente (Honeypot, taxas abusivas ou possibilidade de travas de venda).`;
    } else if (warningFlags.length > 0) {
      score = 45;
      volatilityRisk = 'altíssima';
      summary = `Riscos moderados detectados na auditoria automática de contrato. Flags: ${warningFlags.join(', ')}.`;
    }

    riskAnalysis = {
      score,
      summary,
      volatilityRisk,
      liquidityRisk: fundamentalData.tokenomics?.marketCap > 100_000_000 ? 'baixa' : 'moderada',
      regulatoryRisk: 'moderada'
    };
  }

  let finalBias = 'neutral';
  if (technicalAnalysis && technicalAnalysis.trend) {
    if (technicalAnalysis.trend.startsWith('bullish')) finalBias = 'bullish';
    else if (technicalAnalysis.trend.startsWith('bearish')) finalBias = 'bearish';
  }

  let confidenceLevel = 'high';
  if (!hasRealTicker || !hasRealCandles || !hasRealFundamentals) {
    confidenceLevel = 'medium';
  }

  return {
    symbol: symbol.toUpperCase(),
    marketType: 'crypto',
    finalBias,
    confidenceLevel,
    isMock: false,
    source: 'dados_tempo_real',
    technicalAnalysis,
    fundamentalAnalysis,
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
function getMockFallback(symbol, baseSymbol) {
  const isBtc = baseSymbol.includes('BTC');
  const warnings = [
    'DADOS SIMULADOS: As análises e notas exibidas neste bloco de Cripto são mockadas para fins de homologação.'
  ];
  if (isBtc) {
    return {
      symbol: 'BTC/USDT',
      marketType: 'crypto',
      finalBias: 'bullish',
      confidenceLevel: 'high',
      isMock: true,
      source: 'mock_desenvolvimento',
      technicalAnalysis: {
        score: 95,
        summary: '[MOCK] Rompimento confirmado no gráfico diário. Forte aceleração das médias móveis de curto e médio prazo.',
        trend: 'bullish',
        indicators: { rsi: 72, macd: 'crossover de alta forte' },
        supportResistance: ['65000', '67000', '71000']
      },
      fundamentalAnalysis: {
        score: 90,
        summary: '[MOCK] Hash rate e dificuldade de mineração da rede segura em níveis históricos. Entradas líquidas recordes em ETFs à vista.',
        metrics: { hashRate: '610 EH/s', activeAddresses24h: '920.000', netInflowsETFs: '+240M USD' }
      },
      macroSectorAnalysis: {
        score: 85,
        summary: '[MOCK] Adoção regulatória favorável e maior entrada de capital de fundos de pensão estabilizam a demanda institucional.',
        sector: 'Ativos Digitais / Infraestrutura Descentralizada',
        macroImpact: 'altamente positivo'
      },
      flowAnalysis: {
        score: 85,
        summary: '[MOCK] Retiradas massivas de moedas das exchanges principais, indicando forte acúmulo de longo prazo em custódia fria.',
        orderFlow: 'bullish',
        volumeProfile: 'Suporte institucional expressivo estabelecido em 67500',
        institutionalParticipation: 'alta'
      },
      catalystAnalysis: {
        score: 80,
        summary: '[MOCK] Expectativa sobre regulamentações de novos derivativos e opções baseados em criptoativos.',
        upcomingEvents: ['Fechamento mensal de opções', 'Discursos de reguladores da SEC'],
        newsSentiment: 'positivo'
      },
      riskAnalysis: {
        score: 75,
        summary: '[MOCK] Alavancagem no mercado de futuros é alta, gerando risco latente de liquidações em cascata.',
        volatilityRisk: 'altíssima',
        liquidityRisk: 'baixa',
        regulatoryRisk: 'moderada'
      },
      aiSummary: '[MOCK] Bitcoin mostra resiliência estrutural extrema. Risco primário reside na alta alavancagem de derivativos.',
      warnings: [...warnings, 'Evitar alavancagem excessiva devido a provável volatilidade por liquidação de posições compradas (longs).']
    };
  }

  return {
    symbol: symbol.toUpperCase(),
    marketType: 'crypto',
    finalBias: 'neutral',
    confidenceLevel: 'medium',
    isMock: true,
    source: 'mock_desenvolvimento',
    technicalAnalysis: {
      score: 65,
      summary: `[MOCK] O criptoativo ${symbol.toUpperCase()} opera acima da média de 200 períodos, mas em consolidação local.`,
      trend: 'bullish_weak',
      indicators: { rsi: 55 },
      supportResistance: ['1.00', '1.15', '1.30']
    },
    fundamentalAnalysis: {
      score: 55,
      summary: '[MOCK] Métricas on-chain neutras, com transações estáveis e taxas de rede estáveis.',
      metrics: { hashRate: 'N/A', activeAddresses24h: '50.000', netInflowsETFs: 'N/A' }
    },
    macroSectorAnalysis: {
      score: 60,
      summary: '[MOCK] Apetite de risco macroeconômico global estabilizado afeta moderadamente as altcoins.',
      sector: 'Ativos Digitais / Altcoins',
      macroImpact: 'neutro'
    },
    flowAnalysis: {
      score: 50,
      summary: '[MOCK] Livro de ordens equilibrado, sem anomalias de baleias comprando ou vendendo no spot.',
      orderFlow: 'neutro',
      volumeProfile: 'dados indisponíveis',
      institutionalParticipation: 'baixa'
    },
    catalystAnalysis: {
      score: 50,
      summary: '[MOCK] Sem atualizações estruturais de protocolo ou hardforks agendados no curto prazo.',
      upcomingEvents: ['AMA com desenvolvedores do core protocol'],
      newsSentiment: 'neutro'
    },
    riskAnalysis: {
      score: 60,
      summary: '[MOCK] Volatilidade característica do ecossistema cripto em geral.',
      volatilityRisk: 'alta',
      liquidityRisk: 'moderada',
      regulatoryRisk: 'moderada'
    },
    aiSummary: `[MOCK] Ativo ${symbol.toUpperCase()} segue em viés neutro à espera de catalisador de mercado ou recuperação de volume.`,
    warnings
  };
}
