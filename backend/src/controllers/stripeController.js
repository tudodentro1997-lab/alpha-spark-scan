import { stripeService } from '../services/stripeService.js';
import { sendSuccess, sendError } from '../utils/response.js';
import { config } from '../config/env.js';

export const createCheckoutSession = async (req, res) => {
  try {
    const { planType } = req.body; // 'plus', 'pro', 'ultra', 'credits50'
    const user = req.user;

    if (!user) {
      return sendError(res, new Error('Não autorizado'), 401);
    }

    let priceId;
    let mode = 'subscription';

    switch (planType) {
      case 'plus': priceId = config.stripePrices.plus; break;
      case 'plus_quarterly': priceId = config.stripePrices.plus_quarterly; break;
      case 'plus_annual': priceId = config.stripePrices.plus_annual; break;
      case 'pro': priceId = config.stripePrices.pro; break;
      case 'pro_quarterly': priceId = config.stripePrices.pro_quarterly; break;
      case 'pro_annual': priceId = config.stripePrices.pro_annual; break;
      case 'ultra': priceId = config.stripePrices.ultra; break;
      case 'ultra_quarterly': priceId = config.stripePrices.ultra_quarterly; break;
      case 'ultra_annual': priceId = config.stripePrices.ultra_annual; break;
      case 'credits100': 
        priceId = config.stripePrices.credits100; mode = 'payment'; break;
      case 'credits300': 
        priceId = config.stripePrices.credits300; mode = 'payment'; break;
      case 'credits500': 
        priceId = config.stripePrices.credits500; mode = 'payment'; break;
      case 'credits1500': 
        priceId = config.stripePrices.credits1500; mode = 'payment'; break;
      default:
        return sendError(res, new Error('Plano inválido'), 400);
    }

    if (!priceId) {
      return sendError(res, new Error('Produto não configurado no Stripe. Rode o setupStripe.js'), 500);
    }

    const subject = user.userId ? `user:${user.userId}` : user.uid;
    const url = await stripeService.createCheckoutSession(subject, user.email, priceId, mode);
    sendSuccess(res, { url });
  } catch (error) {
    sendError(res, error, 400);
  }
};

export const webhook = async (req, res) => {
  const signature = req.headers['stripe-signature'];
  
  try {
    // req.body tem que ser raw buffer para o webhook do Stripe funcionar!
    // O express já lidará com isso se configurarmos corretamente no server.js
    await stripeService.handleWebhook(req.body, signature);
    res.json({ received: true });
  } catch (err) {
    const invalid = err.type === 'StripeSignatureVerificationError' || err.statusCode === 400;
    res.status(invalid ? 400 : 503).json({ received: false, error: invalid ? 'INVALID_PAYMENT_EVENT' : 'PAYMENT_PROCESSING_UNAVAILABLE' });
  }
};

export const verifySession = async (req, res) => {
  try {
    const { session_id } = req.query;
    if (!session_id) {
      return sendError(res, new Error('session_id is required'), 400);
    }
    
    const result = await stripeService.verifySessionAndFulfill(session_id, req.user);
    sendSuccess(res, result);
  } catch (err) {
    sendError(res, err, 400);
  }
};
