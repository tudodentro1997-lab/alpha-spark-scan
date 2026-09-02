import Stripe from 'stripe';
import { config } from '../config/env.js';
import { User } from '../models/User.js';
import { UserCredit } from '../models/UserCredit.js';
import { CreditTransaction } from '../models/CreditTransaction.js';
import logger from '../utils/logger.js';
import { PLAN_LIMITS } from '../config/saasRules.js';

let stripe;
if (config.stripeSecretKey) {
  stripe = new Stripe(config.stripeSecretKey);
}

class StripeService {
  isConfigured() {
    return !!stripe;
  }

  async createCheckoutSession(userId, email, priceId, mode = 'subscription') {
    if (!this.isConfigured()) throw new Error('Stripe não está configurado.');

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      customer_email: email,
      client_reference_id: userId,
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      mode: mode, // 'subscription' or 'payment'
      success_url: `${config.corsOrigin}/?payment=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${config.corsOrigin}/?payment=canceled`,
    });

    return session.url;
  }

  async handleWebhook(body, signature) {
    if (!this.isConfigured()) throw new Error('Stripe não está configurado.');

    let event;
    try {
      event = stripe.webhooks.constructEvent(body, signature, config.stripeWebhookSecret);
    } catch (err) {
      logger.error(`⚠️ Webhook signature verification failed: ${err.message}`);
      throw err;
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object;
      await this.fulfillOrder(session);
    } else if (event.type === 'invoice.payment_succeeded') {
      const invoice = event.data.object;
      if (invoice.subscription) {
        const user = await User.findOne({ subscriptionId: invoice.subscription });
        if (user) {
          user.planStatus = 'active';
          await user.save();
          if (user.plano && user.plano !== 'free') {
            await this.updatePlanCredits(user._id, user.plano.toUpperCase());
            logger.info(`[STRIPE] Faturamento recorrente pago. Créditos mensais renovados para ${user.email}.`);
          }
        }
      }
    } else if (event.type === 'customer.subscription.deleted') {
      const subscription = event.data.object;
      const user = await User.findOne({ subscriptionId: subscription.id });
      if (user) {
        user.plano = 'free';
        user.planStatus = 'canceled';
        user.subscriptionId = null;
        user.subscriptionRenewsAt = null;
        await user.save();
        await this.updatePlanCredits(user._id, 'FREE');
        logger.info(`[STRIPE] Assinatura cancelada/expirada. Usuário ${user.email} rebaixado para plano FREE.`);
      }
    } else if (event.type === 'customer.subscription.updated') {
      const subscription = event.data.object;
      const user = await User.findOne({ subscriptionId: subscription.id });
      if (user) {
        user.planStatus = subscription.status;
        user.subscriptionRenewsAt = new Date(subscription.current_period_end * 1000);
        await user.save();
        logger.info(`[STRIPE] Assinatura de ${user.email} atualizada. Novo status: ${subscription.status}`);
      }
    }

    return { received: true };
  }

  async verifySessionAndFulfill(sessionId, currentUser) {
    if (!this.isConfigured()) throw new Error('Stripe não está configurado.');

    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (!session) throw new Error('Sessão não encontrada no Stripe.');

    // SECURITY: Valida que a sessão de pagamento pertence ao usuário autenticado
    const sessionUserId = session.client_reference_id;
    if (!currentUser || (currentUser.uid !== sessionUserId && currentUser._id?.toString() !== sessionUserId)) {
      logger.warn(`[STRIPE] Tentativa de verificação não autorizada da sessão ${sessionId} pelo usuário ${currentUser?.email}`);
      throw new Error('Acesso negado: a sessão de pagamento pertence a outro usuário.');
    }

    if (session.payment_status === 'paid') {
      await this.fulfillOrder(session);
      
      // Retorna os dados atualizados do usuário para o frontend poder refletir
      const userId = session.client_reference_id;
      const user = await User.findOne({
        $or: [
          { uid: userId },
          ...(userId && /^[0-9a-fA-F]{24}$/.test(userId) ? [{ _id: userId }] : [])
        ]
      });
      if (user) {
        const wallet = await UserCredit.findOne({ userId: user._id });
        const creditBalance = wallet ? (wallet.monthlyCredits + wallet.purchasedCredits) : 0;
        return { 
          success: true, 
          status: 'paid',
          user: {
            email: user.email,
            name: user.name,
            plano: user.plano,
            creditBalance
          }
        };
      }
      return { success: true, status: 'paid' };
    }

    return { success: false, status: session.payment_status };
  }

  async fulfillOrder(session) {
    const userId = session.client_reference_id;
    if (!userId) {
      logger.error('Nenhum client_reference_id na sessão do Stripe.');
      return;
    }

    const stripeSessionId = String(session.id || '').trim();
    const user = await User.findOne({
      $or: [
        { uid: userId },
        ...(userId && /^[0-9a-fA-F]{24}$/.test(userId) ? [{ _id: userId }] : [])
      ]
    });
    if (!user) {
      logger.error(`Usuário não encontrado para o ID: ${userId}`);
      return;
    }

    // Identificar o que foi comprado através da sessão (recuperando os line items)
    const lineItems = await stripe.checkout.sessions.listLineItems(session.id);
    const priceId = lineItems.data[0]?.price?.id;

    if (!priceId) {
      logger.error('Nenhum priceId encontrado na sessão do Stripe.');
      return;
    }

    logger.info(`Compra finalizada para ${user.email}. PriceID: ${priceId}`);

    const isPlus = [
      config.stripePrices.plus,
      config.stripePrices.plus_quarterly,
      config.stripePrices.plus_annual
    ].includes(priceId);

    const isPro = [
      config.stripePrices.pro,
      config.stripePrices.pro_quarterly,
      config.stripePrices.pro_annual
    ].includes(priceId);

    const isUltra = [
      config.stripePrices.ultra,
      config.stripePrices.ultra_quarterly,
      config.stripePrices.ultra_annual
    ].includes(priceId);

    let bonus = 0;
    if (priceId === config.stripePrices.plus_quarterly) {
      bonus = 100;
    } else if (priceId === config.stripePrices.plus_annual) {
      bonus = 140;
    } else if (priceId === config.stripePrices.pro_quarterly) {
      bonus = 150;
    } else if (priceId === config.stripePrices.pro_annual) {
      bonus = 210;
    } else if (priceId === config.stripePrices.ultra_quarterly) {
      bonus = 200;
    } else if (priceId === config.stripePrices.ultra_annual) {
      bonus = 280;
    }

    let grantedAmount = 0;
    let featureUsed = 'stripe_checkout';

    if (isPlus) {
      grantedAmount = bonus;
      featureUsed = 'plano_plus';
    } else if (isPro) {
      grantedAmount = bonus;
      featureUsed = 'plano_pro';
    } else if (isUltra) {
      grantedAmount = bonus;
      featureUsed = 'plano_ultra';
    } else if (priceId === config.stripePrices.credits100) {
      grantedAmount = 100;
      featureUsed = 'creditos_100';
    } else if (priceId === config.stripePrices.credits300) {
      grantedAmount = 300;
      featureUsed = 'creditos_300';
    } else if (priceId === config.stripePrices.credits500) {
      grantedAmount = 500;
      featureUsed = 'creditos_500';
    } else if (priceId === config.stripePrices.credits1500) {
      grantedAmount = 1500;
      featureUsed = 'creditos_1500';
    } else {
      logger.error(`Price ID desconhecido: ${priceId}`);
      return;
    }

    // 1. Tentar criar o marcador de compra no Ledger primeiro para garantir a idempotência
    let ledgerTx;
    if (stripeSessionId) {
      try {
        ledgerTx = await CreditTransaction.create({
          userId: user._id,
          type: 'purchase',
          amount: grantedAmount,
          featureUsed,
          referenceId: stripeSessionId
        });
      } catch (err) {
        if (err.code === 11000) {
          logger.info(`[STRIPE] Sessao ${stripeSessionId} ja processada (E11000). Ignorando.`);
          return;
        }
        throw err;
      }
    }

    // 2. Aplicar os benefícios
    try {
      if (isPlus) {
        user.plano = 'plus';
        await this.updatePlanCredits(user._id, 'PLUS', bonus);
      } else if (isPro) {
        user.plano = 'pro';
        await this.updatePlanCredits(user._id, 'PRO', bonus);
      } else if (isUltra) {
        user.plano = 'ultra';
        await this.updatePlanCredits(user._id, 'ULTRA', bonus);
      } else if (priceId === config.stripePrices.credits100) {
        await this.addCredits(user._id, 100);
      } else if (priceId === config.stripePrices.credits300) {
        await this.addCredits(user._id, 300);
      } else if (priceId === config.stripePrices.credits500) {
        await this.addCredits(user._id, 500);
      } else if (priceId === config.stripePrices.credits1500) {
        await this.addCredits(user._id, 1500);
      }

      if (session.subscription) {
        user.subscriptionId = session.subscription;
        user.planStatus = 'active';
        try {
          const sub = await stripe.subscriptions.retrieve(session.subscription);
          user.subscriptionRenewsAt = new Date(sub.current_period_end * 1000);
        } catch (err) {
          logger.warn(`[STRIPE] Falha ao buscar data de renovação da assinatura ${session.subscription}: ${err.message}`);
        }
      }

      await user.save();
      logger.info(`Benefícios aplicados com sucesso para ${user.email}.`);
    } catch (err) {
      logger.error(`[STRIPE] Falha ao salvar beneficios para ${user.email}. Removendo marcador do ledger.`);
      if (ledgerTx) {
        await CreditTransaction.deleteOne({ _id: ledgerTx._id });
      }
      throw err;
    }
  }

  async updatePlanCredits(userId, planName, bonusCredits = 0) {
    const limits = PLAN_LIMITS[planName];
    if (!limits) return;

    let wallet = await UserCredit.findOne({ userId });

    if (!wallet) {
      await UserCredit.create({
        userId,
        monthlyCredits: limits.monthlyCredits,
        dailyCredits: limits.dailyCredits || 20,
        purchasedCredits: bonusCredits,
        lastDailyReset: new Date()
      });
    } else {
      wallet.monthlyCredits = limits.monthlyCredits;
      wallet.dailyCredits = limits.dailyCredits || 20;
      if (bonusCredits > 0) {
        wallet.purchasedCredits += bonusCredits;
      }
      await wallet.save();
    }
  }

  async addCredits(userId, amount) {
    let wallet = await UserCredit.findOne({ userId });
    if (!wallet) {
      wallet = await UserCredit.create({ userId, monthlyCredits: 0, purchasedCredits: amount });
    } else {
      wallet.purchasedCredits += amount;
      await wallet.save();
    }
  }

  getStripeInstance() {
    return stripe;
  }
}

export const stripeService = new StripeService();
