import test from 'node:test';
import assert from 'node:assert';
import { analyzeForex, getCurrencies } from '../services/analysis/forexIntelligenceService.js';
import { analyzeMarketAsset } from '../services/analysis/marketIntelligenceService.js';

test('Forex Intelligence Service - Integração com Fontes Reais e Fallbacks', async (t) => {

  await t.test('Deve extrair as moedas base e cotação corretamente usando getCurrencies', () => {
    assert.deepStrictEqual(getCurrencies('EUR/USD'), { base: 'EUR', quote: 'USD' });
    assert.deepStrictEqual(getCurrencies('EURUSD'), { base: 'EUR', quote: 'USD' });
    assert.deepStrictEqual(getCurrencies('USDJPY=X'), { base: 'USD', quote: 'JPY' });
    assert.deepStrictEqual(getCurrencies('gbp/usd'), { base: 'GBP', quote: 'USD' });
    assert.deepStrictEqual(getCurrencies('INVL'), { base: 'BASE', quote: 'QUOTE' });
  });

  await t.test('Deve retornar dados reais com sucesso completo quando a API do Yahoo responder perfeitamente', async () => {
    // 1. Mock da Exchange/Yahoo Finance
    const mockExchange = {
      normalizeSymbol: (sym) => sym,
      fetchTicker: async (sym, ex, type) => {
        return {
          symbol: 'EUR/USD',
          last: 1.08530,
          percentage: 0.45,
          volume: 0,
          bid: 1.08520,
          ask: 1.08540
        };
      },
      fetchOHLCV: async (sym, tf, limit) => {
        const candles = [];
        let price = 1.0700;
        for (let i = 0; i < 100; i++) {
          price += 0.0002;
          candles.push({
            time: Date.now() - (100 - i) * 60000,
            open: price - 0.0001,
            high: price + 0.0002,
            low: price - 0.0002,
            close: price,
            volume: 0
          });
        }
        return candles;
      }
    };

    // 2. Executar a análise de Forex passando o mock
    const result = await analyzeForex('EUR/USD', {
      exchangeService: mockExchange
    });

    // 3. Asserções do contrato Forex
    assert.strictEqual(result.symbol, 'EUR/USD');
    assert.strictEqual(result.marketType, 'forex');
    assert.strictEqual(result.isMock, false);
    assert.strictEqual(result.source, 'dados_tempo_real');
    assert.strictEqual(result.confidenceLevel, 'high');
    assert.strictEqual(result.warnings.length, 0);

    // Validações do bloco técnico
    assert.ok(result.technicalAnalysis);
    assert.strictEqual(result.technicalAnalysis.trend, 'bullish');
    assert.strictEqual(result.technicalAnalysis.indicators.price, 1.08530);
    assert.strictEqual(result.technicalAnalysis.indicators.rsi > 0, true);
    assert.strictEqual(result.technicalAnalysis.supportResistance.length, 3);
    // Deve usar precisão de 5 casas para não-JPY
    assert.strictEqual(result.technicalAnalysis.supportResistance[0].split('.')[1].length, 5);

    // Validações do bloco macro e força relativa
    assert.ok(result.macroSectorAnalysis);
    assert.strictEqual(result.macroSectorAnalysis.score, 65); // bullish ajusta score para 65
    assert.ok(result.macroSectorAnalysis.summary.includes('Força relativa: A moeda base (EUR) demonstra força cambial frente à moeda de cotação (USD)'));
    assert.ok(result.macroSectorAnalysis.summary.includes('Diferencial de juros entre o Fed (dólar) e o BCE (euro)'));

    // Validações de fluxo
    assert.ok(result.flowAnalysis);
    assert.strictEqual(result.flowAnalysis.orderFlow, 'comprador');
    assert.strictEqual(result.flowAnalysis.institutionalParticipation, 'alta');

    // Validações de catalisadores
    assert.ok(result.catalystAnalysis);
    assert.strictEqual(result.catalystAnalysis.newsSentiment, 'positivo');
    assert.ok(result.catalystAnalysis.upcomingEvents.some(e => e.includes('FOMC')));
  });

  await t.test('Deve fazer fallback resiliente para mock total quando as chamadas de API falharem', async () => {
    // 1. Mock da Exchange lançando erro
    const mockExchangeFail = {
      normalizeSymbol: (sym) => sym,
      fetchTicker: async () => { throw new Error('Timeout'); },
      fetchOHLCV: async () => { throw new Error('Network Error'); }
    };

    // 2. Executar análise para EUR/USD
    const result = await analyzeForex('EUR/USD', {
      exchangeService: mockExchangeFail
    });

    // 3. Asserções
    assert.strictEqual(result.symbol, 'EUR/USD');
    assert.strictEqual(result.isMock, true);
    assert.strictEqual(result.source, 'mock_desenvolvimento');
    assert.strictEqual(result.technicalAnalysis.score, 55); // Do mock clássico de EURUSD
    assert.ok(result.warnings.some(w => w.includes('DADOS SIMULADOS')));
  });

  await t.test('Deve fazer fallback parcial em dados parciais e rebaixar a confiança', async () => {
    // 1. Mock da Exchange: Ticker funciona mas candles falham
    const mockExchangePartial = {
      normalizeSymbol: (sym) => sym,
      fetchTicker: async () => {
        return {
          symbol: 'USD/JPY',
          last: 159.24,
          percentage: -0.85,
          volume: 0,
          bid: 159.23,
          ask: 159.25
        };
      },
      fetchOHLCV: async () => {
        return []; // Falhou em obter candles
      }
    };

    // 2. Executar análise para USD/JPY
    const result = await analyzeForex('USD/JPY', {
      exchangeService: mockExchangePartial
    });

    // 3. Asserções
    assert.strictEqual(result.symbol, 'USD/JPY');
    assert.strictEqual(result.isMock, false);
    assert.strictEqual(result.source, 'dados_tempo_real');
    assert.strictEqual(result.confidenceLevel, 'medium'); // Reduzido
    assert.ok(result.warnings.some(w => w.includes('Dados cambiais limitados')));
    
    // Bloco técnico baseado apenas no ticker (trend derivado de variação diária < -0.3%)
    assert.strictEqual(result.technicalAnalysis.trend, 'bearish_weak');
    assert.strictEqual(result.technicalAnalysis.score, 35);
    assert.strictEqual(result.technicalAnalysis.indicators.price, 159.24);

    // Deve usar precisão de 3 casas decimais para JPY nos suportes herdados do fallback
    assert.ok(result.technicalAnalysis.supportResistance);

    // Bloco macro deve conter a força relativa do JPY (cotação)
    assert.ok(result.macroSectorAnalysis.summary.includes('Força relativa: A moeda de cotação (JPY) demonstra força cambial frente à moeda base (USD)'));
    assert.ok(result.macroSectorAnalysis.summary.includes('Carry trade histórico'));
  });

  await t.test('Deve garantir que dividendos e valuation são omitidos na normalização final de Forex', async () => {
    // 1. Mock completo da Exchange
    const mockExchange = {
      normalizeSymbol: (sym) => sym,
      fetchTicker: async () => ({ last: 1.0850, percentage: 0.1, volume: 0 }),
      fetchOHLCV: async () => [{ time: Date.now(), open: 1.0840, high: 1.0860, low: 1.0830, close: 1.0850, volume: 0 }]
    };

    // 2. Executar via fachada principal do Market Intelligence Engine (analyzeMarketAsset)
    const finalResult = await analyzeMarketAsset('EUR/USD', 'forex', {
      exchangeService: mockExchange
    });

    // 3. Asserções
    assert.strictEqual(finalResult.symbol, 'EUR/USD');
    assert.strictEqual(finalResult.marketType, 'forex');
    assert.strictEqual(finalResult.dividendAnalysis, undefined);
    assert.strictEqual(finalResult.valuationAnalysis, undefined);
    assert.ok(finalResult.applicableBlocks);
    assert.strictEqual(finalResult.applicableBlocks.includes('dividendAnalysis'), false);
    assert.strictEqual(finalResult.applicableBlocks.includes('valuationAnalysis'), false);
  });
});
