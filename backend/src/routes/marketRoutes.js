import express from 'express';
import * as marketController from '../controllers/marketController.js';
import { requireAdmin, requireAuth } from '../middlewares/auth.js';
import { apiLimiter, analysisLimiter } from '../middlewares/rateLimiter.js';
import { requireCredits } from '../middlewares/saasCreditMiddleware.js';
import { setCustomTimeout } from '../middlewares/timeoutMiddleware.js';
import { requireSaasFeature } from '../middlewares/saasGate.js';
import { isAdminUser } from '../middlewares/auth.js';
import { exchange } from '../services/exchange.js';
import { createChartSnapshotController, createChartSnapshotService } from '../services/quant/chartSnapshotService.js';
import { sharedChartCandles } from '../services/quant/sharedChartCandles.js';
import { kronosObserver, kronosEnabled } from '../services/quant/kronosObserver.js';
import { createKronosController } from '../services/quant/kronosController.js';

const router = express.Router();
const kronos = createKronosController({ jobs: kronosObserver, enabled: kronosEnabled, adminCheck: isAdminUser,
  normalizeSymbol: (symbol, market) => exchange.normalizeSymbol(symbol, market) });
// Internal observational trial until paid-analysis entitlement is bound to a job.
router.post('/kronos/jobs', requireAuth, requireAdmin, analysisLimiter, requireSaasFeature('nexusAssistido'), kronos.create);
router.get('/kronos/jobs/:id', requireAuth, requireAdmin, apiLimiter, requireSaasFeature('nexusAssistido'), kronos.get);
const chartSnapshot = createChartSnapshotService({
  fetchCandles: sharedChartCandles,
  normalizeSymbol: (...args) => exchange.normalizeSymbol(...args)
});
router.get('/chart-indicators/:symbol', requireAuth, apiLimiter, requireSaasFeature('nexusAssistido'),
  createChartSnapshotController({ load: chartSnapshot, adminCheck: isAdminUser }));

router.get('/health', marketController.getHealth);
// Busca Manual (Custo: 10 créditos)
router.get('/analyze', requireAuth, setCustomTimeout(120000), analysisLimiter, requireCredits('analise_simples', { refundOnFailure: true }), marketController.getAnalyze);
// Sinal por Print (Custo: 15 créditos) — body limit de 8mb para imagens
router.post('/chart-screenshot', express.json({ limit: '8mb' }), requireAuth, setCustomTimeout(120000), analysisLimiter, requireCredits('sinal_print', { refundOnFailure: true }), marketController.postChartScreenshotAnalysis);
router.get('/overview', apiLimiter, marketController.getOverview);
router.get('/score', apiLimiter, marketController.getScore);
router.get('/signal-metrics', apiLimiter, marketController.getSignalMetricsController);
router.get('/radar-audit', requireAuth, apiLimiter, marketController.getRadarAuditReport);
router.get('/autoscan-audit', requireAuth, apiLimiter, marketController.getAutoScanAuditReport);
// Scanner de ICOs (Custo: 30 créditos)
router.get('/scan-icos', requireAuth, setCustomTimeout(120000), analysisLimiter, requireCredits('scan_icos', { refundOnFailure: true }), marketController.getScanICOs);
router.get('/price/:symbol', apiLimiter, marketController.getPrice);
router.get('/candles/:symbol', apiLimiter, marketController.getCandles);
router.get('/exchange-info', apiLimiter, marketController.getExchangeInfo);
// Varredura Automatica (Custo: 20 creditos)
router.get('/scan', requireAuth, setCustomTimeout(120000), analysisLimiter, requireCredits('scan_simples', { refundOnFailure: true }), marketController.getScan);
// Feed compartilhado do Autoscan de 15 minutos (consulta sem consumo de creditos)
router.get('/auto-signals', requireAuth, apiLimiter, marketController.getAutoSignals);
router.post('/auto-signals/unlock', requireAuth, analysisLimiter, marketController.unlockAutoSignal);
router.get('/opportunities', requireAuth, apiLimiter, marketController.getOpportunities);
router.post('/opportunities/unlock', requireAuth, analysisLimiter, marketController.unlockOpportunity);
router.get('/pattern-hunter', requireAuth, apiLimiter, marketController.getPatternHunterCards);
router.post('/pattern-hunter/unlock', requireAuth, analysisLimiter, marketController.unlockPatternHunterCard);
router.get('/pattern-hunter/analysis/:id', requireAuth, apiLimiter, marketController.getPatternHunterAnalysis);
router.get('/news', apiLimiter, marketController.getNews);
router.get('/fundamental', requireAuth, setCustomTimeout(120000), analysisLimiter, requireCredits('analise_fundamental', { refundOnFailure: true }), marketController.getFundamentalAnalysis);
router.get('/fundamental-entry', requireAuth, setCustomTimeout(120000), analysisLimiter, requireCredits('analise_simples', { refundOnFailure: true }), marketController.getFundamentalEntryAnalysis);
router.get('/fundamental-scan', requireAuth, setCustomTimeout(120000), analysisLimiter, requireCredits('scan_fundamental', { refundOnFailure: true }), marketController.getFundamentalScan);
router.get('/logs', requireAdmin, marketController.getLogs);

export default router;
