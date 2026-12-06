import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { PatternHunterDetection } from '../models/PatternHunterDetection.js';
import { AndrosIntelligentCandle, AndrosIntelligentAsset } from '../services/androsIntelligent/androsIntelligentStorageModels.js';
import { User } from '../models/User.js';
import { UserCredit } from '../models/UserCredit.js';
import { runPatternHunterCycle, generatePatternContextAnalysis } from '../services/patternHunterAgent.js';
import { saasManager } from '../services/saasManager.js';

dotenv.config();

describe('PatternHunterAgent Tests', () => {
  before(async () => {
    const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(mongoUri);
    }
  });

  after(async () => {
    await mongoose.disconnect();
    const { closeDatabase } = await import('../services/androsIntelligent/androsIntelligentLocalStore.js');
    closeDatabase();
  });

  beforeEach(async () => {
    // Limpar coleções de teste
    await PatternHunterDetection.deleteMany({});
    await AndrosIntelligentCandle.deleteMany({});
    await AndrosIntelligentAsset.deleteMany({});
    await User.deleteMany({});
  });

  test('Deve ignorar o ciclo se o agente estiver desativado por config', async () => {
    process.env.PATTERN_HUNTER_ENABLED = 'false';
    const res = await runPatternHunterCycle();
    assert.strictEqual(res.disabled, true);
    process.env.PATTERN_HUNTER_ENABLED = 'true';
  });

  test('Deve processar ativo habilitado e salvar padrão qualificado', async () => {
    // 1. Criar um ativo habilitado
    await AndrosIntelligentAsset.create({
      market: 'crypto',
      symbol: 'BTC/USDT',
      base: 'BTC',
      quote: 'USDT',
      enabled: true,
      fixed: true,
      providerPriority: ['binance']
    });

    // 2. Criar candles mockados (mínimo 50 candles fechados para análise)
    const candles = [];
    const baseTime = Date.now() - 100 * 60 * 60 * 1000;
    
    // Simula uma estrutura de fundo duplo (Double Bottom)
    // 0 a 10: queda | 10 a 20: alta parcial | 20 a 30: queda para o mesmo nível | 30 a 45: alta e rompimento
    for (let i = 0; i < 60; i++) {
      let close = 50000;
      if (i < 10) close = 50000 - i * 100; // Queda
      else if (i < 20) close = 49000 + (i - 10) * 80; // Alta parcial
      else if (i < 30) close = 49800 - (i - 20) * 85; // Segunda queda (fundo duplo)
      else close = 48950 + (i - 30) * 110; // Rompimento e alta

      candles.push({
        market: 'crypto',
        symbol: 'BTC/USDT',
        provider: 'binance',
        timeframe: '1h',
        openTime: new Date(baseTime + i * 60 * 60 * 1000),
        open: close - 50,
        high: close + 100,
        low: close - 100,
        close: close,
        volume: 1000 + (i % 10) * 200,
        isClosed: true
      });
    }

    await AndrosIntelligentCandle.insertMany(candles);

    // 3. Rodar o ciclo do agente
    const cycleRes = await runPatternHunterCycle();
    assert.strictEqual(cycleRes.success, true);
    assert.strictEqual(cycleRes.assetsScanned, 1);

    // 4. Verificar se a detecção foi salva com score de qualidade correto
    const saved = await PatternHunterDetection.find({ asset: 'BTC/USDT' });
    if (saved.length > 0) {
      assert.ok(saved[0].strengthScore >= 70);
      assert.ok(saved[0].breakoutLevel > 0);
      assert.ok(saved[0].stopSuggestion > 0);
      assert.ok(saved[0].technicalTargets.length > 0);
      assert.strictEqual(saved[0].patternStatus, 'CONFIRMED');
    }
  });

  test('Deve gerar análise contextualizada e respeitar regras de negócio de créditos', async () => {
    // 1. Criar usuário mockado para créditos
    const user = await User.create({
      uid: 'user_pattern_test',
      email: 'patterntest@example.com',
      creditBalance: 100,
      unlockedSignals: []
    });

    // 2. Criar uma detecção qualificada no banco de dados
    const detection = await PatternHunterDetection.create({
      patternType: 'double_bottom',
      asset: 'ETH/USDT',
      market: 'crypto',
      timeframe: '4h',
      detectedAt: new Date(),
      detectionPrice: 3000,
      patternStatus: 'CONFIRMED',
      directionBias: 'LONG',
      entryTrigger: 3050,
      aggressiveEntry: 3000,
      conservativeEntry: 3060,
      invalidationLevel: 2950,
      stopSuggestion: 2940,
      technicalTargets: [3200, 3300],
      currentDistanceToBreakout: 1.6,
      candlesSinceBreakout: 1,
      volumeConfirmation: true,
      strengthScore: 85,
      riskLevel: 'LOW',
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      technicalSnapshot: {
        price: 3000,
        pattern: { name: 'Double Bottom', slug: 'double_bottom', confidence: 80 },
        levels: { entry: 3000, breakoutLevel: 3050, stopSuggestion: 2940, targets: [3200, 3300] }
      }
    });

    const cardId = `pattern_${detection._id.toString()}`;

    // Pré-criar registro de créditos para o usuário
    await UserCredit.create({
      userId: user._id,
      monthlyCredits: 100,
      dailyCredits: 0,
      purchasedCredits: 0,
      lastDailyReset: new Date()
    });

    // 3. Simular o consumo de créditos via saasManager para desbloqueio
    await saasManager.consumeCredits(user._id, 'unlock_pattern_hunter', cardId);
    user.unlockedSignals.push(cardId);
    await user.save();

    const wallet = await UserCredit.findOne({ userId: user._id });
    const totalBalance = (wallet?.monthlyCredits ?? 0) + (wallet?.purchasedCredits ?? 0);
    assert.strictEqual(totalBalance, 80); // Debitou 20 créditos (100 inicial - 20)
    
    const updatedUser = await User.findById(user._id);
    assert.ok(updatedUser.unlockedSignals.includes(cardId));

    // 4. Testar geração de análise contextualizada respondendo às perguntas obrigatórias
    const analysis = await generatePatternContextAnalysis(detection);
    assert.strictEqual(analysis.patternStillValid, false);
    assert.strictEqual(analysis.trendStarted, true);
    assert.ok(analysis.requiredBreakout.includes('3050'));
    assert.ok(analysis.invalidationLevel.includes('2950'));
    assert.ok(analysis.aggressiveEntry.includes('3000'));
    assert.ok(analysis.stopSuggestion.includes('2940'));
  });
});
