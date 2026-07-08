import express from 'express';
import * as marketController from '../controllers/marketController.js';
import { requireAdmin, requireAuth } from '../middlewares/auth.js';
import { apiLimiter } from '../middlewares/rateLimiter.js';
import { requireCredits } from '../middlewares/saasCreditMiddleware.js';

const router = express.Router();

router.get('/health', marketController.getHealth);
// Busca Manual (Custo: 10 créditos)
router.get('/analyze', requireAuth, requireCredits('analise_simples', { refundOnFailure: true }), apiLimiter, marketController.getAnalyze);
// Sinal por Print (Custo: 15 créditos)
router.post('/chart-screenshot', requireAuth, requireCredits('sinal_print', { refundOnFailure: true }), apiLimiter, marketController.postChartScreenshotAnalysis);
router.get('/overview', apiLimiter, marketController.getOverview);
router.get('/score', apiLimiter, marketController.getScore);
router.get('/signal-metrics', apiLimiter, marketController.getSignalMetricsController);
router.get('/radar-audit', requireAuth, apiLimiter, marketController.getRadarAuditReport);
router.get('/autoscan-audit', requireAuth, apiLimiter, marketController.getAutoScanAuditReport);
// Scanner de ICOs (Custo: 30 créditos)
router.get('/scan-icos', requireAuth, requireCredits('scan_icos', { refundOnFailure: true }), apiLimiter, marketController.getScanICOs);
router.get('/price/:symbol', apiLimiter, marketController.getPrice);
router.get('/candles/:symbol', apiLimiter, marketController.getCandles);
router.get('/exchange-info', apiLimiter, marketController.getExchangeInfo);
// Varredura Automatica (Custo: 20 creditos)
router.get('/scan', requireAuth, requireCredits('scan_simples', { refundOnFailure: true }), apiLimiter, marketController.getScan);
// Feed compartilhado do Autoscan de 15 minutos (consulta sem consumo de creditos)
router.get('/auto-signals', requireAuth, apiLimiter, marketController.getAutoSignals);
router.post('/auto-signals/unlock', requireAuth, apiLimiter, marketController.unlockAutoSignal);
router.get('/opportunities', requireAuth, apiLimiter, marketController.getOpportunities);
router.post('/opportunities/unlock', requireAuth, apiLimiter, marketController.unlockOpportunity);
router.get('/pattern-hunter', requireAuth, apiLimiter, marketController.getPatternHunterCards);
router.post('/pattern-hunter/unlock', requireAuth, apiLimiter, marketController.unlockPatternHunterCard);
router.get('/pattern-hunter/analysis/:id', requireAuth, apiLimiter, marketController.getPatternHunterAnalysis);
router.get('/news', apiLimiter, marketController.getNews);
router.get('/fundamental', requireAuth, requireCredits('analise_fundamental', { refundOnFailure: true }), apiLimiter, marketController.getFundamentalAnalysis);
router.get('/fundamental-entry', requireAuth, requireCredits('analise_simples', { refundOnFailure: true }), apiLimiter, marketController.getFundamentalEntryAnalysis);
router.get('/fundamental-scan', requireAuth, requireCredits('scan_fundamental', { refundOnFailure: true }), apiLimiter, marketController.getFundamentalScan);
router.get('/logs', requireAdmin, marketController.getLogs);

export default router;
