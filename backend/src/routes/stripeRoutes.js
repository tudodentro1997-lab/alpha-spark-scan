import express from 'express';
import * as stripeController from '../controllers/stripeController.js';
import { requireAuth } from '../middlewares/auth.js';
import { apiLimiter, webhookLimiter } from '../middlewares/rateLimiter.js';
import { validateBody } from '../middlewares/validateBody.js';
import { checkoutSchema } from '../middlewares/inputSchemas.js';

const router = express.Router();

router.post('/create-checkout-session', apiLimiter, requireAuth, validateBody(checkoutSchema), stripeController.createCheckoutSession);
router.get('/verify-session', requireAuth, stripeController.verifySession);

// O webhook não pode ter o authMiddleware porque é o Stripe que chama, não o usuário logado
// Também precisaremos garantir que o express receba o raw body para o webhook, isso é feito no app.js
// SECURITY: webhookLimiter aplicado para proteção contra flood
router.post('/webhook', webhookLimiter, express.raw({ type: 'application/json' }), stripeController.webhook);

export default router;
