import express from 'express';
import { radarService } from '../services/scanner/radarService.js';
import logger from '../utils/logger.js';
import { isAdminUser, requireAdmin, requireAuth } from '../middlewares/auth.js';

const router = express.Router();

router.use(requireAuth);

// Listar moedas no radar
router.get('/', async (req, res) => {
  try {
    const assets = await radarService.getActive();
    const visibleAssets = isAdminUser(req.user)
      ? assets
      : assets.filter(asset => asset.marketType === 'spot' || asset.data?.marketType === 'spot');
    res.json(visibleAssets);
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
