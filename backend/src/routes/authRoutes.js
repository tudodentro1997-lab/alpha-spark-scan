import express from 'express';
import * as authController from '../controllers/authController.js';
import { authLimiter } from '../middlewares/rateLimiter.js';
import { requireAuth } from '../middlewares/auth.js';

const router = express.Router();

router.post('/register', authLimiter, authController.register);
router.post('/login', authLimiter, authController.login);
router.post('/send-code', authLimiter, authController.sendCode);
router.post('/verify-code', authLimiter, authController.verifyOTP);
router.post('/forgot-password', authLimiter, authController.forgotPassword);
router.post('/reset-password', authLimiter, authController.resetPassword);
router.post('/google', authLimiter, authController.googleLogin);
router.post('/logout', authController.logout);
router.get('/me', requireAuth, authController.getMe);
router.patch('/me/onboarding', requireAuth, authController.updateOnboarding);
router.get('/me/whatsapp-alerts', requireAuth, authController.getWhatsappAlerts);
router.patch('/me/whatsapp-alerts', requireAuth, authController.updateWhatsappAlerts);
router.get('/wallet', requireAuth, authController.getWallet);
router.post('/me/auto-signals/toggle', requireAuth, authController.toggleAutoSignals);
router.post('/me/alpha-radar/toggle', requireAuth, authController.toggleAlphaRadar);
router.post('/me/active-segment', requireAuth, authController.updateActiveSegment);

export default router;
