import express from 'express';
import { radarService } from '../services/scanner/radarService.js';
import logger from '../utils/logger.js';
import { isAdminUser, requireAdmin, requireAuth } from '../middlewares/auth.js';
import { User } from '../models/User.js';
import { PLAN_LIMITS } from '../config/saasRules.js';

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
