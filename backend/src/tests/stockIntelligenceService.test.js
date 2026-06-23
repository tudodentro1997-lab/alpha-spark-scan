import test from 'node:test';
import assert from 'node:assert';
import { analyzeStock } from '../services/analysis/stockIntelligenceService.js';
import { analyzeMarketAsset } from '../services/analysis/marketIntelligenceService.js';

test('Stock Intelligence Service - Integração com Fontes Reais e Fallbacks', async (t) => {

  await t.test('Deve retornar dados reais com sucesso completo quando a API do Yahoo responder perfeitamente', async () => {
    // 1. Mock da Exchange/Yahoo Finance retornando dados completos de Stock (AAPL)
    const mockExchange = {
      normalizeSymbol: (sym) => sym,
      fetchTicker: async (sym, ex, type) => {
        return {
          symbol: 'AAPL',
          last: 185.50,
          percentage: 1.25,
          volume: 50000000,
          info: {
            longName: 'Apple Inc.',
            epsTrailingTwelveMonths: 6.13,
            bookValue: 4.85,
            sharesOutstanding: 15600000000,
            marketCap: 2890000000000,
            trailingAnnualDividendYield: 0.0052,
            trailingAnnualDividendRate: 0.96,
            payoutRatio: 0.154,
            trailingPE: 30.2,
            priceToBook: 38.2,
            enterpriseToEbitda: 22.5,
            sector: 'Technology',
            industry: 'Consumer Electronics',
            regularMarketVolume: 50000000
          }
        };
      },
      fetchOHLCV: async (sym, tf, limit) => {
        const candles = [];
        let price = 175.00;
        for (let i = 0; i < 100; i++) {
          price += 0.10;
          candles.push({
            time: Date.now() - (100 - i) * 86400000,
            open: price - 0.05,
            high: price + 0.15,
            low: price - 0.10,
            close: price,
            volume: 1000000
          });
        }
        return candles;
      }
    };

    // 2. Executar a análise de Stock passando o mock
    const result = await analyzeStock('AAPL', {
      exchangeService: mockExchange
    });

    // 3. Asserções do contrato de Stock
    assert.strictEqual(result.symbol, 'AAPL');
    assert.strictEqual(result.marketType, 'stock');
    assert.strictEqual(result.isMock, false);
    assert.strictEqual(result.source, 'dados_tempo_real');
    assert.strictEqual(result.confidenceLevel, 'high');
    assert.strictEqual(result.warnings.length, 0);

    // Validações do bloco técnico
    assert.ok(result.technicalAnalysis);
    assert.strictEqual(result.technicalAnalysis.trend, 'bullish'); // RSI alto acima de 70 devido a alta uniforme no mock
    assert.strictEqual(result.technicalAnalysis.indicators.price, 185.50);
    assert.strictEqual(result.technicalAnalysis.indicators.rsi > 0, true);
    assert.strictEqual(result.technicalAnalysis.supportResistance.length, 3);
    assert.ok(result.technicalAnalysis.summary.includes('Ativo opera acima das médias móveis rápidas'));

    // Validações do bloco fundamentalista
    assert.ok(result.fundamentalAnalysis);
    assert.strictEqual(result.fundamentalAnalysis.score > 50, true);
    assert.ok(result.fundamentalAnalysis.summary.includes('Perfil fundamental de Apple Inc.'));
    assert.strictEqual(result.fundamentalAnalysis.metrics.lpa, '6.13');
    assert.strictEqual(result.fundamentalAnalysis.metrics.vpa, '4.85');

    // Validações de dividendos
    assert.ok(result.dividendAnalysis);
    assert.strictEqual(result.dividendAnalysis.dividendYield, '0.52%');
    assert.strictEqual(result.dividendAnalysis.payoutRatio, '15.4%');
    assert.strictEqual(result.dividendAnalysis.metrics.dividendRate, '$0.96');

    // Validações de valuation
    assert.ok(result.valuationAnalysis);
    assert.strictEqual(result.valuationAnalysis.peRatio, 30.2);
    assert.strictEqual(result.valuationAnalysis.pbRatio, 38.2);
    assert.strictEqual(result.valuationAnalysis.evToEbitda, 22.5);

    // Validações de macro/setor
    assert.ok(result.macroSectorAnalysis);
    assert.strictEqual(result.macroSectorAnalysis.sector, 'Technology');
    assert.strictEqual(result.macroSectorAnalysis.macroImpact, 'positivo');

    // Validações de fluxo
    assert.ok(result.flowAnalysis);
    assert.strictEqual(result.flowAnalysis.orderFlow, 'bullish');
    assert.strictEqual(result.flowAnalysis.institutionalParticipation, 'alta');

    // Validações de catalisadores
    assert.ok(result.catalystAnalysis);
    assert.strictEqual(result.catalystAnalysis.newsSentiment, 'positivo');
  });

  await t.test('Deve fazer fallback resiliente para mock total quando as chamadas de API falharem', async () => {
    // 1. Mock da Exchange lançando erro
    const mockExchangeFail = {
      normalizeSymbol: (sym) => sym,
      fetchTicker: async () => { throw new Error('Timeout'); },
      fetchOHLCV: async () => { throw new Error('Network Error'); }
    };

    // 2. Executar análise para AAPL
    const result = await analyzeStock('AAPL', {
      exchangeService: mockExchangeFail
    });

    // 3. Asserções de Fallback Mock Completo
    assert.strictEqual(result.symbol, 'AAPL');
    assert.strictEqual(result.isMock, true);
    assert.strictEqual(result.source, 'mock_desenvolvimento');
    assert.strictEqual(result.technicalAnalysis.score, 85); // Do mock clássico de AAPL
    assert.ok(result.warnings.some(w => w.includes('DADOS SIMULADOS')));
  });

  await t.test('Deve fazer fallback parcial em dados parciais e rebaixar a confiança', async () => {
    // 1. Mock da Exchange: Ticker funciona mas candles falham
    const mockExchangePartial = {
      normalizeSymbol: (sym) => sym,
      fetchTicker: async () => {
        return {
          symbol: 'AAPL',
          last: 180.00,
          percentage: 2.50,
          info: {
            longName: 'Apple Inc.',
            epsTrailingTwelveMonths: 6.00
          }
        };
      },
      fetchOHLCV: async () => {
        return []; // Falhou em obter candles
      }
    };

    // 2. Executar análise para AAPL
    const result = await analyzeStock('AAPL', {
      exchangeService: mockExchangePartial
    });

    // 3. Asserções de Fallback Parcial
    assert.strictEqual(result.symbol, 'AAPL');
    assert.strictEqual(result.isMock, false);
    assert.strictEqual(result.source, 'dados_tempo_real');
    assert.strictEqual(result.confidenceLevel, 'medium'); // Reduzido pois faltam candles
    assert.ok(result.warnings.some(w => w.includes('Dados de ações limitados')));
    
    // Bloco técnico baseado apenas no ticker (trend derivado de variação diária > 2.0%)
    assert.strictEqual(result.technicalAnalysis.trend, 'bullish_weak');
    assert.strictEqual(result.technicalAnalysis.score, 65);
    assert.strictEqual(result.technicalAnalysis.indicators.price, 180.00);
  });

  await t.test('Deve omitir dividendos ou valuation (retornando dados indisponíveis) caso estes múltiplos estejam zerados ou nulos no quote', async () => {
    // 1. Mock da Exchange retornando dados de ações sem dividendos e sem múltiplos de valuation
    const mockExchangeZeroMetrics = {
      normalizeSymbol: (sym) => sym,
      fetchTicker: async (sym, ex, type) => {
        return {
          symbol: 'ZERO',
          last: 10.00,
          percentage: 0.0,
          info: {
            longName: 'Zero Corporation',
            // Sem EPS/lucro
            epsTrailingTwelveMonths: null,
            bookValue: null,
            // Sem dividendos
            trailingAnnualDividendYield: 0,
            trailingAnnualDividendRate: null,
            payoutRatio: 0,
            // Sem valuation múltiplos
            trailingPE: null,
            priceToBook: null
          }
        };
      },
      fetchOHLCV: async (sym, tf, limit) => {
        return [{ time: Date.now(), open: 10, high: 10, low: 10, close: 10, volume: 100 }];
      }
    };

    // 2. Executar análise
    const result = await analyzeStock('ZERO', {
      exchangeService: mockExchangeZeroMetrics
    });

    // 3. Asserções
    assert.strictEqual(result.symbol, 'ZERO');
    assert.strictEqual(result.dividendAnalysis, 'dados indisponíveis');
    assert.strictEqual(result.valuationAnalysis, 'dados indisponíveis');
    assert.strictEqual(result.fundamentalAnalysis.metrics, 'dados indisponíveis');
  });

  await t.test('Deve garantir que dividendos e valuation tradicionais estão inclusos em applicableBlocks para Stock no orquestrador final', async () => {
    // 1. Mock completo da Exchange
    const mockExchange = {
      normalizeSymbol: (sym) => sym,
      fetchTicker: async () => ({
        last: 100,
        percentage: 0.5,
        info: {
          longName: 'Test Inc',
          trailingAnnualDividendYield: 0.02,
          trailingPE: 12
        }
      }),
      fetchOHLCV: async () => [{ time: Date.now(), open: 99, high: 101, low: 98, close: 100, volume: 1000 }]
    };

    // 2. Executar via fachada principal do Market Intelligence Engine (analyzeMarketAsset)
    const finalResult = await analyzeMarketAsset('TEST', 'stock', {
      exchangeService: mockExchange
    });

    // 3. Asserções
    assert.strictEqual(finalResult.symbol, 'TEST');
    assert.strictEqual(finalResult.marketType, 'stock');
    assert.ok(finalResult.dividendAnalysis);
    assert.ok(finalResult.valuationAnalysis);
    assert.ok(finalResult.applicableBlocks);
    assert.strictEqual(finalResult.applicableBlocks.includes('dividendAnalysis'), true);
    assert.strictEqual(finalResult.applicableBlocks.includes('valuationAnalysis'), true);
  });
});
