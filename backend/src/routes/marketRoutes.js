import express from 'express';
import * as marketController from '../controllers/marketController.js';
import { apiLimiter } from '../middlewares/rateLimiter.js';

const router = express.Router();

router.get('/health', marketController.getHealth);
router.get('/price/:symbol', apiLimiter, marketController.getPrice);
router.get('/analyze/:symbol', apiLimiter, marketController.getAnalyze);
router.get('/scan', apiLimiter, marketController.getScan);
router.get('/score', apiLimiter, marketController.getScore);

export default router;
