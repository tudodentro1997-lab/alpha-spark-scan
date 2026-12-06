import express from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { listUserHoldAssets, removeUserHoldAsset, saveUserHoldAsset } from '../services/userHoldListService.js';

const router = express.Router();

router.use(requireAuth);

function sendError(res, error) {
  const publicErrors = {
    INVALID_HOLD_ASSET: { status: 400, message: 'Confira os dados do ativo e tente novamente.' },
    HOLD_ASSET_NOT_FOUND: { status: 404, message: 'Esse ativo não está na sua lista.' }
  };
  const known = publicErrors[error?.code];
  const status = known?.status || 500;

  return res.status(status).json({
    success: false,
    error: known ? error.code : 'HOLD_LIST_ERROR',
    message: known?.message || 'Não foi possível atualizar sua lista agora. Tente novamente.'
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
