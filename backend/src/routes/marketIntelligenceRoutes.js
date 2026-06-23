/**
 * Market Intelligence Routes
 * API endpoints for Multi-Market unified analysis
 */

import express from 'express';
import { getAnalyze } from '../controllers/marketIntelligenceController.js';
import { requireAuth } from '../middlewares/auth.js';
import { apiLimiter } from '../middlewares/rateLimiter.js';

const router = express.Router();

// GET /api/market-intelligence/analyze - Protected by authentication & rate limiter
router.get('/analyze', requireAuth, apiLimiter, getAnalyze);

export default router;
