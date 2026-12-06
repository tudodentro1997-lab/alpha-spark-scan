import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { User } from '../models/User.js';
import { UserCredit } from '../models/UserCredit.js';
import { CreditTransaction } from '../models/CreditTransaction.js';
import { saasManager } from '../services/saasManager.js';
import { stripeService } from '../services/stripeService.js';
import { authService } from '../services/auth/index.js';

dotenv.config();

describe('Credits System Re-architecture Tests', () => {
  let testUser;
  let testAdmin;

  before(async () => {
    const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/alpha-spark-test';
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(mongoUri);
    }
  });

  after(async () => {
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    // Clear test data
    await User.deleteMany({});
    await UserCredit.deleteMany({});
    await CreditTransaction.deleteMany({});

    // Create normal user
    testUser = await User.create({
      uid: 'test-user-uid',
      email: 'user@example.com',
      name: 'Test User',
      plano: 'free',
      planStatus: 'active'
    });

    // Create admin user
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@alphaspark.com').toLowerCase();
    testAdmin = await User.create({
      uid: 'test-admin-uid',
      email: adminEmail,
      name: 'Test Admin',
      plano: 'free',
      planStatus: 'active'
    });
  });

  test('1. FREE recebe 20 créditos diários iniciais e não acumulativos', async () => {
    // Inicialização da carteira
    const wallet = await UserCredit.create({
      userId: testUser._id,
      monthlyCredits: 20,
      dailyCredits: 20,
      purchasedCredits: 0,
      lastDailyReset: new Date()
    });

    assert.equal(wallet.monthlyCredits, 20);
    assert.equal(wallet.dailyCredits, 20);
    assert.equal(wallet.purchasedCredits, 0);

    const balance = await saasManager.getBalance(testUser._id);
    assert.equal(balance.dailyCredits, 20);
    assert.equal(balance.monthlyCredits, 20);
    assert.equal(balance.total, 40);
  });

  test('2. PLUS recebe 260 mensais e 52 diários', async () => {
    testUser.plano = 'plus';
    await testUser.save();

    await stripeService.updatePlanCredits(testUser._id, 'PLUS');
    const balance = await saasManager.getBalance(testUser._id);

    assert.equal(balance.monthlyCredits, 260);
    assert.equal(balance.dailyCredits, 52);
    assert.equal(balance.total, 312);
  });

  test('3. PRO recebe 780 mensais e 78 diários', async () => {
    testUser.plano = 'pro';
    await testUser.save();

    await stripeService.updatePlanCredits(testUser._id, 'PRO');
    const balance = await saasManager.getBalance(testUser._id);

    assert.equal(balance.monthlyCredits, 780);
    assert.equal(balance.dailyCredits, 78);
    assert.equal(balance.total, 858);
  });

  test('4. Bônus diário não acumula', async () => {
    testUser.plano = 'pro';
    await testUser.save();

    // Cria a carteira simulando ontem
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);

    const wallet = await UserCredit.create({
      userId: testUser._id,
      monthlyCredits: 780,
      dailyCredits: 50, // sobrou do dia anterior
      purchasedCredits: 0,
      lastDailyReset: yesterday
    });

    // Chama o refresh e verifica que não acumulou (deve ir para 78, não 78+50=128)
    const updatedWallet = await saasManager.refreshDailyCredits(wallet, testUser._id);
    assert.equal(updatedWallet.dailyCredits, 78);
    assert.equal(updatedWallet.monthlyCredits, 780); // { $set: { dailyCredits: dailyLimit } }
  });

  test('5. Ao virar o dia, dailyCredits reseta para o valor do plano', async () => {
    testUser.plano = 'plus';
    await testUser.save();

    const yesterday = new Date();
    yesterday.setHours(yesterday.getHours() - 26); // mais que um dia atrás

    const wallet = await UserCredit.create({
      userId: testUser._id,
      monthlyCredits: 260,
      dailyCredits: 10, // usou 42 ontem, sobrou 10
      purchasedCredits: 0,
      lastDailyReset: yesterday
    });

    const updatedWallet = await saasManager.refreshDailyCredits(wallet, testUser._id);
    assert.equal(updatedWallet.dailyCredits, 52);
    
    // Transação de reset gravada no ledger
    const tx = await CreditTransaction.findOne({ userId: testUser._id, type: 'daily_reset' });
    assert.ok(tx);
    assert.equal(tx.amount, 52);
    assert.equal(tx.featureUsed, 'daily_bonus_reset');
  });

  test('6. Uso consome primeiro diário, depois mensal, depois comprado', async () => {
    // Configura carteira com saldos em todas as categorias
    const wallet = await UserCredit.create({
      userId: testUser._id,
      monthlyCredits: 100,
      dailyCredits: 50,
      purchasedCredits: 50,
      lastDailyReset: new Date()
    });

    // Custo de 20 créditos (consome apenas diário)
    let usage = await saasManager.consumeCredits(testUser._id, 'scan_simples'); // custo 20
    assert.equal(usage.deductDaily, 20);
    assert.equal(usage.deductMonthly, 0);
    assert.equal(usage.deductPurchased, 0);

    let currentBalance = await saasManager.getBalance(testUser._id);
    assert.equal(currentBalance.dailyCredits, 30); // 50 - 20
    assert.equal(currentBalance.monthlyCredits, 100);
    assert.equal(currentBalance.purchasedCredits, 50);

    // Custo de 30 créditos (consome todos os 30 diários restantes)
    usage = await saasManager.consumeCredits(testUser._id, 'scan_icos'); // custo 30
    assert.equal(usage.deductDaily, 30);
    assert.equal(usage.deductMonthly, 0);
    assert.equal(usage.deductPurchased, 0);

    currentBalance = await saasManager.getBalance(testUser._id);
    assert.equal(currentBalance.dailyCredits, 0);
    assert.equal(currentBalance.monthlyCredits, 100);

    // Consome scan_fundamental (custo 25) -> deve sair 25 do mensal
    usage = await saasManager.consumeCredits(testUser._id, 'scan_fundamental');
    assert.equal(usage.deductDaily, 0);
    assert.equal(usage.deductMonthly, 25);
    assert.equal(usage.deductPurchased, 0);

    currentBalance = await saasManager.getBalance(testUser._id);
    assert.equal(currentBalance.dailyCredits, 0);
    assert.equal(currentBalance.monthlyCredits, 75);

    // Consome backtest_avancado (custo 300) -> consome mensal todo (75) + comprado todo (50) -> insuficiente
    await assert.rejects(
      async () => {
        await saasManager.consumeCredits(testUser._id, 'backtest_avancado');
      },
      (err) => {
        assert.equal(err.code, 'INSUFFICIENT_CREDITS');
        return true;
      }
    );
  });

  test('7. Créditos comprados não expiram', async () => {
    testUser.plano = 'free';
    await testUser.save();

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 2);

    const wallet = await UserCredit.create({
      userId: testUser._id,
      monthlyCredits: 20,
      dailyCredits: 10,
      purchasedCredits: 150, // comprados avulsos
      lastDailyReset: yesterday
    });

    const updatedWallet = await saasManager.refreshDailyCredits(wallet, testUser._id);
    
    // Ao virar o dia, dailyCredits reseta para 20, mas os 150 comprados continuam intactos
    assert.equal(updatedWallet.dailyCredits, 20);
    assert.equal(updatedWallet.purchasedCredits, 150);
  });

  test('8. Usuário sem saldo suficiente recebe erro de créditos insuficientes', async () => {
    const wallet = await UserCredit.create({
      userId: testUser._id,
      monthlyCredits: 5,
      dailyCredits: 5,
      purchasedCredits: 5,
      lastDailyReset: new Date()
    });

    // Tentar executar scan_simples (custo 20)
    await assert.rejects(
      async () => {
        await saasManager.consumeCredits(testUser._id, 'scan_simples');
      },
      (err) => {
        assert.equal(err.code, 'INSUFFICIENT_CREDITS');
        assert.equal(err.required, 20);
        assert.equal(err.balance, 15);
        return true;
      }
    );
  });

  test('9. Admin não consome crédito', async () => {
    const wallet = await UserCredit.create({
      userId: testAdmin._id,
      monthlyCredits: 10,
      dailyCredits: 10,
      purchasedCredits: 10,
      lastDailyReset: new Date()
    });

    // Consome recurso custoso (scan_icos = 30 créditos)
    const usage = await saasManager.consumeCredits(testAdmin._id, 'scan_icos');
    
    // Verificações
    assert.equal(usage.cost, 0);
    assert.equal(usage.deductDaily, 0);
    assert.equal(usage.deductMonthly, 0);
    assert.equal(usage.deductPurchased, 0);

    const balance = await saasManager.getBalance(testAdmin._id);
    assert.equal(balance.total, 30); // Continua 30, nada foi deduzido
  });

  test('10. /api/auth/wallet retorna saldo separado corretamente', async () => {
    const wallet = await UserCredit.create({
      userId: testUser._id,
      monthlyCredits: 100,
      dailyCredits: 50,
      purchasedCredits: 25,
      lastDailyReset: new Date()
    });

    const mockAuthUser = { email: testUser.email };
    const walletInfo = await authService.getWallet(mockAuthUser);

    assert.equal(walletInfo.plan, 'free');
    assert.equal(walletInfo.balance.dailyCredits, 50);
    assert.equal(walletInfo.balance.monthlyCredits, 100);
    assert.equal(walletInfo.balance.purchasedCredits, 25);
    assert.equal(walletInfo.balance.total, 175);
  });
});
