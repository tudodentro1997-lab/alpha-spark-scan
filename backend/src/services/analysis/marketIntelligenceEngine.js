/**
 * Market Intelligence Engine
 * Standardized Contract for Multi-Market Analysis (ESM Version)
 */

const VALID_MARKET_TYPES = ['crypto', 'stock', 'forex', 'commodity'];
const VALID_CONFIDENCE_LEVELS = ['high', 'medium', 'low'];
const VALID_BIASES = ['bullish', 'bearish', 'neutral'];

/**
 * Returns the weights for each block by market type.
 * 
 * @param {string} marketType - The type of the market ('crypto', 'stock', 'forex', 'commodity')
 * @returns {Object} An object containing the weight of each block.
 */
export function getMarketWeights(marketType) {
  switch (marketType) {
    case 'stock':
      return {
        technical: 25,
        fundamentals: 20,
        valuation: 20,
        macroSector: 15,
        flow: 10,
        catalysts: 10
      };
    case 'forex':
      return {
        macro: 35,
        technical: 25,
        flow: 20,
        catalysts: 20
      };
    case 'commodity':
      return {
        macroSupplyDemand: 35,
        technical: 25,
        flow: 20,
        catalysts: 20
      };
    case 'crypto':
      return {
        technical: 30,
        flow: 25,
        fundamentalsTokenomics: 20,
        catalysts: 15,
        risk: 10
      };
    default:
      throw new Error(`Tipo de mercado desconhecido para pesos: ${marketType}`);
  }
}

/**
 * Returns the visible/applicable analysis blocks for each market type.
 * 
 * @param {string} marketType - The type of the market ('crypto', 'stock', 'forex', 'commodity')
 * @returns {string[]} An array of visible block keys.
 */
export function getVisibleAnalysisBlocks(marketType) {
  switch (marketType) {
    case 'stock':
      return [
        'aiSummary',
        'finalScore',
        'finalBias',
        'technicalAnalysis',
        'fundamentalAnalysis',
        'dividendAnalysis',
        'macroSectorAnalysis',
        'flowAnalysis',
        'catalystAnalysis',
        'valuationAnalysis',
        'riskAnalysis'
      ];
    case 'forex':
      return [
        'aiSummary',
        'finalScore',
        'finalBias',
        'technicalAnalysis',
        'macroSectorAnalysis',
        'flowAnalysis',
        'catalystAnalysis',
        'riskAnalysis'
      ];
    case 'commodity':
      return [
        'aiSummary',
        'finalScore',
        'finalBias',
        'technicalAnalysis',
        'macroSectorAnalysis',
        'flowAnalysis',
        'catalystAnalysis',
        'riskAnalysis'
      ];
    case 'crypto':
      return [
        'aiSummary',
        'finalScore',
        'finalBias',
        'technicalAnalysis',
        'fundamentalAnalysis',
        'flowAnalysis',
        'catalystAnalysis',
        'riskAnalysis'
      ];
    default:
      return [];
  }
}


/**
 * Calculates the final score for a market based on partial scores.
 * 
 * Rules:
 * 1. Requires a minimum set of mandatory blocks:
 *    - stock: technical, fundamentals
 *    - forex: technical, macro
 *    - commodity: technical, macroSupplyDemand
 *    - crypto: technical
 * 2. If any mandatory block score is missing/null, returns null (cannot calculate without minimum data).
 * 3. Normalizes weights for optional blocks that are available.
 * 
 * @param {string} marketType - The market type.
 * @param {Object} partialScores - Key-value pair of block name to score (0-100).
 * @returns {number|null} The normalized final score, or null if insufficient data.
 */
export function calculateFinalScore(marketType, partialScores = {}) {
  if (!VALID_MARKET_TYPES.includes(marketType)) {
    throw new Error(`Tipo de mercado inválido para cálculo de score: ${marketType}`);
  }

  const weights = getMarketWeights(marketType);
  
  // Define mandatory blocks for score calculation
  const mandatoryBlocks = {
    stock: ['technical', 'fundamentals'],
    forex: ['technical', 'macro'],
    commodity: ['technical', 'macroSupplyDemand'],
    crypto: ['technical']
  };

  const required = mandatoryBlocks[marketType];

  // Verify if mandatory blocks are available
  for (const block of required) {
    const score = partialScores[block];
    if (score === undefined || score === null || typeof score !== 'number' || isNaN(score)) {
      return null; // Missing mandatory block -> cannot calculate final score
    }
  }

  // Calculate weighted score and sum of weights for available blocks
  let weightedSum = 0;
  let weightsSum = 0;

  for (const [block, weight] of Object.entries(weights)) {
    const score = partialScores[block];
    if (score !== undefined && score !== null && typeof score === 'number' && !isNaN(score)) {
      weightedSum += score * weight;
      weightsSum += weight;
    }
  }

  if (weightsSum === 0) {
    return null;
  }

  return Math.round(weightedSum / weightsSum);
}

/**
 * Sanitizes trading recommendations and removes [MOCK] prefix.
 * Replace buy/sell actions with neutral terminology.
 *
 * @param {any} text - The input block data or string.
 * @returns {string} Cleaned summary string.
 */
export function sanitizeTradingRecommendations(text) {
  if (!text || text === 'dados indisponíveis') return '';
  let str = typeof text === 'object' ? (text.summary || '') : String(text);
  if (str === 'dados indisponíveis') return '';
  
  // Remove [MOCK] prefix
  let cleaned = str.replace(/\[MOCK\]\s*/gi, '').trim();
  
  // Replace recommendation terms with approved alternatives
  cleaned = cleaned.replace(/\b(recomendado comprar|recomenda-se comprar|indicação de compra|sinal de compra|compre|comprar)\b/gi, 'possível oportunidade técnica/viés comprador');
  cleaned = cleaned.replace(/\b(recomendado vender|recomenda-se vender|indicação de venda|sinal de venda|venda|vender)\b/gi, 'cenário de atenção/viés vendedor');
  cleaned = cleaned.replace(/\b(recomenda-se|deve-se|recomendamos|sugerimos)\b/gi, 'indica-se a atenção para');

  return cleaned;
}

/**
 * Generates a dynamic market-adapted AI summary based on analyzed blocks.
 *
 * @param {string} marketType - The type of market.
 * @param {string} symbol - The symbol of the asset.
 * @param {Object} data - An object containing the blocks of data.
 * @param {string} confidenceLevel - The confidence level ('high', 'medium', 'low').
 * @returns {string} The formatted summary.
 */
export function generateMarketAiSummary(marketType, symbol, data, confidenceLevel) {
  const sanitize = sanitizeTradingRecommendations;

  const tech = sanitize(data.technicalAnalysis);
  const fund = sanitize(data.fundamentalAnalysis);
  const div = sanitize(data.dividendAnalysis);
  const macro = sanitize(data.macroSectorAnalysis);
  const flow = sanitize(data.flowAnalysis);
  const cat = sanitize(data.catalystAnalysis);
  const val = sanitize(data.valuationAnalysis);
  const risk = sanitize(data.riskAnalysis);

  let paragraphs = [];

  // Low confidence warning
  if (confidenceLevel === 'low') {
    paragraphs.push('Atenção: A análise para este ativo está limitada devido à insuficiência ou ausência de dados disponíveis no momento.');
  }

  if (marketType === 'stock') {
    const parts = [];
    if (fund) parts.push(`Em relação aos **fundamentos**, ${fund}`);
    if (val) parts.push(`Sobre o **valuation**, ${val}`);
    if (div) parts.push(`Quanto aos **dividendos**, ${div}`);
    if (macro) parts.push(`No **setor e macroeconomia**, ${macro}`);
    if (cat) parts.push(`Identifica-se como **catalisadores** ${cat}`);
    if (risk) parts.push(`O **risco** mapeado consiste em ${risk}`);
    if (tech) parts.push(`Por fim, sob o **cenário técnico**, ${tech}`);

    if (parts.length > 0) {
      paragraphs.push(parts.join(' '));
    }

  } else if (marketType === 'forex') {
    const parts = [];
    if (macro) parts.push(`Em relação à **força relativa das moedas, taxas de juros, inflação e políticas de banco central**, ${macro}`);
    if (cat) parts.push(`Quanto aos **eventos macro** e catalisadores no radar, observa-se que ${cat}`);
    if (tech) parts.push(`No **cenário técnico**, ${tech}`);
    if (risk) parts.push(`O **risco** monitorado aponta que ${risk}`);

    if (parts.length > 0) {
      paragraphs.push(parts.join(' '));
    }

  } else if (marketType === 'commodity') {
    const parts = [];
    if (macro) parts.push(`Sobre a **oferta e demanda global e sua correlação com o dólar e taxas de juros**, ${macro}`);
    if (cat) parts.push(`Quanto aos **estoques e eventos globais**, ${cat}`);
    if (tech) parts.push(`Sob o **cenário técnico**, ${tech}`);
    if (risk) parts.push(`O **risco** identificado destaca que ${risk}`);

    if (parts.length > 0) {
      paragraphs.push(parts.join(' '));
    }

  } else if (marketType === 'crypto') {
    const parts = [];
    if (tech) parts.push(`Sob a perspectiva da **tendência técnica**, ${tech}`);
    if (flow) parts.push(`O **volume/fluxo** operacional mostra ${flow}`);
    if (fund) parts.push(`Em relação a **tokenomics e fundamentos**, ${fund}`);
    if (cat) parts.push(`Identifica-se como **catalisadores** de curto prazo que ${cat}`);
    if (risk) parts.push(`Os **riscos** mapeados envolvem ${risk}`);

    if (parts.length > 0) {
      paragraphs.push(parts.join(' '));
    }
  }

  // Risk warning disclaimer
  paragraphs.push(
    'Aviso de Risco: Esta análise possui caráter exclusivamente informativo e de simulação, não constituindo recomendação direta de investimento ou de compra/venda. A negociação em mercados financeiros envolve alto risco e possibilidade de perda de capital.'
  );

  return paragraphs.join('\n\n');
}

/**
 * Validates, cleanses and formats an analysis object to comply with the unified contract rules.
 * 
 * @param {Object} rawData - The raw input analysis.
 * @returns {Object} The formatted, validated analysis.
 */
export function validateAndFormatAnalysis(rawData) {
  if (!rawData || typeof rawData !== 'object') {
    throw new Error('Dados de análise inválidos ou ausentes');
  }

  const symbol = rawData.symbol || 'INDETERMINADO';
  const marketType = rawData.marketType;

  if (!VALID_MARKET_TYPES.includes(marketType)) {
    throw new Error(`Tipo de mercado inválido: ${marketType}. Deve ser um de: ${VALID_MARKET_TYPES.join(', ')}`);
  }

  let confidenceLevel = VALID_CONFIDENCE_LEVELS.includes(rawData.confidenceLevel)
    ? rawData.confidenceLevel
    : 'medium';
  
  let warnings = [];
  if (Array.isArray(rawData.warnings)) {
    warnings = rawData.warnings.filter(w => typeof w === 'string');
  } else if (typeof rawData.warnings === 'string' && rawData.warnings.trim()) {
    warnings = [rawData.warnings];
  }

  const unavailableData = [];

  // Helper function to validate and format each block
  const parseBlock = (blockName, blockData, isAllowed) => {
    if (!isAllowed) {
      return undefined;
    }
    if (!blockData || blockData === 'dados indisponíveis' || (typeof blockData === 'object' && Object.keys(blockData).length === 0)) {
      unavailableData.push(blockName);
      return 'dados indisponíveis';
    }
    return blockData;
  };

  // Enforce market-specific block permissions
  const hasDividends = marketType === 'stock';
  const hasValuation = marketType === 'stock';

  const technicalAnalysis = parseBlock('technicalAnalysis', rawData.technicalAnalysis, true);
  const fundamentalAnalysis = parseBlock('fundamentalAnalysis', rawData.fundamentalAnalysis, true);
  const dividendAnalysis = parseBlock('dividendAnalysis', rawData.dividendAnalysis, hasDividends);
  const macroSectorAnalysis = parseBlock('macroSectorAnalysis', rawData.macroSectorAnalysis, true);
  const flowAnalysis = parseBlock('flowAnalysis', rawData.flowAnalysis, true);
  const catalystAnalysis = parseBlock('catalystAnalysis', rawData.catalystAnalysis, true);
  const valuationAnalysis = parseBlock('valuationAnalysis', rawData.valuationAnalysis, hasValuation);
  const riskAnalysis = parseBlock('riskAnalysis', rawData.riskAnalysis, true);

  // ─── Extract Partial Scores for calculateFinalScore ───
  const getScore = (blockData) => {
    if (blockData && typeof blockData === 'object' && typeof blockData.score === 'number') {
      return blockData.score;
    }
    if (typeof blockData === 'number') {
      return blockData;
    }
    return null;
  };

  const partialScores = {};
  if (marketType === 'stock') {
    partialScores.technical = getScore(technicalAnalysis);
    partialScores.fundamentals = getScore(fundamentalAnalysis);
    partialScores.valuation = getScore(valuationAnalysis);
    partialScores.macroSector = getScore(macroSectorAnalysis);
    partialScores.flow = getScore(flowAnalysis);
    partialScores.catalysts = getScore(catalystAnalysis);
  } else if (marketType === 'forex') {
    partialScores.macro = getScore(macroSectorAnalysis);
    partialScores.technical = getScore(technicalAnalysis);
    partialScores.flow = getScore(flowAnalysis);
    partialScores.catalysts = getScore(catalystAnalysis);
  } else if (marketType === 'commodity') {
    partialScores.macroSupplyDemand = getScore(macroSectorAnalysis);
    partialScores.technical = getScore(technicalAnalysis);
    partialScores.flow = getScore(flowAnalysis);
    partialScores.catalysts = getScore(catalystAnalysis);
  } else if (marketType === 'crypto') {
    partialScores.technical = getScore(technicalAnalysis);
    partialScores.flow = getScore(flowAnalysis);
    partialScores.fundamentalsTokenomics = getScore(fundamentalAnalysis);
    partialScores.catalysts = getScore(catalystAnalysis);
    partialScores.risk = getScore(riskAnalysis);
  }

  // Calculate finalScore using our new engine function
  let finalScore = calculateFinalScore(marketType, partialScores);

  // ─── Attenuate confidenceLevel if optional allowed blocks are unavailable ───
  const mandatoryKeys = {
    stock: ['technicalAnalysis', 'fundamentalAnalysis'],
    forex: ['technicalAnalysis', 'macroSectorAnalysis'],
    commodity: ['technicalAnalysis', 'macroSectorAnalysis'],
    crypto: ['technicalAnalysis']
  };

  const allowedOptionalKeys = {
    stock: ['valuationAnalysis', 'macroSectorAnalysis', 'flowAnalysis', 'catalystAnalysis'],
    forex: ['flowAnalysis', 'catalystAnalysis'],
    commodity: ['flowAnalysis', 'catalystAnalysis'],
    crypto: ['flowAnalysis', 'fundamentalAnalysis', 'catalystAnalysis', 'riskAnalysis']
  };

  const initialConfidence = confidenceLevel;
  const missingOptionals = allowedOptionalKeys[marketType].filter(key => unavailableData.includes(key));
  
  if (missingOptionals.length > 0) {
    const confidenceSteps = ['high', 'medium', 'low'];
    let currentIndex = confidenceSteps.indexOf(confidenceLevel);
    // Reduce confidence by 1 step for each missing optional block, bounded at 'low'
    currentIndex = Math.min(confidenceSteps.length - 1, currentIndex + missingOptionals.length);
    confidenceLevel = confidenceSteps[currentIndex];
  }

  // If a mandatory block is missing, the finalScore is null and confidence is forced to 'low'
  const isAnyMandatoryMissing = mandatoryKeys[marketType].some(key => unavailableData.includes(key));
  if (isAnyMandatoryMissing || finalScore === null) {
    confidenceLevel = 'low';
  }

  if (rawData.isMock === true) {
    confidenceLevel = 'low';
    finalScore = null;
    warnings.push('Dados simulados detectados. Esta resposta não deve ser usada como análise operacional real.');
  }

  const finalBias = VALID_BIASES.includes(rawData.finalBias) 
    ? rawData.finalBias 
    : 'neutral';

  const aiSummary = generateMarketAiSummary(marketType, symbol, {
    technicalAnalysis,
    fundamentalAnalysis,
    dividendAnalysis,
    macroSectorAnalysis,
    flowAnalysis,
    catalystAnalysis,
    valuationAnalysis,
    riskAnalysis
  }, confidenceLevel);

  const availableBlocks = Object.entries(partialScores)
    .filter(([, score]) => Number.isFinite(score))
    .map(([block]) => block);
  const expectedBlocks = Object.keys(getMarketWeights(marketType));
  const missingBlocks = expectedBlocks.filter(block => !availableBlocks.includes(block));
  const dataQuality = expectedBlocks.length
    ? Math.round((availableBlocks.length / expectedBlocks.length) * 100)
    : 0;
  const traditionalMarket = marketType !== 'crypto';
  const scoreType = traditionalMarket ? 'TRADITIONAL_RESEARCH_SCORE' : 'CRYPTO_OPERATIONAL_CONFIDENCE';
  const analysisDepth = {
    level: dataQuality >= 80 ? 'FULL' : dataQuality >= 50 ? 'PARTIAL' : 'LIMITED',
    availableBlocks,
    missingBlocks,
    dataQuality,
    operationalCapability: traditionalMarket ? 'ANALYSIS_ONLY' : 'OPERATIONAL_CONTEXT_ONLY'
  };

  const formattedResponse = {
    symbol,
    marketType,
    finalScore,
    finalBias,
    confidenceLevel,
    scoreType,
    executionVenue: traditionalMarket ? 'analysis_only' : 'analysis_engine',
    technicalReadiness: rawData.technicalReadiness || null,
    intrabarObservation: rawData.intrabarObservation || null,
    isExecutable: false,
    operationalCapability: analysisDepth.operationalCapability,
    analysisDepth,
    applicableBlocks: getVisibleAnalysisBlocks(marketType),
    technicalAnalysis,
    fundamentalAnalysis,
    ...(hasDividends && { dividendAnalysis }),
    macroSectorAnalysis,
    flowAnalysis,
    catalystAnalysis,
    ...(hasValuation && { valuationAnalysis }),
    riskAnalysis,
    aiSummary,
    warnings,
    unavailableData,
    ...(rawData.isMock !== undefined && { isMock: rawData.isMock }),
    ...(rawData.source !== undefined && { source: rawData.source })
  };

  return formattedResponse;
}

// ─── Example Responses (Mocks) ───────────────────────────────────────────────

export const mockStockResponse = validateAndFormatAnalysis({
  symbol: 'AAPL',
  marketType: 'stock',
  finalScore: 82, // will be re-calculated by validateAndFormatAnalysis based on block scores
  finalBias: 'bullish',
  confidenceLevel: 'high',
  technicalAnalysis: {
    score: 85,
    summary: 'Tendência de alta forte no gráfico de 1D e 4H. Preço acima da EMA 9 e EMA 21.',
    trend: 'bullish',
    indicators: {
      rsi: 65,
      macd: 'crossover bullish',
      ema9: 182.50,
      ema21: 179.80
    },
    supportResistance: ['178.00', '180.00', '185.00']
  },
  fundamentalAnalysis: {
    score: 90,
    summary: 'Balanço financeiro sólido com crescimento estável de receita e alta margem de lucro.',
    metrics: {
      revenueGrowth: '8.5%',
      profitMargin: '26.3%',
      debtToEquity: '1.2'
    }
  },
  dividendAnalysis: {
    summary: 'Pagamento constante e regular de dividendos, com payout ratio seguro.',
    dividendYield: '0.52%',
    payoutRatio: '15.4%',
    historyQuality: 'excelente'
  },
  macroSectorAnalysis: {
    score: 75,
    summary: 'Setor de tecnologia segue resiliente, beneficiado por investimentos massivos em infraestrutura de IA.',
    sector: 'Tecnologia da Informação',
    industry: 'Hardware de Tecnologia, Armazenamento e Periféricos',
    macroImpact: 'positivo'
  },
  flowAnalysis: {
    score: 70,
    summary: 'Acúmulo institucional detectado nas últimas 3 semanas. Fluxo comprador dominante.',
    orderFlow: 'bullish',
    volumeProfile: 'POC em 181.20, servindo como suporte dinâmico',
    institutionalParticipation: 'alta'
  },
  catalystAnalysis: {
    score: 80,
    summary: 'Expectativa para o próximo lançamento de hardware com recursos nativos de inteligência artificial.',
    upcomingEvents: ['Divulgação de resultados no dia 01/08', 'Conferência anual de desenvolvedores'],
    newsSentiment: 'positivo'
  },
  valuationAnalysis: {
    score: 72,
    summary: 'Ativo negociado ligeiramente acima da média histórica de P/E, mas justificável pelo ritmo de inovação.',
    peRatio: 28.5,
    pbRatio: 35.2,
    evToEbitda: 21.3,
    fairValueEstimate: 190.00
  },
  riskAnalysis: {
    summary: 'Risco de volatilidade moderado. Principais riscos associados a gargalos regulatórios globais.',
    volatilityRisk: 'baixa',
    liquidityRisk: 'irrelevante',
    regulatoryRisk: 'moderada'
  },
  aiSummary: 'Apple apresenta forte tese de investimento devido à confluência de tendência de alta técnica, suporte macro setorial robusto e fluxo comprador institucional sólido.',
  warnings: []
});

export const mockForexResponse = validateAndFormatAnalysis({
  symbol: 'EUR/USD',
  marketType: 'forex',
  finalScore: 50,
  finalBias: 'neutral',
  confidenceLevel: 'medium',
  technicalAnalysis: {
    score: 55,
    summary: 'Preço oscila dentro de um canal horizontal. RSI neutro sem indicação de sobrecompra ou sobrevenda.',
    trend: 'neutral',
    indicators: {
      rsi: 51,
      macd: 'linha de sinal flat',
      ema9: 1.0845,
      ema21: 1.0852
    },
    supportResistance: ['1.0800', '1.0820', '1.0890', '1.0910']
  },
  fundamentalAnalysis: 'dados indisponíveis',
  macroSectorAnalysis: {
    score: 50,
    summary: 'Diferencial de juros entre o Fed e o BCE atua como a principal âncora da cotação.',
    sector: 'Global Forex',
    macroImpact: 'neutro'
  },
  flowAnalysis: {
    score: 45,
    summary: 'Livro de ordens indica equilíbrio nos principais níveis de liquidez das corretoras de varejo.',
    orderFlow: 'lateral',
    volumeProfile: 'dados indisponíveis',
    institutionalParticipation: 'moderada'
  },
  catalystAnalysis: {
    score: 50,
    summary: 'Aguardando pronunciamento do FOMC e divulgação dos dados do payroll nos EUA.',
    upcomingEvents: ['Anúncio de Taxa de Juros do Fed amanhã', 'Divulgação do payroll na sexta-feira'],
    newsSentiment: 'neutro'
  },
  riskAnalysis: {
    summary: 'Aumento temporário de volatilidade previsto para o horário da divulgação de dados macroeconômicos.',
    volatilityRisk: 'alta no intraday',
    liquidityRisk: 'baixa',
    regulatoryRisk: 'baixa'
  },
  aiSummary: 'Euro em relação ao Dólar Americano segue sem tendência direcional limpa. O plano operacional ideal é aguardar o rompimento do canal lateralizado em 1.0800 ou 1.0900 para definir novas entradas.',
  warnings: ['Evitar operações pesadas logo antes da divulgação da taxa de juros americana.']
});

export const mockCommodityResponse = validateAndFormatAnalysis({
  symbol: 'GOLD',
  marketType: 'commodity',
  finalScore: 75,
  finalBias: 'bullish',
  confidenceLevel: 'medium',
  technicalAnalysis: {
    score: 80,
    summary: 'Ouro rompeu a consolidação anterior e atua em tendência de alta macro. Possível reteste de suporte.',
    trend: 'bullish',
    indicators: {
      rsi: 58,
      macd: 'crossover bullish ativo',
      ema9: 2320.00,
      ema21: 2305.00
    },
    supportResistance: ['2280.00', '2300.00', '2350.00']
  },
  fundamentalAnalysis: 'dados indisponíveis',
  macroSectorAnalysis: {
    score: 75,
    summary: 'Tensão geopolítica internacional prolongada atua como catalisador de refúgio financeiro seguro.',
    sector: 'Metais Preciosos',
    macroImpact: 'altamente positivo'
  },
  flowAnalysis: {
    score: 70,
    summary: 'Bancos centrais globais continuam ritmo consistente de compra e acúmulo de reservas de ouro físico.',
    orderFlow: 'bullish',
    volumeProfile: 'Acúmulo expressivo em torno do patamar de 2300.',
    institutionalParticipation: 'alta'
  },
  catalystAnalysis: {
    score: 65,
    summary: 'Novas escaladas de conflito ou cortes nas taxas de juros americanas (que reduzem o yield de títulos) tendem a valorizar o ouro.',
    upcomingEvents: ['Leilão de títulos do tesouro americano de 10 anos', 'Divulgação de índices de inflação CPI'],
    newsSentiment: 'positivo'
  },
  riskAnalysis: {
    summary: 'Principais riscos associados a arrefecimento rápido de tensões geopolíticas ou dólar excessivamente forte.',
    volatilityRisk: 'moderada',
    liquidityRisk: 'baixa',
    regulatoryRisk: 'irrelevante'
  },
  aiSummary: 'Ouro mantém viés de alta consistente respaldado por fluxo institucional sustentável e tensões macroeconômicas globais que favorecem refúgio físico.',
  warnings: []
});

export const mockCryptoResponse = validateAndFormatAnalysis({
  symbol: 'BTC/USDT',
  marketType: 'crypto',
  finalScore: 90,
  finalBias: 'bullish',
  confidenceLevel: 'high',
  technicalAnalysis: {
    score: 95,
    summary: 'Rompimento confirmado de consolidação no gráfico diário. Momentum forte.',
    trend: 'bullish',
    indicators: {
      rsi: 72,
      macd: 'impulso comprador acelerando',
      ema9: 68500,
      ema21: 67200
    },
    supportResistance: ['65000', '67000', '71000']
  },
  fundamentalAnalysis: {
    score: 90,
    summary: 'Crescimento contínuo de endereços ativos e hash rate recorde na rede segura.',
    metrics: {
      hashRate: '610 EH/s',
      activeAddresses24h: '920.000',
      netInflowsETFs: '+240M USD'
    }
  },
  macroSectorAnalysis: {
    summary: 'Entradas líquidas consistentes nos ETFs de Bitcoin à vista nos EUA estabilizam a demanda institucional.',
    sector: 'Criptoativos / Ativos Digitais',
    macroImpact: 'altamente positivo'
  },
  flowAnalysis: {
    score: 85,
    summary: 'Sweep de liquidez recente acima do range. Saída maciça de moedas de exchanges para carteiras privadas.',
    orderFlow: 'bullish',
    volumeProfile: 'Forte suporte gerado na média de mercado dos ETFs em 67500.',
    institutionalParticipation: 'alta'
  },
  catalystAnalysis: {
    score: 80,
    summary: 'Discussões regulatórias sobre novos produtos baseados em outros criptoativos aumentam o apetite de risco.',
    upcomingEvents: ['Fechamento semanal de opções', 'Discurso de reguladores sobre custódia digital'],
    newsSentiment: 'positivo'
  },
  riskAnalysis: {
    score: 75,
    summary: 'Risco de liquidação em cascata no mercado de derivativos por alta alavancagem de varejo.',
    volatilityRisk: 'altíssima',
    liquidityRisk: 'baixa',
    regulatoryRisk: 'moderada'
  },
  aiSummary: 'Bitcoin apresenta robustez técnica extrema aliada à alta institucional e acúmulo fora de exchanges. Risco reside em volatilidade provocada por liquidações no mercado alavancado de futuros.',
  warnings: ['RSI diário acima de 70 indica leve sobrecompra. Evitar alavancagem excessiva na entrada de topo.']
});
