import express from 'express';
import { requireAdmin } from '../middlewares/auth.js';
import { adminLimiter } from '../middlewares/rateLimiter.js';
import { adminAuditLog } from '../middlewares/adminAuditLog.js';
import {
  getAndrosIntelligentAssetHistories,
  getAndrosIntelligentAudit,
  getAndrosIntelligentDashboard,
  getAndrosIntelligentIndicatorLearning,
  getAndrosIntelligentLearningStats,
  getAndrosIntelligentLearningSummary,
  getAndrosIntelligentMarketStatePatterns,
  getAndrosIntelligentObservations,
  getAndrosIntelligentPatterns,
  getAndrosIntelligentPatternAggregates,
  getAndrosIntelligentSimilarity,
  getAndrosIntelligentStatus,
  getAndrosIntelligentTimelines,
  postAndrosIntelligentAsset,
  postAndrosIntelligentChat,
  postAndrosIntelligentCycle,
  postAndrosIntelligentDailyReport,
  postAndrosIntelligentEnabled,
  postAndrosIntelligentPatternAggregatesBackfill,
  postAndrosIntelligentSeedAssets
} from '../controllers/androsIntelligentController.js';

const router = express.Router();

router.use(adminLimiter);
router.use(requireAdmin);
router.use(adminAuditLog);

router.get('/status', requireAdmin, getAndrosIntelligentStatus);
router.get('/dashboard', requireAdmin, getAndrosIntelligentDashboard);
router.get('/audit', requireAdmin, getAndrosIntelligentAudit);
router.post('/assets/seed', requireAdmin, postAndrosIntelligentSeedAssets);
router.post('/assets', requireAdmin, postAndrosIntelligentAsset);
router.get('/assets/history', requireAdmin, getAndrosIntelligentAssetHistories);
router.get('/asset-history', requireAdmin, getAndrosIntelligentAssetHistories);
router.post('/cycle', requireAdmin, postAndrosIntelligentCycle);
router.post('/enabled', requireAdmin, postAndrosIntelligentEnabled);
router.get('/observations', requireAdmin, getAndrosIntelligentObservations);
router.get('/patterns', requireAdmin, getAndrosIntelligentPatterns);
router.get('/pattern-aggregates', requireAdmin, getAndrosIntelligentPatternAggregates);
router.post('/pattern-aggregates/backfill', requireAdmin, postAndrosIntelligentPatternAggregatesBackfill);
router.get('/timelines', requireAdmin, getAndrosIntelligentTimelines);
router.get('/learning-stats', requireAdmin, getAndrosIntelligentLearningStats);
router.get('/indicator-learning', requireAdmin, getAndrosIntelligentIndicatorLearning);
router.get('/similarity', requireAdmin, getAndrosIntelligentSimilarity);
router.get('/market-state-patterns', requireAdmin, getAndrosIntelligentMarketStatePatterns);
router.get('/learning-summary', requireAdmin, getAndrosIntelligentLearningSummary);
router.post('/reports/daily', requireAdmin, postAndrosIntelligentDailyReport);
router.post('/chat', requireAdmin, postAndrosIntelligentChat);

export default router;
