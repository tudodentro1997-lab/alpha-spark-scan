import express from 'express';
import { requireAdmin, requireAuth } from '../middlewares/auth.js';
import { exchangeCredentialLimiter } from '../middlewares/rateLimiter.js';
import {
  getPersonalNexusDashboard,
  listPersonalTrades,
  removePersonalBinanceConnection,
  savePersonalBinanceCredentials,
  testPersonalBinanceConnection,
  updatePersonalNexusSettings
} from '../services/personalNexusService.js';
import { armPersonalSpotExecution, disarmPersonalSpotExecution } from '../services/personalSpotExecutionService.js';

const router = express.Router();

router.use(requireAuth);

function errorResponse(res, error) {
  const statuses = {
    CREDENTIAL_VAULT_NOT_CONFIGURED: 503,
    INVALID_CREDENTIALS: 400,
    ACCOUNT_NOT_CONNECTED: 400,
    BINANCE_CONNECTION_FAILED: 400,
    BINANCE_SPOT_PERMISSION_REQUIRED: 400,
    REAL_EXECUTION_NOT_READY: 409,
    PERSONAL_SPOT_NOT_READY: 409
  };

  return res.status(statuses[error.code] || 500).json({
    success: false,
    error: error.code || 'PERSONAL_NEXUS_ERROR',
    message: error.message
  });
}

router.get('/status', async (req, res) => {
  try {
    const data = await getPersonalNexusDashboard(req.user.uid);
    res.json({ success: true, data });
  } catch (error) {
    errorResponse(res, error);
  }
});

router.patch('/settings', async (req, res) => {
  try {
    const data = await updatePersonalNexusSettings(req.user.uid, req.body);
    res.json({ success: true, data });
  } catch (error) {
    errorResponse(res, error);
  }
});

// Real Spot execution can only be armed by the server-configured owner and an
// authenticated admin. It is intentionally separate from normal preferences.
router.post('/spot/arm', requireAdmin, async (req, res) => {
  try {
    const settings = await armPersonalSpotExecution(req.user.uid);
    res.json({ success: true, data: { enabled: settings.enabled, mode: settings.mode, realExecutionEnabled: settings.realExecutionEnabled } });
  } catch (error) {
    errorResponse(res, error);
  }
});

router.post('/spot/disarm', requireAdmin, async (req, res) => {
  try {
    const settings = await disarmPersonalSpotExecution(req.user.uid);
    res.json({ success: true, data: { enabled: settings.enabled, mode: settings.mode, realExecutionEnabled: settings.realExecutionEnabled } });
  } catch (error) {
    errorResponse(res, error);
  }
});

router.post('/exchanges/binance', exchangeCredentialLimiter, async (req, res) => {
  try {
    const account = await savePersonalBinanceCredentials(req.user.uid, req.body);
    res.json({ success: true, data: account });
  } catch (error) {
    errorResponse(res, error);
  }
});

router.post('/exchanges/binance/test', exchangeCredentialLimiter, async (req, res) => {
  try {
    const account = await testPersonalBinanceConnection(req.user.uid);
    res.json({ success: true, data: account });
  } catch (error) {
    errorResponse(res, error);
  }
});

router.delete('/exchanges/binance', exchangeCredentialLimiter, async (req, res) => {
  try {
    const account = await removePersonalBinanceConnection(req.user.uid);
    res.json({ success: true, data: account });
  } catch (error) {
    errorResponse(res, error);
  }
});

router.get('/trades', async (req, res) => {
  try {
    const trades = await listPersonalTrades(req.user.uid, req.query.limit);
    res.json({ success: true, data: trades });
  } catch (error) {
    errorResponse(res, error);
  }
});

export default router;
