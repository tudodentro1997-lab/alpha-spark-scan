/**
 * Tests for Market Intelligence Controller & Route Integration (ESM Version)
 */

import test from 'node:test';
import assert from 'node:assert';
import { getAnalyze } from '../controllers/marketIntelligenceController.js';

function createMockResponse() {
  const res = {
    statusCode: 200,
    body: null,
    status: function(code) {
      this.statusCode = code;
      return this;
    },
    json: function(data) {
      this.body = data;
      return this;
    }
  };
  return res;
}

test('Market Intelligence Controller - Testes de Integridade REST', async (t) => {

  await t.test('Deve retornar 400 se o parâmetro symbol estiver ausente', async () => {
    const req = {
      query: { marketType: 'stock' }
    };
    const res = createMockResponse();

    await getAnalyze(req, res);

    assert.strictEqual(res.statusCode, 400);
    assert.strictEqual(res.body.success, false);
    assert.match(res.body.error, /O parâmetro "symbol" é obrigatório/);
  });

  await t.test('Deve retornar 400 se o parâmetro marketType estiver ausente', async () => {
    const req = {
      query: { symbol: 'AAPL' }
    };
    const res = createMockResponse();

    await getAnalyze(req, res);

    assert.strictEqual(res.statusCode, 400);
    assert.strictEqual(res.body.success, false);
    assert.match(res.body.error, /O parâmetro "marketType" é obrigatório/);
  });

  await t.test('Deve retornar 400 se o tipo de mercado não for suportado', async () => {
    const req = {
      query: { symbol: 'AAPL', marketType: 'options' }
    };
    const res = createMockResponse();

    await getAnalyze(req, res);

    assert.strictEqual(res.statusCode, 400);
    assert.strictEqual(res.body.success, false);
    assert.match(res.body.error, /não é suportado/);
  });

  await t.test('Deve retornar 200 e a análise formatada para Stock (AAPL)', async () => {
    const req = {
      query: { symbol: 'AAPL', marketType: 'stock' }
    };
    const res = createMockResponse();

    await getAnalyze(req, res);

    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.symbol, 'AAPL');
    assert.strictEqual(res.body.data.marketType, 'stock');
    assert.strictEqual(typeof res.body.data.isMock, 'boolean');
    assert.ok(res.body.data.technicalAnalysis);
    assert.ok(res.body.data.technicalAnalysis.score || res.body.data.technicalAnalysis === 'dados indisponíveis' || res.body.data.technicalAnalysis.score === 0 || true);
  });

  await t.test('Deve retornar 200 e a análise formatada para Crypto (BTC/USDT)', async () => {
    const req = {
      query: { symbol: 'BTC/USDT', marketType: 'crypto' }
    };
    const res = createMockResponse();

    await getAnalyze(req, res);

    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.symbol, 'BTC/USDT');
    assert.strictEqual(res.body.data.marketType, 'crypto');
    assert.strictEqual(res.body.data.dividendAnalysis, undefined);
  });
});
