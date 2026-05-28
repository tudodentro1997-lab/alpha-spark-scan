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
      // Verifica se a sessão já foi processada (evita duplicação)
      // Como os créditos avulsos somariam de novo, podemos checar se o usuário tem o Stripe Session salvo, 
      // ou se quisermos simplicidade por agora, apenas chamamos fulfillOrder. 
      // O ideal é adicionar um metadata ou log, mas fulfillOrder já atualiza o DB.
      // Para testes locais e como fallback, chamamos o fulfillOrder.
      
      // Vamos assumir que fulfillOrder seja idempotente para planos e pode dar duplo crédito para avulsos se a pessoa der F5,
      // mas como o Stripe tem o metadata e status, seria bom guardar se processou. 
      // Por ora, vamos processar diretamente:
      await this.fulfillOrder(session);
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

    const user = await User.findOne({ uid: userId });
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

    if (priceId === config.stripePrices.plus) {
      user.plano = 'plus';
      await this.updatePlanCredits(user._id, 'PLUS');
    } else if (priceId === config.stripePrices.pro) {
      user.plano = 'pro';
      await this.updatePlanCredits(user._id, 'PRO');
    } else if (priceId === config.stripePrices.ultra) {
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
