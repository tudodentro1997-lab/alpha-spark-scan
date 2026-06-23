import test from 'node:test';
import assert from 'node:assert';
import { analyzeCrypto, getBaseSymbol } from '../services/analysis/cryptoIntelligenceService.js';

test('Crypto Intelligence Service - Integração com Fontes Reais e Fallbacks', async (t) => {

  await t.test('Deve extrair a moeda base de forma limpa usando getBaseSymbol', () => {
    assert.strictEqual(getBaseSymbol('BTC/USDT'), 'BTC');
    assert.strictEqual(getBaseSymbol('BTCUSDT'), 'BTC');
    assert.strictEqual(getBaseSymbol('BTC/USDT:USDT'), 'BTC');
    assert.strictEqual(getBaseSymbol('SOLUSDC'), 'SOL');
    assert.strictEqual(getBaseSymbol('ETH/DAI'), 'ETH');
    assert.strictEqual(getBaseSymbol('ada'), 'ADA');
    assert.strictEqual(getBaseSymbol('LINK'), 'LINK');
  });

  await t.test('Deve retornar dados reais com sucesso completo quando as APIs responderem perfeitamente', async () => {
    // 1. Configurar Mocks das APIs de Exchange e Fundamentos injetados locais
    const mockExchange = {
      initExchange: async () => true,
      normalizeSymbol: (sym) => sym,
      fetchTicker: async (sym, ex, type) => {
        return {
          symbol: 'BTC/USDT',
          last: 68250.00,
          percentage: 4.25,
          quoteVolume: 300000000000,
          bid: 68249.00,
          ask: 68251.00
        };
      },
      fetchOHLCV: async (sym, tf, limit) => {
        const candles = [];
        let price = 67000;
        for (let i = 0; i < 100; i++) {
          price += 15;
          candles.push({
            time: Date.now() - (100 - i) * 60000,
            open: price - 5,
            high: price + 10,
            low: price - 10,
            close: price,
            volume: 120
          });
        }
        return candles;
      }
    };

    const mockFundamental = {
      analyze: async (query, options) => {
        return {
          score: 82,
          descricao: 'Bitcoin é uma moeda digital descentralizada sem banco central.',
          setor: ['L1', 'Payment'],
          change24h: 4.2,
          tokenomics: {
            circulatingSupply: 19700000,
            totalSupply: 21000000,
            marketCap: 1350000000000,
            volume24h: 28000000000
          },
          fundamentalV2: {
            verdict: {
              summary: 'Bitcoin mantém dominância absoluta e adoção contínua.'
            }
          },
          securityAudit: {
            isScam: false,
            warningFlags: []
          },
          unlockData: {
            upcomingUnlock: null
          }
        };
      }
    };

    // 2. Executar a análise de cripto passando os mocks via options
    const result = await analyzeCrypto('BTC/USDT', {
      exchangeService: mockExchange,
      fundamentalService: mockFundamental
    });

    // 3. Asserções do contrato unificado
    assert.strictEqual(result.symbol, 'BTC/USDT');
    assert.strictEqual(result.marketType, 'crypto');
    assert.strictEqual(result.isMock, false);
    assert.strictEqual(result.source, 'dados_tempo_real');
    assert.strictEqual(result.confidenceLevel, 'high');
    assert.strictEqual(result.warnings.length, 0);

    // Validações do bloco técnico
    assert.ok(result.technicalAnalysis);
    assert.strictEqual(result.technicalAnalysis.trend, 'bullish');
    assert.strictEqual(result.technicalAnalysis.indicators.price, 68250);
    assert.strictEqual(result.technicalAnalysis.indicators.rsi > 0, true);
    assert.strictEqual(result.technicalAnalysis.supportResistance.length, 3);

    // Validações do bloco fundamental
    assert.ok(result.fundamentalAnalysis);
    assert.strictEqual(result.fundamentalAnalysis.score, 82);
    assert.ok(result.fundamentalAnalysis.summary.includes('descentralizada'));

    // Validações do bloco de fluxo e riscos
    assert.strictEqual(result.flowAnalysis.orderFlow, 'bullish');
    assert.strictEqual(result.riskAnalysis.score, 65);
    assert.strictEqual(result.riskAnalysis.volatilityRisk, 'alta');
  });

  await t.test('Deve fazer fallback resiliente para mock total quando TODAS as chamadas de API falharem', async () => {
    // 1. Configurar Mocks das APIs para lançar exceção (Simula falta de rede / rate limit)
    const mockExchangeFail = {
      initExchange: async () => { throw new Error('Init Fail'); },
      normalizeSymbol: (sym) => sym,
      fetchTicker: async () => { throw new Error('API Timeout'); },
      fetchOHLCV: async () => { throw new Error('Network Error'); }
    };
    const mockFundamentalFail = {
      analyze: async () => { throw new Error('CoinGecko Offline'); }
    };

    // 2. Executar a análise para BTC
    const resultBtc = await analyzeCrypto('BTC/USDT', {
      exchangeService: mockExchangeFail,
      fundamentalService: mockFundamentalFail
    });

    // 3. Asserções
    assert.strictEqual(resultBtc.symbol, 'BTC/USDT');
    assert.strictEqual(resultBtc.isMock, true);
    assert.strictEqual(resultBtc.source, 'mock_desenvolvimento');
    assert.strictEqual(resultBtc.technicalAnalysis.score, 95); // Do mock BTC clássico
    assert.ok(resultBtc.warnings.some(w => w.includes('DADOS SIMULADOS')));

    // 4. Executar para uma altcoin desconhecida (Ex: ABC)
    const resultAlt = await analyzeCrypto('ABC/USDT', {
      exchangeService: mockExchangeFail,
      fundamentalService: mockFundamentalFail
    });
    assert.strictEqual(resultAlt.symbol, 'ABC/USDT');
    assert.strictEqual(resultAlt.isMock, true);
    assert.strictEqual(resultAlt.source, 'mock_desenvolvimento');
    assert.strictEqual(resultAlt.technicalAnalysis.score, 65); // Do mock genérico
  });

  await t.test('Deve fazer fallback parcial em blocos ausentes e atenuar confiança se CoinGecko falhar', async () => {
    // 1. Configurar Mocks: Exchange ok, mas fundamental falha
    const mockExchangePartial = {
      initExchange: async () => true,
      normalizeSymbol: (sym) => sym,
      fetchTicker: async (sym, ex, type) => {
        return {
          symbol: 'SOL/USDT',
          last: 150.00,
          percentage: -1.5,
          quoteVolume: 400000000,
          bid: 149.90,
          ask: 150.10
        };
      },
      fetchOHLCV: async () => {
        return [{ time: Date.now(), open: 149, high: 151, low: 148, close: 150, volume: 500 }];
      }
    };
    const mockFundamentalPartial = {
      analyze: async () => {
        throw new Error('CoinGecko Rate Limit');
      }
    };

    // 2. Executar análise
    const result = await analyzeCrypto('SOL/USDT', {
      exchangeService: mockExchangePartial,
      fundamentalService: mockFundamentalPartial
    });

    // 3. Asserções
    assert.strictEqual(result.symbol, 'SOL/USDT');
    assert.strictEqual(result.isMock, false); // Ainda tem dados reais da exchange
    assert.strictEqual(result.source, 'dados_tempo_real');
    assert.strictEqual(result.confidenceLevel, 'medium'); // Reduzido por dados parciais
    assert.ok(result.warnings.some(w => w.includes('Dados fundamentais limitados')));

    // Blocos reais preservados
    assert.ok(result.technicalAnalysis);
    assert.strictEqual(result.technicalAnalysis.indicators.price, 150);

    // Blocos dependentes do CoinGecko devem ser indisponibilizados
    assert.strictEqual(result.fundamentalAnalysis, 'dados indisponíveis');
    assert.strictEqual(result.macroSectorAnalysis, 'dados indisponíveis');
    assert.strictEqual(result.riskAnalysis, 'dados indisponíveis');
    assert.strictEqual(result.catalystAnalysis, 'dados indisponíveis');
  });
});
