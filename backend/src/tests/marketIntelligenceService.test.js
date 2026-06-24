/**
 * Tests for Market Intelligence Service Orchestrator (ESM Version)
 */

import test from 'node:test';
import assert from 'node:assert';
import { analyzeMarketAsset } from '../services/analysis/marketIntelligenceService.js';

test('Market Intelligence Service - Orquestrador de Análises', async (t) => {

  await t.test('Deve orquestrar com sucesso a análise de Stock (AAPL)', async () => {
    const result = await analyzeMarketAsset('AAPL', 'stock');

    assert.strictEqual(result.symbol, 'AAPL');
    assert.strictEqual(result.marketType, 'stock');
    assert.strictEqual(typeof result.isMock, 'boolean');
    assert.strictEqual(typeof result.finalBias, 'string');
    assert.strictEqual(typeof result.confidenceLevel, 'string');
    // Score pode ser null se dados parciais faltarem sob rede real, ou > 50 no mock
    assert.ok(result.finalScore === null || typeof result.finalScore === 'number');
    if (result.isMock) {
      assert.strictEqual(result.source, 'mock_desenvolvimento');
      assert.ok(result.warnings.some(w => w.includes('DADOS SIMULADOS')));
      assert.strictEqual(result.finalScore, null);
      assert.strictEqual(result.confidenceLevel, 'low');
    } else {
      assert.strictEqual(result.source, 'dados_tempo_real');
    }
    // Bloco tecnico sempre disponivel
    assert.ok(result.technicalAnalysis);
    assert.ok(typeof result.technicalAnalysis === 'object' || result.technicalAnalysis === 'dados indisponíveis');
    // Fundamentos, dividendos e valuation dependem dos dados da API
    assert.ok(result.fundamentalAnalysis !== undefined);
    assert.ok(result.dividendAnalysis !== undefined);
    assert.ok(result.valuationAnalysis !== undefined);
  });

  await t.test('Deve orquestrar com sucesso a análise de Forex (EUR/USD)', async () => {
    const result = await analyzeMarketAsset('EUR/USD', 'forex');

    assert.strictEqual(result.symbol, 'EUR/USD');
    assert.strictEqual(result.marketType, 'forex');
    assert.strictEqual(result.dividendAnalysis, undefined); // Omitido
    assert.strictEqual(result.valuationAnalysis, undefined); // Omitido
    assert.strictEqual(typeof result.isMock, 'boolean');
    if (result.isMock) {
      assert.ok(result.warnings.some(w => w.includes('DADOS SIMULADOS')));
    }
    assert.strictEqual(result.fundamentalAnalysis, 'dados indisponíveis'); // Sem dados fundamentalistas no Forex
    assert.ok(result.unavailableData.includes('fundamentalAnalysis'));
    // No Forex, a confiança é high com dados reais completos e medium no fallback mockado
    assert.ok(['high', 'medium', 'low'].includes(result.confidenceLevel));
    if (result.isMock) {
      assert.strictEqual(result.finalScore, null);
      assert.strictEqual(result.confidenceLevel, 'low');
    }
  });

  await t.test('Deve orquestrar com sucesso a análise de Commodity (GOLD)', async () => {
    const result = await analyzeMarketAsset('GOLD', 'commodity');

    assert.strictEqual(result.symbol, 'GOLD');
    assert.strictEqual(result.marketType, 'commodity');
    assert.strictEqual(result.dividendAnalysis, undefined); // Omitido
    assert.strictEqual(result.valuationAnalysis, undefined); // Omitido
    assert.strictEqual(typeof result.isMock, 'boolean');
    assert.strictEqual(result.fundamentalAnalysis, 'dados indisponíveis');
    assert.ok(result.unavailableData.includes('fundamentalAnalysis'));
  });

  await t.test('Deve orquestrar com sucesso a análise de Crypto (BTC/USDT)', async () => {
    const result = await analyzeMarketAsset('BTC/USDT', 'crypto');

    assert.strictEqual(result.symbol, 'BTC/USDT');
    assert.strictEqual(result.marketType, 'crypto');
    assert.strictEqual(result.dividendAnalysis, undefined); // Omitido
    assert.strictEqual(result.valuationAnalysis, undefined); // Omitido
    assert.strictEqual(typeof result.isMock, 'boolean');
    if (result.isMock) {
      assert.strictEqual(result.finalScore, null);
      assert.strictEqual(result.confidenceLevel, 'low');
    } else {
      assert.ok(['high', 'medium', 'low'].includes(result.confidenceLevel));
    }
  });

  await t.test('Deve lançar erro ao receber mercado não suportado', async () => {
    await assert.rejects(
      analyzeMarketAsset('AAPL', 'options'),
      /Mercado não suportado/
    );
  });
});
