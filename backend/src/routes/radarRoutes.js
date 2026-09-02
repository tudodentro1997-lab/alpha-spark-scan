import express from 'express';
import { radarService } from '../services/scanner/radarService.js';
import logger from '../utils/logger.js';
import { isAdminUser, requireAdmin, requireAuth } from '../middlewares/auth.js';
import { User } from '../models/User.js';
import { PLAN_LIMITS } from '../config/saasRules.js';
import { NexusRadarDetection } from '../models/NexusRadarDetection.js';
import { Radar } from '../models/Radar.js';
import { getNexusRadarMatchStats } from '../services/nexusRadarHistoryService.js';

const router = express.Router();

router.use(requireAuth);

// Listar moedas no radar
router.get('/', async (req, res) => {
  try {
    const assets = await radarService.getActive();
    
    // Admins see all details
    if (isAdminUser(req.user)) {
      return res.json(assets);
    }

    const user = await User.findOne({
      $or: [
        { uid: req.user.uid },
        ...(req.user.uid && /^[0-9a-fA-F]{24}$/.test(req.user.uid) ? [{ _id: req.user.uid }] : [])
      ]
    });

    if (!user) {
      return res.status(404).json({ success: false, error: 'Usuário não encontrado.' });
    }

    const rawPlan = String(user?.plano || 'free').toUpperCase();
    const plan = rawPlan === 'PREMIUM' ? 'ULTRA' : rawPlan;
    const limits = PLAN_LIMITS[plan] || PLAN_LIMITS.FREE;
    const maxCoins = limits.maxCoins || 3;

    const limitedAssets = assets.slice(0, maxCoins);
    const unlockedSet = new Set(user.unlockedSignals || []);

    const sanitizedAssets = limitedAssets.map(asset => {
      const opId = `radar_${asset._id.toString()}`;
      const isUnlocked = unlockedSet.has(opId);

      if (isUnlocked) {
        const obj = asset.toObject ? asset.toObject() : { ...asset };
        obj.isLocked = false;
        return obj;
      }

      // Masked document for normal users before unlock
      const rawAsset = asset.toObject ? asset.toObject() : asset;
      return {
        _id: rawAsset._id,
        id: rawAsset._id,
        symbol: rawAsset.symbol,
        base: rawAsset.base,
        marketType: rawAsset.marketType || 'futures',
        score100: rawAsset.score100,
        qualityScore: rawAsset.qualityScore,
        alphaScore: rawAsset.alphaScore,
        genericScore: rawAsset.genericScore,
        routeScore: rawAsset.routeScore,
        status: rawAsset.watcherState || 'MONITORING',
        watcherState: rawAsset.watcherState || 'MONITORING',
        riskLevel: 'HIGH',
        timeframe: rawAsset.timeframe || '15m',
        costCredits: 30,
        createdAt: rawAsset.createdAt,
        expiresAt: rawAsset.expiresAt,
        isLocked: true,
        // Prohibited fields overridden with null/placeholders
        signal: 'NO_TRADE',
        reason: '🔒 Conteúdo premium bloqueado. Libere este pré-movimento para ver a análise completa.',
        nextAction: '🔒 Libere o sinal para ver as próximas ações recomendadas pelo Nexus.',
        keyLevel: null,
        invalidation: null,
        lastObservedPrice: null,
        firstDetectedPrice: null,
        executionPlan: null,
        data: null,
        scoutCandidate: null
      };
    });

    res.json(sanitizedAssets);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/detections/:id', async (req, res) => {
  try {
    const detection = await NexusRadarDetection.findById(req.params.id).lean();
    if (!detection) return res.status(404).json({ success: false, error: 'DETECCAO_NEXUS_NAO_ENCONTRADA' });

    const liveRadar = detection.radarEntryId
      ? await Radar.findById(detection.radarEntryId).select('symbol marketType signal timeframe reason score100 firstDetectedAt firstDetectedPrice invalidation watcherState nextAction status').lean()
      : null;

    return res.json({
      success: true,
      data: {
        detection,
        liveRadar: liveRadar || null
      }
    });
  } catch (err) {
    logger.error(`[RADAR] Erro ao buscar deteccao historica: ${err.message}`);
    return res.status(500).json({ success: false, error: 'NEXUS_DETECTION_LOOKUP_FAILED' });
  }
});

router.get('/detection-stats', requireAdmin, async (_req, res) => {
  try {
    return res.json({ success: true, data: await getNexusRadarMatchStats() });
  } catch (err) {
    logger.error(`[RADAR] Erro ao calcular metricas de vinculacao: ${err.message}`);
    return res.status(500).json({ success: false, error: 'NEXUS_DETECTION_STATS_FAILED' });
  }
});

// Remover moeda do radar (cancelar monitoramento)
router.delete('/:symbol', requireAdmin, async (req, res) => {
  try {
    const { symbol } = req.params;
    await radarService.removeAsset(symbol);
    res.json({ success: true, message: `Monitoramento de ${symbol} cancelado.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
