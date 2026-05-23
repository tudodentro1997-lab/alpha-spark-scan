import express from 'express';
import * as marketController from '../controllers/marketController.js';
import { requireAuth } from '../middlewares/auth.js';
import { apiLimiter } from '../middlewares/rateLimiter.js';

const router = express.Router();

router.get('/health', marketController.getHealth);
router.get('/analyze', apiLimiter, marketController.getAnalyze);
router.post('/chart-screenshot', requireAuth, apiLimiter, marketController.postChartScreenshotAnalysis);
router.get('/overview', apiLimiter, marketController.getOverview);
router.get('/score', apiLimiter, marketController.getScore);
router.get('/signal-metrics', apiLimiter, marketController.getSignalMetricsController);
router.get('/scan-icos', apiLimiter, marketController.getScanICOs);
router.get('/price/:symbol', apiLimiter, marketController.getPrice);
router.get('/candles/:symbol', apiLimiter, marketController.getCandles);
router.get('/exchange-info', apiLimiter, marketController.getExchangeInfo);
router.get('/scan', apiLimiter, marketController.getScan);
router.get('/news', apiLimiter, marketController.getNews);
router.get('/fundamental', apiLimiter, marketController.getFundamentalAnalysis);
router.get('/logs', marketController.getLogs);

export default router;
