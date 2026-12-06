/**
 * Forex Intelligence Service
 * Integrates real-time forex currency pair market data from Yahoo Finance via Exchange facade.
 * Includes technical indicator calculations, macro/interest differentials, relative currency strength,
 * calendar events and fallbacks.
 */

import { exchange } from '../exchange.js';
import logger from '../../utils/logger.js';
import { prepareTraditionalTechnicalData } from './traditionalTechnicalData.js';
import { buildUnavailableMarketAnalysis, canUseDevelopmentMock } from './marketDataFallback.js';

/**
 * Extracts base and quote currencies from standard forex pair symbols (e.g. EUR/USD or EURUSD -> EUR and USD).
 * 
 * @param {string} symbol - Pair symbol
 * @returns {Object} Base and quote currency codes
 */
export function getCurrencies(symbol) {
  if (!symbol) return { base: 'BASE', quote: 'QUOTE' };
  const clean = symbol.toUpperCase().trim().replace(/[^A-Z]/g, '');
  if (clean.length >= 6) {
    return {
      base: clean.slice(0, 3),
      quote: clean.slice(3, 6)
    };
  }
  return { base: 'BASE', quote: 'QUOTE' };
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
function calculateSupportResistance(candles, symbol) {
  if (!candles || candles.length === 0) return [];
  const highs = candles.map(c => c.high);
  const lows = candles.map(c => c.low);
  const maxHigh = Math.max(...highs);
  const minLow = Math.min(...lows);
  const mid = (maxHigh + minLow) / 2;

  const { quote } = getCurrencies(symbol);
  const isJpy = quote === 'JPY';
  const decimals = isJpy ? 3 : 5;

  return [
    minLow.toFixed(decimals),
    mid.toFixed(decimals),
    maxHigh.toFixed(decimals)
  ];
}

/**
 * Analyzes a forex market asset.
 * 
 * @param {string} symbol - The currency pair (e.g. EUR/USD, GBP/USD).
 * @param {Object} options - Analysis options.
 * @returns {Object} Standardized analysis data.
 */
export async function analyzeForex(symbol, options = {}) {
  const activeExchange = options.exchangeService || exchange;
  const timeframe = options.timeframe || '1d';
  
  const { base, quote } = getCurrencies(symbol);
  const isJpy = quote === 'JPY' || base === 'JPY';
  const decimals = isJpy ? 3 : 5;

  let tickerData = null;
  let candlesData = null;

  try {
    const normalizedSymbol = activeExchange.normalizeSymbol(symbol, 'forex');
    const fetchPromises = [];

    // Fetch live quote/ticker
    const tickerPromise = activeExchange.fetchTicker(normalizedSymbol, 'yahoo', 'forex')
      .then(t => { tickerData = t; })
      .catch(err => logger.warn(`[Forex Intelligence] Erro fetchTicker para ${symbol}: ${err.message}`));
    fetchPromises.push(tickerPromise);

    // Fetch candles (100 limit for calculations)
    const candlesPromise = activeExchange.fetchOHLCV(normalizedSymbol, timeframe, 100, 'yahoo', 'forex')
      .then(c => { candlesData = c; })
      .catch(err => logger.warn(`[Forex Intelligence] Erro fetchOHLCV para ${symbol}: ${err.message}`));
    fetchPromises.push(candlesPromise);

    await Promise.all(fetchPromises);
  } catch (err) {
    logger.error(`[Forex Intelligence] Erro inesperado ao consultar dados reais para ${symbol}: ${err.message}`);
  }

  const mockFallback = getMockFallback(symbol);
  const technicalData = prepareTraditionalTechnicalData(candlesData || [], timeframe, options.asOfTime ?? Date.now());
  if (candlesData?.length && !technicalData.readiness.ready && !tickerData) return {
    ...buildUnavailableMarketAnalysis({ symbol, marketType: 'forex', reason: 'Historico fechado insuficiente ou invalido.' }), technicalReadiness: technicalData.readiness
  };
  candlesData = technicalData.candles;

  const hasRealTicker = !!tickerData;
  const hasRealCandles = candlesData && candlesData.length > 0;

  // Fallback complete if no real data retrieved
  if (!hasRealTicker && !hasRealCandles) {
    if (!canUseDevelopmentMock(options)) {
      return buildUnavailableMarketAnalysis({
        symbol,
        marketType: 'forex',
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
    warnings.push('Dados cambiais limitados: Não foi possível obter cotações completas do Yahoo Finance.');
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
      supRes = calculateSupportResistance(candlesData, symbol);

      const isAboveEma9 = Number.isFinite(ema9Value) && currentPrice > ema9Value;
      const isAboveEma21 = Number.isFinite(ema21Value) && currentPrice > ema21Value;

      if (isAboveEma9 && isAboveEma21) {
        trend = rsi > 70 ? 'bullish' : 'bullish_weak';
        score = rsi > 70 ? 85 : 70;
        summaryParts.push(`Par cambial opera acima das médias móveis rápidas (EMA 9 e 21), indicando força compradora no curto prazo.`);
      } else if (!isAboveEma9 && !isAboveEma21) {
        trend = rsi < 30 ? 'bearish' : 'bearish_weak';
        score = rsi < 30 ? 20 : 35;
        summaryParts.push(`Par cambial opera abaixo das médias móveis rápidas (EMA 9 e 21), sinalizando pressão vendedora no curto prazo.`);
      } else {
        trend = 'neutral';
        score = 50;
        summaryParts.push(`Preço oscila em torno das médias rápidas, indicando indefinição de tendência local.`);
      }

      summaryParts.push(`O RSI de 14 períodos está em ${Math.round(rsi)}, caracterizando um estado de ${rsi > 70 ? 'sobrecompra' : rsi < 30 ? 'sobrevenda' : 'equilíbrio de força'}.`);
    } else if (hasRealTicker) {
      const pct = tickerData.percentage || 0;
      if (pct > 0.3) {
        trend = 'bullish_weak';
        score = 65;
        summaryParts.push(`Ativo apresenta alta diária de ${pct.toFixed(2)}%, sugerindo aceleração de alta local.`);
      } else if (pct < -0.3) {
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
        ...(ema9Value && { ema9: Number(ema9Value.toFixed(decimals)) }),
        ...(ema21Value && { ema21: Number(ema21Value.toFixed(decimals)) })
      },
      supportResistance: supRes.length > 0 ? supRes : (mockFallback.technicalAnalysis?.supportResistance || [])
    };
  }

  // 2. Macro Sector Analysis Block
  let macroSectorAnalysis = 'dados indisponíveis';
  let macroScore = 50;
  if (trend.startsWith('bullish')) {
    macroScore = 65;
  } else if (trend.startsWith('bearish')) {
    macroScore = 35;
  }

  let macroSummary = '';
  const key = `${base}${quote}`;
  if (key === 'EURUSD') {
    macroSummary = `Diferencial de juros entre o Fed (dólar) e o BCE (euro) dita a tendência macro. Tendência atual do mercado cambial reflete ${trend === 'bullish' || trend === 'bullish_weak' ? 'fortalecimento do Euro perante a economia americana' : trend === 'bearish' || trend === 'bearish_weak' ? 'fortalecimento do Dólar decorrente de postura hawkish do Fed' : 'equilíbrio de política monetária entre os dois bancos centrais'}.`;
  } else if (key === 'GBPUSD') {
    macroSummary = `Relação de política monetária entre o BoE e o Fed sob monitoramento. Inflação e atividade industrial no Reino Unido em contraste com os dados de emprego nos EUA sustentam o viés macro.`;
  } else if (key === 'USDJPY') {
    macroSummary = `Carry trade histórico exercendo pressão sobre o JPY. Diferencial extremo de taxas de juros entre o Fed (alto) e a postura do Bank of Japan (BoJ, com aumentos graduais recentes) direciona o fluxo macro.`;
  } else {
    macroSummary = `Análise macroeconômica baseada na relação cambial e monetária entre ${base} e ${quote}. Decisões de taxas de juros e dados de PIB das respectivas regiões exercem forte peso.`;
  }

  let strengthSummary = '';
  if (finalBias === 'bullish') {
    strengthSummary = `Força relativa: A moeda base (${base}) demonstra força cambial frente à moeda de cotação (${quote}).`;
  } else if (finalBias === 'bearish') {
    strengthSummary = `Força relativa: A moeda de cotação (${quote}) demonstra força cambial frente à moeda base (${base}).`;
  } else {
    strengthSummary = `Força relativa: Equilíbrio relativo de forças de mercado entre ${base} e ${quote}.`;
  }

  macroSectorAnalysis = {
    score: macroScore,
    summary: `${macroSummary} ${strengthSummary}`,
    sector: 'Câmbio Global / Macroeconomia',
    macroImpact: finalBias === 'bullish' ? 'positivo' : finalBias === 'bearish' ? 'negativo' : 'neutro'
  };

  // 3. Flow Analysis Block
  let flowAnalysis = 'dados indisponíveis';
  const rawVol = tickerData?.volume || 0;
  let flowSummary = 'Dados de preco/volume da fonte; nao representam book interbancario global ou liquidez garantida.';
  
  if (rawVol > 0) {
    flowSummary += ` Volume diário registrado de ${rawVol.toLocaleString()} unidades de contrato.`;
  } else {
    flowSummary += ` Nota: Volume centralizado não aplicável para mercado interbancário descentralizado.`;
  }

  flowAnalysis = {
    score: 50,
    summary: flowSummary,
    orderFlow: finalBias === 'bullish' ? 'comprador' : finalBias === 'bearish' ? 'vendedor' : 'equilibrado',
    volumeProfile: 'Perfil volume-at-price nao medido',
    institutionalParticipation: 'indisponivel', evidenceType: 'OHLCV_PRICE_PROXY'
  };

  // 4. Catalyst Analysis Block
  let catalystAnalysis = 'dados indisponíveis';
  const upcomingEvents = [];
  
  const currenciesInvolved = [base, quote];
  if (currenciesInvolved.includes('USD')) {
    upcomingEvents.push('Divulgação da ata do FOMC / Decisão de taxa de juros do Fed');
    upcomingEvents.push('Relatório de Emprego Payroll (NFP) americano');
    upcomingEvents.push('Índice de Preços ao Consumidor (CPI) dos EUA');
  }
  if (currenciesInvolved.includes('EUR')) {
    upcomingEvents.push('Reunião de Política Monetária do BCE');
    upcomingEvents.push('Dados de inflação CPI da Zona do Euro');
  }
  if (currenciesInvolved.includes('GBP')) {
    upcomingEvents.push('Decisão de taxa de juros do Bank of England (BoE)');
  }
  if (currenciesInvolved.includes('JPY')) {
    upcomingEvents.push('Anúncio de taxa de juros do Bank of Japan (BoJ)');
    upcomingEvents.push('Possível intervenção cambial do Ministério das Finanças do Japão');
  }
  if (upcomingEvents.length === 0) {
    upcomingEvents.push(`Reunião de taxas de juros do banco central de ${base}`);
    upcomingEvents.push(`Indicadores de inflação e balança comercial de ${quote}`);
  }

  let newsSentiment = 'neutro';
  if (tickerData?.percentage && Math.abs(tickerData.percentage) > 0.4) {
    newsSentiment = tickerData.percentage > 0 ? 'positivo' : 'negativo';
  }

  catalystAnalysis = {
    score: finalBias === 'bullish' ? 60 : finalBias === 'bearish' ? 40 : 50,
    summary: `Agenda econômica e eventos de política monetária das zonas monetárias de ${base} e ${quote}.`,
    upcomingEvents,
    newsSentiment
  };

  // 5. Risk Analysis Block
  let riskAnalysis = {
    summary: `Risco cambial inerente a oscilações macroeconômicas. Volatilidade intraday geralmente controlada, com picos durante anúncios de bancos centrais.`,
    volatilityRisk: tickerData?.percentage && Math.abs(tickerData.percentage) > 0.6 ? 'alta' : 'moderada',
    liquidityRisk: ['EUR', 'USD', 'JPY', 'GBP', 'AUD', 'CAD', 'CHF'].includes(base) && ['EUR', 'USD', 'JPY', 'GBP', 'AUD', 'CAD', 'CHF'].includes(quote) ? 'baixa' : 'moderada',
    regulatoryRisk: 'baixa'
  };

  let confidenceLevel = 'high';
  if (!hasRealTicker || !hasRealCandles) {
    confidenceLevel = 'medium';
  }

  return {
    symbol: symbol.toUpperCase(),
    marketType: 'forex',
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
  const normalizedSymbol = symbol.toUpperCase().replace(/[^A-Z]/g, '');
  const isEurUsd = normalizedSymbol.includes('EURUSD');

  const warnings = [
    'DADOS SIMULADOS: As análises e notas exibidas neste bloco de Forex são mockadas para fins de homologação.'
  ];

  if (isEurUsd) {
    return {
      symbol: 'EUR/USD',
      marketType: 'forex',
      finalBias: 'neutral',
      confidenceLevel: 'medium',
      isMock: true,
      source: 'mock_desenvolvimento',
      technicalAnalysis: {
        score: 55,
        summary: '[MOCK] EUR/USD oscila dentro de um canal horizontal apertado de 1.0820 a 1.0900.',
        trend: 'neutral',
        indicators: { rsi: 51, macd: 'linha flat' },
        supportResistance: ['1.0800', '1.0820', '1.0890', '1.0910']
      },
      macroSectorAnalysis: {
        score: 50,
        summary: '[MOCK] Equilíbrio temporário nos diferenciais de taxas de juros americanas (Fed) e europeias (BCE).',
        sector: 'Câmbio Global / Macroeconomia',
        macroImpact: 'neutro'
      },
      flowAnalysis: {
        score: 45,
        summary: '[MOCK] Fluxo bilateral de liquidez entre os principais formadores de mercado interbancários.',
        orderFlow: 'equilibrado',
        volumeProfile: 'POC centralizada em 1.0850',
        institutionalParticipation: 'moderada'
      },
      catalystAnalysis: {
        score: 50,
        summary: '[MOCK] Mercado aguarda a divulgação da ata do FOMC e dados de inflação CPI nos EUA.',
        upcomingEvents: ['Ata do FOMC amanhã', 'Payroll na sexta-feira'],
        newsSentiment: 'neutro'
      },
      riskAnalysis: {
        summary: '[MOCK] Risco de pico de volatilidade nos horários de divulgações econômicas americanas.',
        volatilityRisk: 'alta no intraday',
        liquidityRisk: 'baixa',
        regulatoryRisk: 'baixa'
      },
      aiSummary: '[MOCK] Paridade EUR/USD em consolidação lateral. Recomendado aguardar definições direcionais das taxas de juros.',
      warnings
    };
  }

  // Generic Mock Forex Response
  return {
    symbol: symbol.toUpperCase(),
    marketType: 'forex',
    finalBias: 'neutral',
    confidenceLevel: 'medium',
    isMock: true,
    source: 'mock_desenvolvimento',
    technicalAnalysis: {
      score: 50,
      summary: `[MOCK] O par ${symbol.toUpperCase()} opera em zona neutra nos indicadores osciladores de curto prazo.`,
      trend: 'neutral',
      indicators: { rsi: 48 },
      supportResistance: ['1.2000', '1.2200', '1.2500']
    },
    macroSectorAnalysis: {
      score: 50,
      summary: '[MOCK] Impactos econômicos baseados em políticas monetárias locais e balança comercial.',
      sector: 'Mercado de Câmbio',
      macroImpact: 'neutro'
    },
    flowAnalysis: {
      score: 50,
      summary: '[MOCK] Fluxo financeiro normal de ordens sem anomalias de blocos direcionais.',
      orderFlow: 'neutro',
      volumeProfile: 'dados indisponíveis',
      institutionalParticipation: 'moderada'
    },
    catalystAnalysis: {
      score: 50,
      summary: '[MOCK] Sem eventos econômicos críticos de alta volatilidade na agenda de hoje.',
      upcomingEvents: ['Reunião de banco central local nas próximas semanas'],
      newsSentiment: 'neutro'
    },
    riskAnalysis: {
      summary: '[MOCK] Risco cambial padrão, monitorando spreads e liquidez regional.',
      volatilityRisk: 'moderada',
      liquidityRisk: 'baixa',
      regulatoryRisk: 'baixa'
    },
    aiSummary: `[MOCK] Análise para o par cambial ${symbol.toUpperCase()} sinaliza comportamento equilibrado sem tendência definida.`,
    warnings
  };
}
