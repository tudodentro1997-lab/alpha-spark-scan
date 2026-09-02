/**
 * Tests for Market Intelligence Engine (ESM Version)
 */

import test from 'node:test';
import assert from 'node:assert';
import { 
  validateAndFormatAnalysis,
  getMarketWeights,
  calculateFinalScore,
  getVisibleAnalysisBlocks,
  mockStockResponse,
  mockForexResponse,
  mockCommodityResponse,
  mockCryptoResponse
} from '../services/analysis/marketIntelligenceEngine.js';

test('Market Intelligence Engine - Validações do Contrato de Análise', async (t) => {

  await t.test('Deve retornar os pesos de mercado corretos via getMarketWeights', () => {
    const stockWeights = getMarketWeights('stock');
    assert.strictEqual(stockWeights.technical, 25);
    assert.strictEqual(stockWeights.fundamentals, 20);
    assert.strictEqual(stockWeights.valuation, 20);

    const cryptoWeights = getMarketWeights('crypto');
    assert.strictEqual(cryptoWeights.technical, 30);
    assert.strictEqual(cryptoWeights.flow, 25);
    assert.strictEqual(cryptoWeights.risk, 10);
  });

  await t.test('Deve calcular o score ponderado correto e normalizar se blocos opcionais estiverem ausentes', () => {
    // Caso Crypto: todos os blocos presentes
    // technical (30): 80, flow (25): 90, fundamentalsTokenomics (20): 70, catalysts (15): 85, risk (10): 60
    // Soma ponderada: 80*30 + 90*25 + 70*20 + 85*15 + 60*10 = 2400 + 2250 + 1400 + 1275 + 600 = 7925
    // Divisor pesos: 100
    // Score final esperado: Math.round(7925 / 100) = 79
    const cryptoScores = {
      technical: 80,
      flow: 90,
      fundamentalsTokenomics: 70,
      catalysts: 85,
      risk: 60
    };
    const score = calculateFinalScore('crypto', cryptoScores);
    assert.strictEqual(score, 79);

    // Caso Crypto: com alguns blocos opcionais ausentes
    // technical (30): 80, flow (25): 90
    // Soma ponderada: 80*30 + 90*25 = 2400 + 2250 = 4650
    // Divisor pesos: 30 + 25 = 55
    // Score esperado: Math.round(4650 / 55) = 85
    const cryptoScoresPartial = {
      technical: 80,
      flow: 90,
      fundamentalsTokenomics: null,
      catalysts: undefined
    };
    const scorePartial = calculateFinalScore('crypto', cryptoScoresPartial);
    assert.strictEqual(scorePartial, 85);
  });

  await t.test('Deve retornar null no score se faltar algum dado mínimo obrigatório', () => {
    // Caso Stock: requer technical e fundamentals
    const stockScoresMissingTechnical = {
      fundamentals: 90,
      valuation: 80
    };
    const scoreStock = calculateFinalScore('stock', stockScoresMissingTechnical);
    assert.strictEqual(scoreStock, null);

    // Caso Forex: requer technical e macro
    const forexScoresMissingMacro = {
      technical: 75,
      flow: 80
    };
    const scoreForex = calculateFinalScore('forex', forexScoresMissingMacro);
    assert.strictEqual(scoreForex, null);
  });

  await t.test('Deve atenuar o confidenceLevel se houver dados opcionais permitidos ausentes', () => {
    // Caso Stock:AAPL mock possui todos os blocos, então a confiança deve se manter high
    assert.strictEqual(mockStockResponse.confidenceLevel, 'high');
    assert.strictEqual(mockStockResponse.finalScore, 80); // 85*25 + 90*20 + 72*20 + 75*15 + 70*10 + 80*10 = 7990/100 -> 80

    // Se fornecermos dados de Stock com valuation indisponível, deve diminuir a confiança de high para medium
    const rawData = {
      symbol: 'MSFT',
      marketType: 'stock',
      finalBias: 'bullish',
      confidenceLevel: 'high',
      technicalAnalysis: { score: 80, summary: 'Tendência alta' },
      fundamentalAnalysis: { score: 85, summary: 'Sólido' },
      macroSectorAnalysis: { score: 70, summary: 'Crescimento tech' },
      flowAnalysis: { score: 65, summary: 'Acúmulo' },
      catalystAnalysis: { score: 75, summary: 'Novidades de produtos' },
      valuationAnalysis: 'dados indisponíveis', // Ausente
      riskAnalysis: { summary: 'Baixo' },
      aiSummary: 'Microsoft sólida.'
    };

    const result = validateAndFormatAnalysis(rawData);
    assert.strictEqual(result.confidenceLevel, 'medium'); // Reduziu 1 degrau (high -> medium)
    assert.ok(result.unavailableData.includes('valuationAnalysis'));
  });

  await t.test('Deve forçar confidenceLevel para low se faltar dados mínimos', () => {
    const rawData = {
      symbol: 'SOL/USDT',
      marketType: 'crypto',
      finalBias: 'bullish',
      confidenceLevel: 'high',
      technicalAnalysis: 'dados indisponíveis', // Mandatório para crypto
      flowAnalysis: { score: 85, summary: 'Compra' }
    };

    const result = validateAndFormatAnalysis(rawData);
    assert.strictEqual(result.finalScore, null); // Score bloqueado
    assert.strictEqual(result.confidenceLevel, 'low'); // Forçado para low
    assert.ok(result.unavailableData.includes('technicalAnalysis'));
  });

  await t.test('Deve validar com sucesso a análise de ações (stock) mantendo dividendos e valuation nos testes de compatibilidade', () => {
    const rawData = {
      symbol: 'PETR4',
      marketType: 'stock',
      finalBias: 'bullish',
      confidenceLevel: 'high',
      technicalAnalysis: { score: 78, summary: 'Suporte em 34.00' },
      fundamentalAnalysis: { score: 80, summary: 'Bom fluxo de caixa' },
      dividendAnalysis: { dividendYield: '8%' },
      macroSectorAnalysis: { score: 75, summary: 'Setor de energia aquecido' },
      flowAnalysis: { score: 70, summary: 'Institucional comprando' },
      catalystAnalysis: { score: 85, summary: 'Preço do petróleo subindo' },
      valuationAnalysis: { score: 80, peRatio: 4.5 },
      riskAnalysis: { summary: 'Risco de volatilidade cambial' },
      aiSummary: 'Ações da Petrobras com perspectiva positiva.',
      warnings: ['Risco de oscilação do barril de Brent.']
    };

    const result = validateAndFormatAnalysis(rawData);

    assert.strictEqual(result.symbol, 'PETR4');
    assert.strictEqual(result.marketType, 'stock');
    assert.strictEqual(result.confidenceLevel, 'high');
    assert.deepStrictEqual(result.dividendAnalysis, { dividendYield: '8%' });
    assert.deepStrictEqual(result.valuationAnalysis, { score: 80, peRatio: 4.5 });
    assert.strictEqual(result.unavailableData.length, 0);
    assert.strictEqual(result.scoreType, 'TRADITIONAL_RESEARCH_SCORE');
    assert.strictEqual(result.executionVenue, 'analysis_only');
    assert.strictEqual(result.operationalCapability, 'ANALYSIS_ONLY');
    assert.strictEqual(result.isExecutable, false);
    assert.ok(result.analysisDepth.availableBlocks.includes('technical'));
  });

  await t.test('Deve omitir dividendos e valuation para Forex na formatação', () => {
    const rawData = {
      symbol: 'GBP/USD',
      marketType: 'forex',
      finalBias: 'neutral',
      confidenceLevel: 'medium',
      technicalAnalysis: { score: 50, summary: 'Lateralizado' },
      fundamentalAnalysis: {}, 
      dividendAnalysis: { dividendYield: '2%' }, 
      macroSectorAnalysis: { score: 60, summary: 'Decisão do BoE' },
      flowAnalysis: { score: 55, summary: 'Equilibrado' },
      catalystAnalysis: { score: 50, summary: 'Notícias da Libra' },
      valuationAnalysis: { score: 40, peRatio: 12 }, 
      riskAnalysis: { summary: 'Baixo risco de cauda' },
      aiSummary: 'Par GBP/USD neutro.'
    };

    const result = validateAndFormatAnalysis(rawData);

    assert.strictEqual(result.marketType, 'forex');
    assert.strictEqual(result.dividendAnalysis, undefined);
    assert.strictEqual(result.valuationAnalysis, undefined);
    assert.strictEqual(result.fundamentalAnalysis, 'dados indisponíveis');
  });

  await t.test('Deve verificar que os mocks fornecidos cumprem as regras de contrato na nova versão', () => {
    // Mock Stock (AAPL)
    assert.strictEqual(mockStockResponse.symbol, 'AAPL');
    assert.strictEqual(mockStockResponse.marketType, 'stock');
    assert.ok(mockStockResponse.dividendAnalysis);
    assert.ok(mockStockResponse.valuationAnalysis);
    
    // Mock Forex (EUR/USD)
    assert.strictEqual(mockForexResponse.symbol, 'EUR/USD');
    assert.strictEqual(mockForexResponse.marketType, 'forex');
    assert.strictEqual(mockForexResponse.dividendAnalysis, undefined);
    assert.strictEqual(mockForexResponse.valuationAnalysis, undefined);

    // Mock Commodity (GOLD)
    assert.strictEqual(mockCommodityResponse.symbol, 'GOLD');
    assert.strictEqual(mockCommodityResponse.marketType, 'commodity');
    assert.strictEqual(mockCommodityResponse.dividendAnalysis, undefined);
    assert.strictEqual(mockCommodityResponse.valuationAnalysis, undefined);

    // Mock Crypto (BTC/USDT)
    assert.strictEqual(mockCryptoResponse.symbol, 'BTC/USDT');
    assert.strictEqual(mockCryptoResponse.marketType, 'crypto');
    assert.strictEqual(mockCryptoResponse.dividendAnalysis, undefined);
    assert.strictEqual(mockCryptoResponse.valuationAnalysis, undefined);
  });

  await t.test('Deve conter os blocos aplicáveis corretos no applicableBlocks de acordo com o mercado', () => {
    // 1. Teste isolado da função getVisibleAnalysisBlocks
    assert.deepStrictEqual(getVisibleAnalysisBlocks('stock'), [
      'aiSummary', 'finalScore', 'finalBias', 'technicalAnalysis', 'fundamentalAnalysis',
      'dividendAnalysis', 'macroSectorAnalysis', 'flowAnalysis', 'catalystAnalysis',
      'valuationAnalysis', 'riskAnalysis'
    ]);
    assert.deepStrictEqual(getVisibleAnalysisBlocks('forex'), [
      'aiSummary', 'finalScore', 'finalBias', 'technicalAnalysis',
      'macroSectorAnalysis', 'flowAnalysis', 'catalystAnalysis', 'riskAnalysis'
    ]);
    assert.deepStrictEqual(getVisibleAnalysisBlocks('commodity'), [
      'aiSummary', 'finalScore', 'finalBias', 'technicalAnalysis',
      'macroSectorAnalysis', 'flowAnalysis', 'catalystAnalysis', 'riskAnalysis'
    ]);
    assert.deepStrictEqual(getVisibleAnalysisBlocks('crypto'), [
      'aiSummary', 'finalScore', 'finalBias', 'technicalAnalysis',
      'fundamentalAnalysis', 'flowAnalysis', 'catalystAnalysis', 'riskAnalysis'
    ]);
    assert.deepStrictEqual(getVisibleAnalysisBlocks('unknown'), []);

    // 2. Teste do campo aplicável nos mocks gerados e validados pelo motor
    assert.deepStrictEqual(mockStockResponse.applicableBlocks, getVisibleAnalysisBlocks('stock'));
    assert.deepStrictEqual(mockForexResponse.applicableBlocks, getVisibleAnalysisBlocks('forex'));
    assert.deepStrictEqual(mockCommodityResponse.applicableBlocks, getVisibleAnalysisBlocks('commodity'));
    assert.deepStrictEqual(mockCryptoResponse.applicableBlocks, getVisibleAnalysisBlocks('crypto'));
  });

  await t.test('Deve sanitizar recomendações de trading e remover prefixos [MOCK]', () => {
    const rawData = {
      symbol: 'AAPL',
      marketType: 'stock',
      technicalAnalysis: { score: 85, summary: '[MOCK] Recomenda-se comprar acima de 180.00' },
      fundamentalAnalysis: { score: 90, summary: 'Recomendamos comprar devido aos lucros.' }
    };
    const result = validateAndFormatAnalysis(rawData);
    assert.ok(!result.aiSummary.includes('[MOCK]'));
    assert.ok(!result.aiSummary.includes('Recomenda-se comprar'));
    assert.ok(!result.aiSummary.includes('Recomendamos comprar'));
    assert.ok(result.aiSummary.includes('possível oportunidade técnica/viés comprador'));
  });

  await t.test('Deve incluir aviso de confiança baixa no início do aiSummary quando o confidenceLevel for low', () => {
    const rawData = {
      symbol: 'AAPL',
      marketType: 'stock',
      technicalAnalysis: { score: 85, summary: 'Tendência de alta' },
      // Falta fundamentalAnalysis (mandatório) -> força confidenceLevel para low
      fundamentalAnalysis: 'dados indisponíveis'
    };
    const result = validateAndFormatAnalysis(rawData);
    assert.strictEqual(result.confidenceLevel, 'low');
    assert.ok(result.aiSummary.startsWith('Atenção: A análise para este ativo está limitada devido à insuficiência ou ausência de dados disponíveis no momento.'));
  });

  await t.test('Deve incluir aviso de risco padrão no final do aiSummary para qualquer análise', () => {
    const rawData = {
      symbol: 'AAPL',
      marketType: 'stock',
      technicalAnalysis: { score: 85, summary: 'Tendência de alta' },
      fundamentalAnalysis: { score: 90, summary: 'Balanço sólido' }
    };
    const result = validateAndFormatAnalysis(rawData);
    assert.ok(result.aiSummary.includes('Aviso de Risco: Esta análise possui caráter exclusivamente informativo e de simulação'));
  });

  await t.test('Deve estruturar o resumo dinâmico especificamente por mercado (Stock, Forex, Commodity, Crypto)', () => {
    // 1. Stock (AAPL mock)
    assert.ok(mockStockResponse.aiSummary.includes('fundamentos'));
    assert.ok(mockStockResponse.aiSummary.includes('valuation'));
    assert.ok(mockStockResponse.aiSummary.includes('dividendos'));
    assert.ok(mockStockResponse.aiSummary.includes('setor e macroeconomia'));
    assert.ok(mockStockResponse.aiSummary.includes('catalisadores'));
    assert.ok(mockStockResponse.aiSummary.includes('risco'));
    assert.ok(mockStockResponse.aiSummary.includes('cenário técnico'));

    // 2. Forex (EUR/USD mock)
    assert.ok(mockForexResponse.aiSummary.includes('força relativa das moedas, taxas de juros, inflação e políticas de banco central'));
    assert.ok(mockForexResponse.aiSummary.includes('eventos macro'));
    assert.ok(mockForexResponse.aiSummary.includes('cenário técnico'));
    assert.ok(!mockForexResponse.aiSummary.includes('valuation'));

    // 3. Commodity (GOLD mock)
    assert.ok(mockCommodityResponse.aiSummary.includes('oferta e demanda global e sua correlação com o dólar e taxas de juros'));
    assert.ok(mockCommodityResponse.aiSummary.includes('estoques e eventos globais'));
    assert.ok(mockCommodityResponse.aiSummary.includes('cenário técnico'));
    assert.ok(!mockCommodityResponse.aiSummary.includes('dividendos'));

    // 4. Crypto (BTC/USDT mock)
    assert.ok(mockCryptoResponse.aiSummary.includes('tendência técnica'));
    assert.ok(mockCryptoResponse.aiSummary.includes('volume/fluxo'));
    assert.ok(mockCryptoResponse.aiSummary.includes('tokenomics e fundamentos'));
    assert.ok(mockCryptoResponse.aiSummary.includes('catalisadores'));
    assert.ok(mockCryptoResponse.aiSummary.includes('riscos'));
  });

  await t.test('Deve retornar erro controlado se o marketType for inválido', () => {
    const rawData = {
      symbol: 'AAPL',
      marketType: 'invalid_type',
      technicalAnalysis: { score: 85, summary: 'Tendência alta' }
    };
    assert.throws(() => {
      validateAndFormatAnalysis(rawData);
    }, /Tipo de mercado inválido: invalid_type/);
  });
});
