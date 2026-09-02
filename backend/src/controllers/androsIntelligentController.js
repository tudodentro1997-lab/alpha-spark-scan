import { androsIntelligentService } from '../services/androsIntelligent/androsIntelligentService.js';
import { schedulerService } from '../services/schedulerService.js';

export async function getAndrosIntelligentStatus(req, res) {
  res.json({ success: true, data: androsIntelligentService.getStatus() });
}

export async function getAndrosIntelligentDashboard(req, res) {
  const data = await androsIntelligentService.getDashboard();
  res.json({ success: true, data });
}

export async function getAndrosIntelligentAudit(req, res) {
  const data = await androsIntelligentService.getAudit();
  res.json({ success: true, data });
}

export async function postAndrosIntelligentSeedAssets(req, res) {
  const assets = await androsIntelligentService.ensureFixedAssets();
  res.json({ success: true, data: { count: assets.length, assets } });
}

export async function postAndrosIntelligentAsset(req, res) {
  const asset = await androsIntelligentService.addAsset(req.body || {});
  res.json({ success: true, data: asset });
}

export async function getAndrosIntelligentAssetHistories(req, res) {
  const data = await androsIntelligentService.listAssetHistories(req.query || {});
  res.json({ success: true, data });
}

export async function postAndrosIntelligentCycle(req, res) {
  const result = await androsIntelligentService.runObservationCycle(req.body || {});
  res.status(result.success ? 200 : 409).json(result);
}

export async function postAndrosIntelligentEnabled(req, res) {
  const enabled = req.body?.enabled !== false;
  const data = await schedulerService.setAndrosIntelligentEnabled(enabled);
  res.json({ success: true, data });
}

export async function getAndrosIntelligentObservations(req, res) {
  const data = await androsIntelligentService.listObservations(req.query || {});
  res.json({ success: true, data });
}

export async function getAndrosIntelligentPatterns(req, res) {
  const data = await androsIntelligentService.listPatterns(req.query || {});
  res.json({ success: true, data });
}

export async function getAndrosIntelligentTimelines(req, res) {
  const data = await androsIntelligentService.listTimelines(req.query || {});
  res.json({ success: true, data });
}

export async function getAndrosIntelligentLearningStats(req, res) {
  const data = await androsIntelligentService.listLearningStats(req.query || {});
  res.json({ success: true, data });
}

export async function getAndrosIntelligentIndicatorLearning(req, res) {
  const data = await androsIntelligentService.listIndicatorLearning(req.query || {});
  res.json({ success: true, data });
}

export async function getAndrosIntelligentSimilarity(req, res) {
  const data = await androsIntelligentService.getHistoricalSimilarity(req.query || {});
  res.json({ success: true, data });
}

export async function getAndrosIntelligentMarketStatePatterns(req, res) {
  const data = await androsIntelligentService.listMarketStatePatterns(req.query || {});
  res.json({ success: true, data });
}

export async function getAndrosIntelligentPatternAggregates(req, res) {
  const data = await androsIntelligentService.listPatternAggregates(req.query || {});
  res.json({ success: true, data });
}

export async function postAndrosIntelligentPatternAggregatesBackfill(req, res) {
  const data = await androsIntelligentService.backfillPatternAggregates(req.body || {});
  res.json({ success: true, data });
}

export async function getAndrosIntelligentLearningSummary(req, res) {
  const data = await androsIntelligentService.getLearningSummary(req.query || {});
  res.json({ success: true, data });
}

export async function postAndrosIntelligentDailyReport(req, res) {
  const report = await androsIntelligentService.generateDailyReport(req.body?.date ? new Date(req.body.date) : new Date());
  res.json({ success: true, data: report });
}

export async function postAndrosIntelligentChat(req, res) {
  const question = String(req.body?.question || '').trim();
  if (!question) {
    return res.status(400).json({ success: false, error: 'QUESTION_REQUIRED', message: 'Pergunta obrigatoria.' });
  }
  const data = await androsIntelligentService.answerAdminQuestion(question);
  return res.json({ success: true, data });
}
