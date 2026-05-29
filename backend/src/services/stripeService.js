import Stripe from 'stripe';
import { config } from '../config/env.js';
import { User } from '../models/User.js';
import { UserCredit } from '../models/UserCredit.js';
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
    }

    return { received: true };
  }

  async verifySessionAndFulfill(sessionId) {
    if (!this.isConfigured()) throw new Error('Stripe não está configurado.');

    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (!session) throw new Error('Sessão não encontrada no Stripe.');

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

    if (isPlus) {
      user.plano = 'plus';
      await this.updatePlanCredits(user._id, 'PLUS');
    } else if (isPro) {
      user.plano = 'pro';
      await this.updatePlanCredits(user._id, 'PRO');
    } else if (isUltra) {
      user.plano = 'ultra';
      await this.updatePlanCredits(user._id, 'ULTRA');
    } else if (priceId === config.stripePrices.credits100) {
      await this.addCredits(user._id, 100);
    } else if (priceId === config.stripePrices.credits300) {
      await this.addCredits(user._id, 300);
    } else if (priceId === config.stripePrices.credits500) {
      await this.addCredits(user._id, 500);
    } else if (priceId === config.stripePrices.credits1500) {
      await this.addCredits(user._id, 1500);
    } else {
      logger.error(`Price ID desconhecido: ${priceId}`);
      return;
    }

    await user.save();
    logger.info(`Benefícios aplicados com sucesso para ${user.email}.`);
  }

  async updatePlanCredits(userId, planName) {
    const limits = PLAN_LIMITS[planName];
    if (!limits) return;

    let wallet = await UserCredit.findOne({ userId });
    if (!wallet) {
      await UserCredit.create({
        userId,
        monthlyCredits: limits.monthlyCredits,
        purchasedCredits: 0
      });
    } else {
      wallet.monthlyCredits = limits.monthlyCredits;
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
}

export const stripeService = new StripeService();
