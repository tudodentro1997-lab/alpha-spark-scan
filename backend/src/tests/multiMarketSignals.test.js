import test from 'node:test';
import assert from 'node:assert';
import { getAutoSignalFeed } from '../services/autoSignalFeedService.js';
import { authService } from '../services/auth/index.js';

test('1. Fallback Prevention: normalizeMarket and validation guards', async (t) => {
  await t.test('Deve rejeitar mercados inválidos e não fazer fallback automático', async () => {
    // getAutoSignalFeed deve lançar erro explícito se o mercado for inválido
    await assert.rejects(
      getAutoSignalFeed({ market: 'invalid_market_type' }),
      /Mercado inválido para feed/
    );
  });
});

test('2. Plan Gate: block free users in toggleAutoSignals', async (t) => {
  await t.test('Deve rejeitar ativação de sinais automáticos para usuários do plano free', async () => {
    const freeUser = { email: 'test_free@alphaspark.com', plano: 'free' };
    
    // Simular banco de dados e saasManager mockado se necessário.
    // Mas a validação de plano ocorre antes do consumo de créditos!
    // Vamos verificar se a chamada lança erro de plano
    const { User } = await import('../models/User.js');
    
    // Criamos um mock temporário do User.findOne para este teste
    const originalFindOne = User.findOne;
    User.findOne = async () => ({
      email: 'test_free@alphaspark.com',
      plano: 'free',
      autoSignalsEnabled: false,
      save: async () => {}
    });

    try {
      await assert.rejects(
        authService.toggleAutoSignals(freeUser, true),
        /Sinais automáticos exigem plano PLUS ou PRO/
      );
    } finally {
      User.findOne = originalFindOne;
    }
  });

  await t.test('Deve permitir ativação de sinais para usuários do plano PRO/PLUS se tiverem créditos', async () => {
    const proUser = { email: 'test_pro@alphaspark.com', plano: 'pro' };
    const { User } = await import('../models/User.js');
    
    const originalFindOne = User.findOne;
    User.findOne = async () => ({
      _id: 'dummy_id_123',
      email: 'test_pro@alphaspark.com',
      plano: 'pro',
      autoSignalsEnabled: false,
      save: async () => {}
    });

    // Mock do saasManager para saldo positivo
    const { saasManager } = await import('../services/saasManager.js');
    const originalGetBalance = saasManager.getBalance;
    const originalConsume = saasManager.consumeCredits;
    saasManager.getBalance = async () => ({ total: 10 });
    saasManager.consumeCredits = async () => {};

    try {
      const result = await authService.toggleAutoSignals(proUser, true);
      assert.ok(result);
    } finally {
      User.findOne = originalFindOne;
      saasManager.getBalance = originalGetBalance;
      saasManager.consumeCredits = originalConsume;
    }
  });
});
