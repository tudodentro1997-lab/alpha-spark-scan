import test from 'node:test';
import assert from 'node:assert';
import { analyzeCommodity, getCommodityDetails } from '../services/analysis/commodityIntelligenceService.js';
import { analyzeMarketAsset } from '../services/analysis/marketIntelligenceService.js';

test('Commodity Intelligence Service - Integração com Fontes Reais e Fallbacks', async (t) => {

  await t.test('Deve extrair detalhes e categorias corretas usando getCommodityDetails', () => {
    assert.deepStrictEqual(getCommodityDetails('GOLD'), {
      name: 'Ouro Futuros',
      sector: 'Metais Preciosos / Refúgio Financeiro',
      type: 'metal',
      id: 'GC=F'
    });
    assert.deepStrictEqual(getCommodityDetails('OIL'), {
      name: 'Petróleo Bruto WTI Futuros',
      sector: 'Mercadorias / Energia & Petróleo',
      type: 'energy',
      id: 'CL=F'
    });
    assert.deepStrictEqual(getCommodityDetails('BRENT'), {
      name: 'Petróleo Brent Futuros',
      sector: 'Mercadorias / Energia & Petróleo',
      type: 'energy',
      id: 'BZ=F'
    });
    assert.deepStrictEqual(getCommodityDetails('UNKNOWN'), {
      name: 'UNKNOWN',
      sector: 'Mercadorias / Commodities Globais',
      type: 'generic',
      id: 'UNKNOWN'
    });
  });

  await t.test('Deve retornar dados reais com sucesso completo quando a API do Yahoo responder perfeitamente para GOLD', async () => {
    // 1. Mock da Exchange/Yahoo Finance
    const mockExchange = {
      normalizeSymbol: (sym) => sym,
      fetchTicker: async (sym, ex, type) => {
        return {
          symbol: 'GOLD',
          last: 2320.50,
          percentage: 1.25,
          volume: 150000,
          bid: 2320.00,
          ask: 2321.00
        };
      },
      fetchOHLCV: async (sym, tf, limit) => {
        const candles = [];
        let price = 2300;
        for (let i = 0; i < 100; i++) {
          price += 0.2;
          candles.push({
            time: Date.now() - (100 - i) * 60000,
            open: price - 0.1,
            high: price + 0.3,
            low: price - 0.2,
            close: price,
            volume: 1500
          });
        }
        return candles;
      }
    };

    // 2. Executar a análise
    const result = await analyzeCommodity('GOLD', {
      exchangeService: mockExchange
    });

    // 3. Asserções do contrato de commodities
    assert.strictEqual(result.symbol, 'GOLD');
    assert.strictEqual(result.marketType, 'commodity');
    assert.strictEqual(result.isMock, false);
    assert.strictEqual(result.source, 'dados_tempo_real');
    assert.strictEqual(result.confidenceLevel, 'high');
    assert.strictEqual(result.warnings.length, 0);

    // Validações do bloco técnico
    assert.ok(result.technicalAnalysis);
    assert.strictEqual(result.technicalAnalysis.trend, 'bullish');
    assert.strictEqual(result.technicalAnalysis.indicators.price, 2320.50);
    assert.strictEqual(result.technicalAnalysis.indicators.rsi > 0, true);
    assert.strictEqual(result.technicalAnalysis.supportResistance.length, 3);

    // Validações do bloco macro e correlações
    assert.ok(result.macroSectorAnalysis);
    assert.strictEqual(result.macroSectorAnalysis.score, 70); // bullish ajusta score para 70
    assert.ok(result.macroSectorAnalysis.summary.includes('correlação inversa clássica com a variação do índice do dólar (DXY)'));
    assert.ok(result.macroSectorAnalysis.summary.includes('Metais preciosos sob impacto de tensões geopolíticas'));

    // Validações de fluxo
    assert.ok(result.flowAnalysis);
    assert.strictEqual(result.flowAnalysis.orderFlow, 'bullish');
    assert.strictEqual(result.flowAnalysis.institutionalParticipation, 'alta');

    // Validações de catalisadores
    assert.ok(result.catalystAnalysis);
    assert.strictEqual(result.catalystAnalysis.newsSentiment, 'positivo');
    assert.ok(result.catalystAnalysis.upcomingEvents.some(e => e.includes('CFTC')));
  });

  await t.test('Deve fazer fallback resiliente para mock total quando as chamadas de API falharem', async () => {
    // 1. Mock da Exchange lançando erro
    const mockExchangeFail = {
      normalizeSymbol: (sym) => sym,
      fetchTicker: async () => { throw new Error('Timeout'); },
      fetchOHLCV: async () => { throw new Error('Network Error'); }
    };

    // 2. Executar análise para GOLD
    const result = await analyzeCommodity('GOLD', {
      exchangeService: mockExchangeFail
    });

    // 3. Asserções
    assert.strictEqual(result.symbol, 'GOLD');
    assert.strictEqual(result.isMock, true);
    assert.strictEqual(result.source, 'mock_desenvolvimento');
    assert.strictEqual(result.technicalAnalysis.score, 80); // Do mock clássico de GOLD
    assert.ok(result.warnings.some(w => w.includes('DADOS SIMULADOS')));
  });

  await t.test('Deve fazer fallback parcial em dados parciais e rebaixar a confiança', async () => {
    // 1. Mock da Exchange: Ticker funciona mas candles falham
    const mockExchangePartial = {
      normalizeSymbol: (sym) => sym,
      fetchTicker: async () => {
        return {
          symbol: 'OIL',
          last: 81.20,
          percentage: -1.35,
          volume: 50000,
          bid: 81.18,
          ask: 81.22
        };
      },
      fetchOHLCV: async () => {
        return []; // Falhou em obter candles
      }
    };

    // 2. Executar análise para OIL
    const result = await analyzeCommodity('OIL', {
      exchangeService: mockExchangePartial
    });

    // 3. Asserções
    assert.strictEqual(result.symbol, 'OIL');
    assert.strictEqual(result.isMock, false);
    assert.strictEqual(result.source, 'dados_tempo_real');
    assert.strictEqual(result.confidenceLevel, 'medium'); // Reduzido
    assert.ok(result.warnings.some(w => w.includes('Dados de commodities limitados')));
    
    // Bloco técnico baseado apenas no ticker (trend derivado de variação diária < -1%)
    assert.strictEqual(result.technicalAnalysis.trend, 'bearish_weak');
    assert.strictEqual(result.technicalAnalysis.score, 35);
    assert.strictEqual(result.technicalAnalysis.indicators.price, 81.20);
  });

  await t.test('Deve garantir que dividendos são omitidos na normalização final de Commodities', async () => {
    // 1. Mock completo da Exchange
    const mockExchange = {
      normalizeSymbol: (sym) => sym,
      fetchTicker: async () => ({ last: 80.50, percentage: 0.1, volume: 1000 }),
      fetchOHLCV: async () => [{ time: Date.now(), open: 80.40, high: 80.60, low: 80.30, close: 80.50, volume: 100 }]
    };

    // 2. Executar via fachada principal
    const finalResult = await analyzeMarketAsset('OIL', 'commodity', {
      exchangeService: mockExchange
    });

    // 3. Asserções
    assert.strictEqual(finalResult.symbol, 'OIL');
    assert.strictEqual(finalResult.marketType, 'commodity');
    assert.strictEqual(finalResult.dividendAnalysis, undefined);
    assert.ok(finalResult.applicableBlocks);
    assert.strictEqual(finalResult.applicableBlocks.includes('dividendAnalysis'), false);
  });
});
