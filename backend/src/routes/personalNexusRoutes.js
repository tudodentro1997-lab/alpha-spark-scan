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
  const publicErrors = {
    CREDENTIAL_VAULT_NOT_CONFIGURED: { status: 503, message: 'A conexão pessoal com a corretora está temporariamente indisponível.' },
    INVALID_CREDENTIALS: { status: 400, message: 'Confira as chaves informadas para a conta Spot.' },
    ACCOUNT_NOT_CONNECTED: { status: 400, message: 'Conecte uma conta antes de testar o acesso.' },
    BINANCE_CONNECTION_FAILED: { status: 400, message: 'Não foi possível validar a conexão agora. Confira as permissões e tente novamente.' },
    BINANCE_SPOT_PERMISSION_REQUIRED: { status: 400, message: 'A chave precisa ter permissão de leitura da conta Spot.' },
    REAL_EXECUTION_NOT_READY: { status: 409, message: 'A execução real não está liberada para esta conta.' },
    PERSONAL_SPOT_NOT_READY: { status: 409, message: 'A conta ainda não atende aos requisitos para execução Spot.' }
  };
  const known = publicErrors[error?.code];

  return res.status(known?.status || 500).json({
    success: false,
    error: known ? error.code : 'PERSONAL_NEXUS_ERROR',
    message: known?.message || 'Não foi possível concluir a solicitação agora. Tente novamente.'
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
    if (settings?.error === 'OBSERVATION_ONLY') return res.status(403).json(settings);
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

router.post('/exchanges/binance', exchangeCredentialLimiter, requireAdmin, async (req, res) => {
  try {
    const account = await savePersonalBinanceCredentials(req.user.uid, req.body);
    res.json({ success: true, data: account });
  } catch (error) {
    errorResponse(res, error);
  }
});

router.post('/exchanges/binance/test', exchangeCredentialLimiter, requireAdmin, async (req, res) => {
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
