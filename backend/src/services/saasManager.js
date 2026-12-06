import crypto from 'node:crypto';
import { UserCredit } from '../models/UserCredit.js';
import { CreditTransaction } from '../models/CreditTransaction.js';
import { CreditOperation } from '../models/CreditOperation.js';
import { UserUnlock } from '../models/UserUnlock.js';
import { User } from '../models/User.js';
import { Settings } from '../models/Settings.js';
import { PLAN_LIMITS, FEATURE_COSTS } from '../config/saasRules.js';
import { isAdminUser } from '../middlewares/auth.js';
import { effectivePlan } from './entitlementService.js';
import { creditOperation, creditError, creditHash } from './creditOperations.js';
import logger from '../utils/logger.js';

class SaasManager {
  async getOrCreateWallet(userId) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const referenceId = 'daily-' + today.toISOString().slice(0, 10);
    await creditOperation({ userId, kind: 'daily', key: referenceId, fingerprint: referenceId }, async session => {
      const user = await User.findById(userId).session(session);
      if (!user) throw creditError('CREDIT_USER_NOT_FOUND', 401);
      const limits = PLAN_LIMITS[effectivePlan(user)];
      let wallet = await UserCredit.findOne({ userId }).session(session);
      if (!wallet) {
        [wallet] = await UserCredit.create([{ _id: userId, userId, monthlyCredits: limits.monthlyCredits,
          dailyCredits: limits.dailyCredits, purchasedCredits: 0, lastDailyReset: now }], { session });
        await CreditTransaction.create([{ userId, type: 'monthly_grant', amount: limits.monthlyCredits,
          featureUsed: 'initial_wallet', referenceId: 'initial-wallet' }], { session });
      } else if (!wallet.lastDailyReset || wallet.lastDailyReset < today) {
        const legacy = await CreditTransaction.findOne({ userId, type: 'daily_reset', referenceId }).session(session);
        if (legacy) throw creditError('CREDIT_RECONCILIATION_REQUIRED');
        wallet = await UserCredit.findOneAndUpdate({ _id: wallet._id },
          { $set: { dailyCredits: limits.dailyCredits, lastDailyReset: now } }, { new: true, session });
        await CreditTransaction.create([{ userId, type: 'daily_reset', amount: limits.dailyCredits,
          featureUsed: 'daily_bonus_reset', referenceId }], { session });
      }
      return {};
    });
    return UserCredit.findOne({ userId });
  }

  async refreshDailyCredits(wallet, userId) {
    return wallet ? this.getOrCreateWallet(userId) : wallet;
  }

  async _debit(userId, featureName, referenceId, session) {
    const user = await User.findById(userId).session(session);
    if (!user) throw creditError('CREDIT_USER_NOT_FOUND', 401);
    const cost = FEATURE_COSTS[featureName];
    if (!Number.isSafeInteger(cost) || cost < 0) throw creditError('UNKNOWN_CREDIT_FEATURE', 400);
    if (cost === 0 || isAdminUser(user)) return { cost: 0, deductDaily: 0, deductMonthly: 0, deductPurchased: 0, referenceId };
    const wallet = await UserCredit.findOne({ userId }).session(session);
    if (!wallet) throw creditError('CREDIT_WALLET_UNAVAILABLE', 503);
    const fields = ['dailyCredits', 'monthlyCredits', 'purchasedCredits'];
    if (fields.some(field => !Number.isSafeInteger(wallet[field]) || wallet[field] < 0)) throw creditError('CREDIT_RECONCILIATION_REQUIRED');
    const total = fields.reduce((sum, field) => sum + wallet[field], 0);
    if (total < cost) throw Object.assign(creditError('INSUFFICIENT_CREDITS', 402), { required: cost, balance: total });
    const deductDaily = Math.min(wallet.dailyCredits, cost);
    const deductMonthly = Math.min(wallet.monthlyCredits, cost - deductDaily);
    const deductPurchased = cost - deductDaily - deductMonthly;
    const updated = await UserCredit.findOneAndUpdate({ _id: wallet._id, dailyCredits: { $gte: deductDaily },
      monthlyCredits: { $gte: deductMonthly }, purchasedCredits: { $gte: deductPurchased } },
      { $inc: { dailyCredits: -deductDaily, monthlyCredits: -deductMonthly, purchasedCredits: -deductPurchased } }, { new: true, session });
    if (!updated) throw creditError('CREDIT_OPERATION_CONFLICT');
    await CreditTransaction.create([{ userId, type: 'usage', amount: -cost, featureUsed: featureName, referenceId }], { session });
    return { cost, deductDaily, deductMonthly, deductPurchased, referenceId };
  }

  async consumeCredits(userId, featureName, referenceId = null, options = {}) {
    const key = referenceId || crypto.randomUUID();
    if (typeof key !== 'string' || key.length > 200) throw creditError('INVALID_CREDIT_REFERENCE', 400);
    await this.getOrCreateWallet(userId);
    const fingerprint = creditHash(JSON.stringify({ featureName, request: options.fingerprint || null }));
    return creditOperation({ userId, kind: 'usage', key, fingerprint }, async session => {
      const legacy = await CreditTransaction.findOne({ userId, type: 'usage', referenceId: key }).session(session);
      if (legacy) throw creditError('CREDIT_RECONCILIATION_REQUIRED');
      return this._debit(userId, featureName, key, session);
    });
  }

  async refundCredits(userId, usage, reason = 'feature_failed') {
    if (!usage?.cost || usage.cost <= 0) return false;
    if (!usage.operationId) throw creditError('CREDIT_RECONCILIATION_REQUIRED');
    const result = await creditOperation({ userId, kind: 'refund', key: usage.operationId, fingerprint: usage.operationId }, async session => {
      const original = await CreditOperation.findOne({ _id: usage.operationId, userId, kind: 'usage' }).session(session);
      if (!original || original.status === 'refunded') throw creditError('INVALID_REFUND_OPERATION');
      const value = original.result;
      const refund = await UserCredit.updateOne({ userId }, { $inc: { dailyCredits: value.deductDaily,
        monthlyCredits: value.deductMonthly, purchasedCredits: value.deductPurchased } }, { session });
      if (refund.matchedCount !== 1) throw creditError('CREDIT_WALLET_UNAVAILABLE', 503);
      await CreditTransaction.create([{ userId, type: 'adjustment', amount: value.cost,
        featureUsed: reason, referenceId: 'refund-' + usage.operationId }], { session });
      await CreditOperation.updateOne({ _id: usage.operationId }, { $set: { status: 'refunded' } }, { session });
      return { refunded: true };
    });
    return !result.replayed && result.refunded;
  }

  async unlockResource(userId, { itemId, type, featureName }) {
    if (typeof itemId !== 'string' || !itemId || itemId.length > 160) throw creditError('INVALID_UNLOCK_RESOURCE', 400);
    await this.getOrCreateWallet(userId);
    return creditOperation({ userId, kind: 'unlock', key: itemId, fingerprint: creditHash(JSON.stringify({ itemId, type, featureName })) }, async session => {
      const legacy = await UserUnlock.findOne({ userId, itemId }).session(session);
      if (legacy) {
        const legacyType = legacy.type === 'auto_signals' ? 'signal' : legacy.type;
        if (legacy.status !== 'completed' || legacyType !== type) throw creditError('UNLOCK_RECONCILIATION_REQUIRED');
        const user = await User.findById(userId).session(session);
        if (!user?.unlockedSignals?.includes(itemId)) throw creditError('UNLOCK_RECONCILIATION_REQUIRED');
        return { cost: legacy.cost };
      }
      await UserUnlock.create([{ userId, itemId, type, cost: FEATURE_COSTS[featureName], status: 'pending' }], { session });
      const usage = await this._debit(userId, featureName, itemId, session);
      const grant = await User.updateOne({ _id: userId }, { $addToSet: { unlockedSignals: itemId } }, { session });
      if (grant.matchedCount !== 1) throw creditError('CREDIT_USER_NOT_FOUND', 401);
      await UserUnlock.updateOne({ userId, itemId }, { $set: { status: 'completed' } }, { session });
      return usage;
    });
  }

  async getBalance(userId) {
    const present = await UserCredit.findOne({ userId });
    if (!present) return { dailyCredits: 0, monthlyCredits: 0, purchasedCredits: 0, total: 0 };
    const wallet = await this.getOrCreateWallet(userId);
    return { dailyCredits: wallet.dailyCredits, monthlyCredits: wallet.monthlyCredits,
      purchasedCredits: wallet.purchasedCredits, total: wallet.dailyCredits + wallet.monthlyCredits + wallet.purchasedCredits };
  }

  async addPurchasedCredits(userId, amount, referenceId) {
    if (!Number.isSafeInteger(amount) || amount <= 0 || typeof referenceId !== 'string' || !referenceId) throw creditError('INVALID_PURCHASE', 400);
    return creditOperation({ userId, kind: 'purchase', key: referenceId, fingerprint: creditHash(String(amount)) }, async session => {
      const user = await User.findById(userId).session(session);
      if (!user) throw creditError('CREDIT_USER_NOT_FOUND', 401);
      const legacy = await CreditTransaction.findOne({ type: 'purchase', referenceId }).session(session);
      if (legacy) throw creditError('PAYMENT_RECONCILIATION_REQUIRED');
      await UserCredit.updateOne({ userId }, { $inc: { purchasedCredits: amount },
        $setOnInsert: { _id: userId, monthlyCredits: 0, dailyCredits: 0, lastDailyReset: new Date() } }, { upsert: true, session });
      await CreditTransaction.create([{ userId, type: 'purchase', amount, referenceId }], { session });
      return { amount };
    });
  }

  async canEnableAutoExecution(userId) {
    const user = await User.findById(userId);
    if (!user) throw new Error("Usuário não encontrado.");
    
    if (user.plano !== 'ultra' && user.plano !== 'premium') {
      const error = new Error("Execução automática exige o plano ULTRA.");
      error.code = 'UPGRADE_REQUIRED';
      error.targetPlan = 'ULTRA';
      throw error;
    }
    
    // Checklist: Exchange configurada? (Ajuste a query de acordo com o modelo de Exchange/API do projeto)
    // const exchangeConfig = await ExchangeAccount.findOne({ userId });
    // if (!exchangeConfig || !exchangeConfig.hasCredentials) {
    //  throw new Error("API da Binance não configurada.");
    // }
    
    // Checklist: Risco Assinado?
    const risk = await Settings.findOne({ key: 'risk_guard' }); // Ajuste se risk guard for por usuário
    if (risk && risk.value) {
       // Lógica dependendo de como o Settings do usuário está formatado
       // if (!risk.value.acceptedTermsOfRisk) throw new Error("Termos de Risco não assinados.");
       // if (!risk.value.stopLossMandatory) throw new Error("Stop Loss Automático deve estar ativado.");
    }
    
    return true;
  }

  /**
   * Processa a cobrança periódica de 5 créditos por hora dos usuários com sinais automáticos ativados.
   * Se o saldo for insuficiente, desativa automaticamente a funcionalidade.
   */
  async processAutoSignalsBilling() {
    // Disable hourly billing per user request: billing is now per signal unlock (10 credits)
    return;
    const activeUsers = await User.find({ autoSignalsEnabled: true });
    const now = new Date();

    for (const user of activeUsers) {
      if (!user.lastAutoSignalsBilling) {
        user.lastAutoSignalsBilling = now;
        await user.save();
        continue;
      }

      const diffMs = now.getTime() - user.lastAutoSignalsBilling.getTime();
      const hoursToBill = Math.floor(diffMs / (60 * 60 * 1000));

      if (hoursToBill > 0) {
        const cost = hoursToBill * 5;
        try {
          const adminEmail = (process.env.ADMIN_EMAIL || 'admin@alphaspark.com').toLowerCase();
          const userEmail = (user.email || '').toLowerCase();
          if (userEmail === adminEmail) {
            // Admin não é cobrado, apenas atualiza o timestamp
            user.lastAutoSignalsBilling = new Date(user.lastAutoSignalsBilling.getTime() + hoursToBill * 60 * 60 * 1000);
            await user.save();
            continue;
          }

          let wallet = await UserCredit.findOne({ userId: user._id });
          if (!wallet) {
            // Se o usuário não tem carteira, desativa
            user.autoSignalsEnabled = false;
            user.lastAutoSignalsBilling = null;
            await user.save();
            continue;
          }

          wallet = await this.refreshDailyCredits(wallet, user._id);
          const totalBalance = wallet.monthlyCredits + wallet.purchasedCredits;

          if (totalBalance < cost) {
            // Se o saldo for insuficiente, consome o saldo restante (se houver) e desativa
            if (totalBalance > 0) {
              const deductMonthly = Math.min(wallet.monthlyCredits, totalBalance);
              const deductPurchased = totalBalance - deductMonthly;

              wallet.monthlyCredits -= deductMonthly;
              wallet.purchasedCredits -= deductPurchased;
              await wallet.save();

              await CreditTransaction.create({
                userId: user._id,
                type: 'usage',
                amount: -totalBalance,
                featureUsed: 'auto_signals_hourly',
                referenceId: `billing-${now.getTime()}-insufficient`
              });
            }

            user.autoSignalsEnabled = false;
            user.lastAutoSignalsBilling = null;
            await user.save();
            logger.info(`[SAAS] Sinais automáticos desativados para o usuário ${user._id} por falta de créditos.`);
            continue;
          }

          // Saldo é suficiente: cobrar
          const deductMonthly = Math.min(wallet.monthlyCredits, cost);
          const deductPurchased = cost - deductMonthly;

          wallet.monthlyCredits -= deductMonthly;
          wallet.purchasedCredits -= deductPurchased;
          await wallet.save();

          await CreditTransaction.create({
            userId: user._id,
            type: 'usage',
            amount: -cost,
            featureUsed: 'auto_signals_hourly',
            referenceId: `billing-${now.getTime()}`
          });

          user.lastAutoSignalsBilling = new Date(user.lastAutoSignalsBilling.getTime() + hoursToBill * 60 * 60 * 1000);
          await user.save();

          logger.info(`[SAAS] Cobrança automática de sinais executada para o usuário ${user._id}: ${cost} créditos descontados.`);
        } catch (err) {
          logger.error(`[SAAS] Erro ao processar cobrança do usuário ${user._id}: ${err.message}`);
        }
      }
    }
  }
}

export const saasManager = new SaasManager();
