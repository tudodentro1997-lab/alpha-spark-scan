import express from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { listUserHoldAssets, removeUserHoldAsset, saveUserHoldAsset } from '../services/userHoldListService.js';

const router = express.Router();

router.use(requireAuth);

function sendError(res, error) {
  return res.status(error.statusCode || 500).json({
    success: false,
    error: error.code || 'HOLD_LIST_ERROR',
    message: error.message
  });
}

router.get('/', async (req, res) => {
  try {
    const assets = await listUserHoldAssets(req.user.uid);
    return res.json({ success: true, data: assets });
  } catch (error) {
    return sendError(res, error);
  }
});

router.post('/', async (req, res) => {
  try {
    const asset = await saveUserHoldAsset(req.user.uid, req.body);
    return res.status(201).json({ success: true, data: asset });
  } catch (error) {
    return sendError(res, error);
  }
});

router.delete('/:coinGeckoId', async (req, res) => {
  try {
    const asset = await removeUserHoldAsset(req.user.uid, req.params.coinGeckoId);
    return res.json({ success: true, data: asset });
  } catch (error) {
    return sendError(res, error);
  }
});

export default router;
