import express from 'express';
import * as marketController from '../controllers/marketController.js';
import { authMiddleware } from '../middlewares/auth.js';
import { apiLimiter } from '../middlewares/rateLimiter.js';

const router = express.Router();

// Public health check
router.get('/health', (req, res) => {
  res.json({
    status: "ok",
    serverTime: Date.now()
  });
});

// Protected Analysis
router.get('/analyze', authMiddleware, marketController.getAnalyze);

// Market Overview
router.get('/overview', apiLimiter, marketController.getOverview);

// Market Score
router.get('/score', apiLimiter, marketController.getScore);

// Other routes
router.get('/price/:symbol', apiLimiter, marketController.getPrice);
router.get('/scan', apiLimiter, marketController.getScan);

export default router;
