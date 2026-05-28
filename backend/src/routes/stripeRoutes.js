import express from 'express';
import * as stripeController from '../controllers/stripeController.js';
import { authMiddleware } from '../middlewares/auth.js';
import { apiLimiter } from '../middlewares/rateLimiter.js';

const router = express.Router();

router.post('/create-checkout-session', apiLimiter, authMiddleware, stripeController.createCheckoutSession);
router.get('/verify-session', authMiddleware, stripeController.verifySession);

// O webhook não pode ter o authMiddleware porque é o Stripe que chama, não o usuário logado
// Também precisaremos garantir que o express receba o raw body para o webhook, isso é feito no server.js
router.post('/webhook', express.raw({ type: 'application/json' }), stripeController.webhook);

export default router;
