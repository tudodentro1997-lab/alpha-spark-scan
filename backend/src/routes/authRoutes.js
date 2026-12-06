import express from 'express';
import * as authController from '../controllers/authController.js';
import { authLimiter, authIngressLimiter, isDedicatedAuthRoute } from '../middlewares/rateLimiter.js';
import { requireAuth } from '../middlewares/auth.js';
import { requireDatabase } from '../middlewares/database.js';
import { validateBody } from '../middlewares/validateBody.js';
import {
  loginSchema,
  registerSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  verifyOTPSchema,
  sendCodeSchema,
  googleLoginSchema,
  activeSegmentSchema,
  toggleSchema
} from '../middlewares/inputSchemas.js';

const router = express.Router();
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

router.use(requireDatabase);
router.use((req, res, next) => isDedicatedAuthRoute(req) ? authIngressLimiter(req, res, next) : next());

router.post('/register', authLimiter, validateBody(registerSchema), authController.register);
router.post('/login', authLimiter, validateBody(loginSchema), authController.login);
router.post('/send-code', authLimiter, validateBody(sendCodeSchema), authController.sendCode);
router.post('/verify-code', authLimiter, validateBody(verifyOTPSchema), authController.verifyOTP);
router.post('/forgot-password', authLimiter, validateBody(forgotPasswordSchema), authController.forgotPassword);
router.post('/reset-password', authLimiter, validateBody(resetPasswordSchema), authController.resetPassword);
router.post('/google', authLimiter, validateBody(googleLoginSchema), authController.googleLogin);
router.post('/logout', requireAuth, authController.logout);
router.get('/me', requireAuth, authController.getMe);
router.patch('/me/onboarding', requireAuth, authController.updateOnboarding);
router.get('/wallet', requireAuth, authController.getWallet);
router.post('/me/auto-signals/toggle', requireAuth, validateBody(toggleSchema), authController.toggleAutoSignals);
router.post('/me/alpha-radar/toggle', requireAuth, validateBody(toggleSchema), authController.toggleAlphaRadar);
router.post('/me/active-segment', requireAuth, validateBody(activeSegmentSchema), authController.updateActiveSegment);
router.post('/refresh', authController.refreshToken);

export default router;
