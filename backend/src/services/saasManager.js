import { UserCredit } from '../models/UserCredit.js';
import { CreditTransaction } from '../models/CreditTransaction.js';
import { User } from '../models/User.js';
import { Settings } from '../models/Settings.js';
// Importação fictícia do modelo de conta de exchange, ajuste conforme o seu modelo real
// import { ExchangeAccount } from '../models/ExchangeAccount.js';
import { PLAN_LIMITS, FEATURE_COSTS } from '../config/saasRules.js';
import logger from '../utils/logger.js';

class SaasManager {

  /**
   * Verifica se virou o dia e adiciona créditos diários ao saldo do usuário.
   * Os créditos diários ACUMULAM no saldo, não resetam.
   */
  async refreshDailyCredits(wallet, userId) {
    if (!wallet) return wallet;

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    // Se o lastDailyReset for menor que hojeStart, tentamos aplicar de forma atômica!
    if (!wallet.lastDailyReset || new Date(wallet.lastDailyReset) < todayStart) {
      // 1. Busca o plano do usuário para saber quantos créditos diários ganha
      const user = await User.findById(userId);
      const userPlan = (user?.plano || 'free').toUpperCase();
      const planLimits = PLAN_LIMITS[userPlan] || PLAN_LIMITS['FREE'];
      const dailyLimit = planLimits.dailyCredits || 20;

      const refId = `daily-${todayStart.toISOString().slice(0, 10)}`;

      // 2. Tentar criar a transação de ledger primeiro para garantir a idempotência
      let ledgerTx;
      try {
        ledgerTx = await CreditTransaction.create({
          userId,
          type: 'daily_reset',
          amount: dailyLimit,
          featureUsed: 'daily_bonus_reset',
          referenceId: refId
        });
      } catch (err) {
        if (err.code === 11000) {
          logger.info(`[SAAS] Reset diário já realizado para o usuário ${userId} hoje.`);
          return await UserCredit.findOne({ userId });
        }
        throw err;
      }

      // 3. Define dailyCredits de forma atômica no banco (não incrementa, define com o valor do plano)
      const updatedWallet = await UserCredit.findOneAndUpdate(
        { 
          userId,
          $or: [
            { lastDailyReset: { $lt: todayStart } },
            { lastDailyReset: { $exists: false } },
            { lastDailyReset: null }
          ]
        },
        {
          $set: { 
            dailyCredits: dailyLimit,
            lastDailyReset: now 
          }
        },
        { new: true }
      );

      if (updatedWallet) {
        logger.info(`[SAAS] Reset diário: dailyCredits definidos para ${dailyLimit} para o usuário ${userId} (ledgTx: ${refId}).`);
        return updatedWallet;
      } else {
        // Se falhou ao atualizar a carteira de forma atômica (outra req passou na frente),
        // removemos a transação do ledger para não ficar inconsistente.
        logger.warn(`[SAAS] Carteira já atualizada concorrentemente para ${userId}. Revertendo transação do ledger.`);
        await CreditTransaction.deleteOne({ _id: ledgerTx._id });
        return await UserCredit.findOne({ userId });
      }
    }

    return wallet;
  }

  async getOrCreateWallet(userId, planName = 'free') {
    const rawPlan = String(planName || 'free').toUpperCase();
    const planLimits = PLAN_LIMITS[rawPlan] || PLAN_LIMITS['FREE'];

    let wallet = await UserCredit.findOne({ userId });
    if (!wallet) {
      wallet = await UserCredit.create({
        userId,
        monthlyCredits: planLimits.monthlyCredits !== undefined ? planLimits.monthlyCredits : 0,
        dailyCredits: planLimits.dailyCredits !== undefined ? planLimits.dailyCredits : 0,
        purchasedCredits: 0,
        lastDailyReset: new Date()
      });
      logger.info(`[SAAS] Carteira criada para ${userId} com plano ${rawPlan} (mensal: ${wallet.monthlyCredits}, diario: ${wallet.dailyCredits}).`);
    } else {
      // Se a carteira já existe, mas o reset diário ficou para trás, atualiza
      wallet = await this.refreshDailyCredits(wallet, userId);
    }
    return wallet;
  }

  /**
   * Tenta consumir créditos do usuário para uma determinada feature.
   * Lança erro caso não haja saldo.
   */
  async consumeCredits(userId, featureName, referenceId = null) {
    const cost = FEATURE_COSTS[featureName];
    if (cost === undefined) {
      throw new Error(`Feature desconhecida no sistema de custos: ${featureName}`);
    }

    // Se custo zero, apenas permite
    if (cost === 0) return { cost: 0, deductDaily: 0, deductMonthly: 0, deductPurchased: 0, referenceId };

    const user = await User.findById(userId);
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@alphaspark.com').toLowerCase();
    if (user && user.email && (user.email.toLowerCase() === adminEmail || user.plano === 'admin' || user.isAdmin)) {
      return { cost: 0, deductDaily: 0, deductMonthly: 0, deductPurchased: 0, referenceId };
    }

    // Carrega a carteira, cria se não existir (para retrocompatibilidade)
    let wallet = await this.getOrCreateWallet(userId, user?.plano);

    const totalBalance = (wallet.dailyCredits || 0) + (wallet.monthlyCredits || 0) + (wallet.purchasedCredits || 0);
    if (totalBalance < cost) {
      const error = new Error('Saldo de Nexus Credits insuficiente.');
      error.code = 'INSUFFICIENT_CREDITS';
      error.required = cost;
      error.balance = totalBalance;
      throw error;
    }

    // SECURITY: Débito ATÔMICO via findOneAndUpdate para prevenir race conditions.
    // Calcula split: primeiro do daily, depois do mensal, restante do avulso.
    const deductDaily = Math.min(wallet.dailyCredits || 0, cost);
    let remaining = cost - deductDaily;
    const deductMonthly = Math.min(wallet.monthlyCredits || 0, remaining);
    remaining -= deductMonthly;
    const deductPurchased = Math.min(wallet.purchasedCredits || 0, remaining);
    remaining -= deductPurchased;

    if (remaining > 0) {
      const error = new Error('Saldo de Nexus Credits insuficiente.');
      error.code = 'INSUFFICIENT_CREDITS';
      error.required = cost;
      error.balance = totalBalance;
      throw error;
    }

    const updated = await UserCredit.findOneAndUpdate(
      {
        userId,
        dailyCredits: { $gte: deductDaily },
        monthlyCredits: { $gte: deductMonthly },
        purchasedCredits: { $gte: deductPurchased }
      },
      {
        $inc: {
          dailyCredits: -deductDaily,
          monthlyCredits: -deductMonthly,
          purchasedCredits: -deductPurchased
        }
      },
      { new: true }
    );

    if (!updated) {
      // Race condition detectada: saldo mudou entre a leitura e a escrita
      const error = new Error('Saldo de Nexus Credits insuficiente.');
      error.code = 'INSUFFICIENT_CREDITS';
      error.required = cost;
      error.balance = 0;
      throw error;
    }

    await CreditTransaction.create({
      userId,
      type: 'usage',
      amount: -cost,
      featureUsed: featureName,
      referenceId
    });

    logger.info(`[SAAS] Usuário ${userId} consumiu ${cost} créditos em ${featureName}. Saldo restante: daily=${updated.dailyCredits}, monthly=${updated.monthlyCredits}, purchased=${updated.purchasedCredits}`);
    return { cost, deductDaily, deductMonthly, deductPurchased, referenceId };
  }

  async refundCredits(userId, usage, reason = 'feature_failed') {
    if (!usage?.cost || usage.cost <= 0) return false;
    const refundReference = usage.referenceId ? `refund-${usage.referenceId}` : null;
    if (refundReference) {
      const existing = await CreditTransaction.findOne({ type: 'adjustment', referenceId: refundReference });
      if (existing) return false;
    }

    const wallet = await UserCredit.findOne({ userId });
    if (!wallet) return false;
    wallet.dailyCredits = (wallet.dailyCredits || 0) + Number(usage.deductDaily || 0);
    wallet.monthlyCredits = (wallet.monthlyCredits || 0) + Number(usage.deductMonthly || 0);
    wallet.purchasedCredits = (wallet.purchasedCredits || 0) + Number(usage.deductPurchased || 0);
    await wallet.save();

    await CreditTransaction.create({
      userId,
      type: 'adjustment',
      amount: usage.cost,
      featureUsed: reason,
      referenceId: refundReference
    });
    logger.info(`[SAAS] Estorno de ${usage.cost} creditos para ${userId}: ${reason}`);
    return true;
  }

  /**
   * Retorna o saldo atual (já concedendo créditos diários se virou o dia)
   */
  async getBalance(userId) {
    let wallet = await UserCredit.findOne({ userId });
    if (!wallet) return { dailyCredits: 0, monthlyCredits: 0, purchasedCredits: 0, total: 0 };

    // Concede créditos diários se virou o dia
    wallet = await this.refreshDailyCredits(wallet, userId);

    return {
      dailyCredits: wallet.dailyCredits || 0,
      monthlyCredits: wallet.monthlyCredits || 0,
      purchasedCredits: wallet.purchasedCredits || 0,
      total: (wallet.dailyCredits || 0) + (wallet.monthlyCredits || 0) + (wallet.purchasedCredits || 0)
    };
  }

  /**
   * Adiciona créditos avulsos (compra)
   */
  async addPurchasedCredits(userId, amount, referenceId = null) {
    let wallet = await UserCredit.findOne({ userId });
    if (!wallet) {
       // Se o usuário não tem carteira, cria
       wallet = await UserCredit.create({ userId, dailyCredits: 0, monthlyCredits: 0, purchasedCredits: amount });
    } else {
       wallet.purchasedCredits += amount;
       await wallet.save();
    }

    await CreditTransaction.create({
      userId,
      type: 'purchase',
      amount,
      referenceId
    });

    return wallet;
  }

  /**
   * Valida se o usuário pode ativar a execução automática da Nexus (Checklist ULTRA)
   */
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
