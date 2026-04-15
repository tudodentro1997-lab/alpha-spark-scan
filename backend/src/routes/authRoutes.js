import express from 'express';
import * as authController from '../controllers/authController.js';
import { authLimiter } from '../middlewares/rateLimiter.js';

const router = express.Router();

router.post('/register', authLimiter, authController.register);
router.post('/login', authLimiter, authController.login);
router.post('/send-code', authController.sendCode);
router.post('/verify-code', authController.verifyOTP);

export default router;
