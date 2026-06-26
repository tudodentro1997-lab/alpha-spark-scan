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
    if (isAdminUser(req.user)) {
      return res.json(assets);
    }

    const user = await User.findOne({
      $or: [
        { uid: req.user.uid },
        ...(req.user.uid && /^[0-9a-fA-F]{24}$/.test(req.user.uid) ? [{ _id: req.user.uid }] : [])
      ]
    });

    const rawPlan = String(user?.plano || 'free').toUpperCase();
    const plan = rawPlan === 'PREMIUM' ? 'ULTRA' : rawPlan;
    const limits = PLAN_LIMITS[plan] || PLAN_LIMITS.FREE;
    const maxCoins = limits.maxCoins || 3;

    // Normal users can now see both spot and futures, limited by the plan's maxCoins limit.
    const limitedAssets = assets.slice(0, maxCoins);
    res.json(limitedAssets);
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
