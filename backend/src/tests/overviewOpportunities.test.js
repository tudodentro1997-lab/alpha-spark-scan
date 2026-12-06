import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getOpportunities, unlockOpportunity } from '../controllers/marketController.js';
import { Settings } from '../models/Settings.js';
import { Radar } from '../models/Radar.js';
import { User } from '../models/User.js';
import { saasManager } from '../services/saasManager.js';

describe('Overview Opportunities Controller', () => {
  it('deve retornar oportunidades formatadas e mascaradas se não desbloqueadas', async () => {
    // Mock Settings.findOne para retornar Auto Signals
    const originalSettingsFindOne = Settings.findOne;
    Settings.findOne = () => ({
      lean: () => Promise.resolve({
        value: {
          generatedAt: new Date().toISOString(),
          signals: [
            {
              id: 'BTC:LONG:60000',
              symbol: 'BTC/USDT',
              direction: 'LONG',
              score: 85,
              setup: 'Rompimento de Canal',
              timeframe: '15m',
              detectedAt: new Date().toISOString(),
              entry: 60000,
              stopLoss: 59000,
              takeProfit1: 62000,
              reason: 'Tendência de alta forte'
            }
          ]
        }
      })
    });

    // Mock Radar.find para retornar Nexus Radar
    const originalRadarFind = Radar.find;
    Radar.find = () => ({
      sort: () => Promise.resolve([
        {
          _id: '60c72b2f9b1d8b2e88a88888',
          symbol: 'SOL/USDT',
          signal: 'LONG',
          score100: 75,
          qualityLabel: 'Confirmação Parcial',
          timeframe: '15m',
          createdAt: new Date(),
          reason: 'Pré-movimento detectado',
          executionPlan: {
            levels: {
              entry: 140,
              stopLoss: 135,
              targets: [150]
            }
          }
        },
        {
          _id: '60c72b2f9b1d8b2e88a88889',
          symbol: 'ADA/USDT',
          signal: 'NO_TRADE',
          score100: 99,
          qualityLabel: 'Aguardando confirmação',
          timeframe: '15m',
          createdAt: new Date()
        }
      ])
    });

    // Mock User.findOne para retornar usuário comum sem sinais desbloqueados
    const originalUserFindOne = User.findOne;
    User.findOne = async () => ({
      _id: 'mock-user-id',
      unlockedSignals: [],
      save: async function() { return this; }
    });

    let responseData = null;
    const res = {
      json: (data) => {
        responseData = data;
        return res;
      },
      status: () => res
    };

    try {
      await getOpportunities({ user: { uid: 'uid', email: 'test@example.com' } }, res);

      assert.ok(responseData.success);
      const ops = responseData.data;
      assert.equal(ops.length, 3);

      // Oportunidade 1: BTC/USDT (Auto Signals) - Score 85
      const btcOp = ops.find(o => o.market === 'BTC/USDT');
      assert.ok(btcOp);
      assert.equal(btcOp.source, 'AUTO_SIGNALS');
      assert.equal(btcOp.isUnlocked, false);
      // Dados confidenciais devem estar mascarados/indefinidos
      assert.equal(btcOp.entry, undefined);
      assert.equal(btcOp.stopLoss, undefined);

      // Oportunidade 2: SOL/USDT (Nexus Radar) - Score 75
      const solOp = ops.find(o => o.market === 'SOL/USDT');
      assert.ok(solOp);
      assert.equal(solOp.source, 'NEXUS_RADAR');
      assert.equal(solOp.isUnlocked, false);
      assert.equal(solOp.entry, undefined);
      assert.equal(ops.some(o => o.market === 'ADA/USDT'), false, 'Radar sem direção validada não deve aparecer como compra ou venda');
    } finally {
      Settings.findOne = originalSettingsFindOne;
      Radar.find = originalRadarFind;
      User.findOne = originalUserFindOne;
    }
  });

  it('deve desbloquear oportunidade com sucesso debitando créditos e salvando', async () => {
    const originalUserFindOne = User.findOne;
    const originalConsume = saasManager.consumeCredits;

    let consumedFeature = null;
    let consumedId = null;

    User.findOne = async () => ({
      _id: 'mock-user-id',
      unlockedSignals: [],
      save: async function() { return this; }
    });

    saasManager.consumeCredits = async (userId, featureName, referenceId) => {
      consumedFeature = featureName;
      consumedId = referenceId;
      return { cost: 20 };
    };

    let responseData = null;
    const res = {
      json: (data) => {
        responseData = data;
        return res;
      },
      status: () => res
    };

    try {
      await unlockOpportunity({
        user: { uid: 'uid', email: 'test@example.com' },
        body: { opportunityId: 'BTC:LONG:60000' }
      }, res);

      assert.ok(responseData.success);
      assert.equal(consumedFeature, 'unlock_auto_signals');
      assert.equal(consumedId, 'BTC:LONG:60000');
    } finally {
      User.findOne = originalUserFindOne;
      saasManager.consumeCredits = originalConsume;
    }
  });
});
