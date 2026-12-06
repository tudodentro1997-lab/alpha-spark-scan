import { UserExchangeAccount } from '../models/UserExchangeAccount.js';
import { UserNexusSettings } from '../models/UserNexusSettings.js';
import { Trade } from '../models/Trade.js';
import { BinanceAdapter } from './exchange/BinanceAdapter.js';
import {
  decryptCredential,
  encryptCredential,
  isCredentialVaultConfigured
} from '../utils/credentialVault.js';
import logger from '../utils/logger.js';
import { getPersonalSpotExecutionReadiness, getPersonalSpotRolloutConfig } from './personalSpotExecutionService.js';
import { isObservationOnly } from './exchange/observationExecutionLock.js';

const SAFE_STATUS_NOTE = 'Execucao real bloqueada ate o executor e o Risk Guard serem isolados por usuario.';
const PUBLIC_MARKET_TYPE = 'spot';
const PUBLIC_EXCHANGE_LABEL = 'Binance Spot';

function tenantId(userId) {
  const normalized = String(userId || '').trim();
  if (!normalized) throw new Error('Usuario invalido.');
  return normalized;
}

function boundedNumber(value, fallback, min, max) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.min(max, Math.max(min, numeric)) : fallback;
}

function safeAccount(account, balance = null) {
  if (!account) return null;
  return {
    id: account._id,
    exchangeId: account.exchangeId,
    label: account.label === 'Binance Futures' ? PUBLIC_EXCHANGE_LABEL : (account.label || PUBLIC_EXCHANGE_LABEL),
    marketType: PUBLIC_MARKET_TYPE,
    hasCredentials: account.hasCredentials,
    isActive: account.isActive,
    connectionStatus: account.connectionStatus,
    permissionsVerified: account.permissionsVerified,
    verificationMessage: account.verificationMessage,
    verifiedAt: account.verifiedAt,
    lastError: account.lastError,
    updatedAt: account.updatedAt,
    balance
  };
}

function safeSettings(settings) {
  return {
    enabled: isObservationOnly() ? false : settings.enabled,
    configuredEnabled: settings.enabled,
    mode: settings.mode,
    realExecutionEnabled: !isObservationOnly() && settings.realExecutionEnabled === true,
    configuredRealExecutionEnabled: settings.realExecutionEnabled === true,
    tradingProfile: settings.tradingProfile,
    riskConfig: settings.riskConfig,
    updatedAt: settings.updatedAt
  };
}

export async function getOrCreatePersonalSettings(userId) {
  return UserNexusSettings.findOneAndUpdate(
    { userId: tenantId(userId) },
    {
      $setOnInsert: {
        userId: tenantId(userId),
        enabled: false,
        mode: 'PAPER',
        realExecutionEnabled: false
      }
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
}

export async function getPersonalNexusDashboard(userId) {
  const id = tenantId(userId);
  const [settings, account, openTrades, closedTrades] = await Promise.all([
    getOrCreatePersonalSettings(id),
    UserExchangeAccount.findOne({ userId: id, exchangeId: 'binance' }),
    Trade.countDocuments({ userId: id, executionScope: 'PERSONAL_REAL', marketType: PUBLIC_MARKET_TYPE, status: { $in: ['OPEN', 'PENDING'] } }),
    Trade.countDocuments({ userId: id, executionScope: 'PERSONAL_REAL', marketType: PUBLIC_MARKET_TYPE, status: 'CLOSED' })
  ]);

  let balance = null;
  if (!isObservationOnly() && account && account.hasCredentials && account.connectionStatus === 'CONNECTED') {
    try {
      const accountWithKeys = await UserExchangeAccount.findOne({ userId: id, exchangeId: 'binance' }).select('+encryptedApiKey +encryptedSecret');
      if (accountWithKeys && accountWithKeys.encryptedApiKey && accountWithKeys.encryptedSecret) {
        const adapter = new BinanceAdapter(
          decryptCredential(accountWithKeys.encryptedApiKey),
          decryptCredential(accountWithKeys.encryptedSecret),
          { marketType: PUBLIC_MARKET_TYPE }
        );
        await adapter.initialize();
        const bal = await adapter.ccxt.fetchBalance();
        balance = {
          total: bal.total?.USDT || 0,
          free: bal.free?.USDT || 0
        };
      }
    } catch (err) {
      logger.warn(`[PERSONAL-NEXUS] Erro ao buscar saldo da Binance para o usuario ${id}: ${err.message}`);
    }
  }

  const executionReadiness = getPersonalSpotExecutionReadiness(account, id);
  const rollout = getPersonalSpotRolloutConfig();

  return {
    phase: executionReadiness.canExecuteRealOrders ? 'PERSONAL_SPOT_READY_TO_ARM' : 'PAPER_FOUNDATION',
    credentialStorageReady: isCredentialVaultConfigured(),
    realExecutionAvailable: executionReadiness.canExecuteRealOrders,
    statusNote: executionReadiness.reason || SAFE_STATUS_NOTE,
    executionReadiness,
    settings: safeSettings(settings),
    account: safeAccount(account, balance),
    activity: {
      openTrades,
      closedTrades,
      validationTargetTrades: rollout.validationTargetTrades,
      validationComplete: closedTrades >= rollout.validationTargetTrades
    }
  };
}

export async function updatePersonalNexusSettings(userId, input = {}) {
  if (
    input.realExecutionEnabled === true ||
    (input.mode && String(input.mode).toUpperCase() !== 'PAPER')
  ) {
    const error = new Error('Use o armamento administrativo da conta pessoal para habilitar execucao real.');
    error.code = 'REAL_EXECUTION_NOT_READY';
    throw error;
  }

  const existing = await getOrCreatePersonalSettings(userId);
  const riskInput = input.riskConfig || {};
  const profile = ['CONSERVATIVE', 'MODERATE', 'OPPORTUNITY'].includes(String(input.tradingProfile).toUpperCase())
    ? String(input.tradingProfile).toUpperCase()
    : existing.tradingProfile;

  existing.enabled = input.enabled === undefined ? existing.enabled : input.enabled === true;
  // The regular settings endpoint must never arm real execution.
  if (existing.realExecutionEnabled !== true) existing.mode = 'PAPER';
  existing.tradingProfile = profile;
  existing.riskConfig = {
    riskPerTradePct: boundedNumber(riskInput.riskPerTradePct, existing.riskConfig.riskPerTradePct, 0.1, 2),
    maxDailyLossPct: boundedNumber(riskInput.maxDailyLossPct, existing.riskConfig.maxDailyLossPct, 0.5, 5),
    maxWeeklyLossPct: boundedNumber(riskInput.maxWeeklyLossPct, existing.riskConfig.maxWeeklyLossPct, 1, 12),
    maxConcurrentTrades: Math.round(boundedNumber(riskInput.maxConcurrentTrades, existing.riskConfig.maxConcurrentTrades, 1, 5)),
    maxTradesPerDay: Math.round(boundedNumber(riskInput.maxTradesPerDay, existing.riskConfig.maxTradesPerDay, 1, 20)),
    allowScout: riskInput.allowScout === undefined ? existing.riskConfig.allowScout : riskInput.allowScout === true
  };
  await existing.save();

  return getPersonalNexusDashboard(userId);
}

export async function savePersonalBinanceCredentials(userId, input = {}) {
  if (!isCredentialVaultConfigured()) {
    const error = new Error('O servidor precisa configurar EXCHANGE_CREDENTIALS_KEY antes de salvar chaves pessoais.');
    error.code = 'CREDENTIAL_VAULT_NOT_CONFIGURED';
    throw error;
  }

  const apiKey = String(input.apiKey || '').trim();
  const apiSecret = String(input.apiSecret || '').trim();
  if (apiKey.length < 10 || apiSecret.length < 10) {
    const error = new Error('Informe API Key e Secret validos da Binance Spot.');
    error.code = 'INVALID_CREDENTIALS';
    throw error;
  }

  const account = await UserExchangeAccount.findOneAndUpdate(
    { userId: tenantId(userId), exchangeId: 'binance' },
    {
      $set: {
        label: PUBLIC_EXCHANGE_LABEL,
        marketType: PUBLIC_MARKET_TYPE,
        encryptedApiKey: encryptCredential(apiKey),
        encryptedSecret: encryptCredential(apiSecret),
        hasCredentials: true,
        isActive: true,
        connectionStatus: 'PENDING',
        permissionsVerified: false,
        verificationMessage: 'Chaves salvas. Execute o teste de acesso.',
        lastError: ''
      },
      $setOnInsert: { userId: tenantId(userId), exchangeId: 'binance' }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  return safeAccount(account);
}

function readableConnectionError(error) {
  const message = String(error?.message || '');
  if (/api key|signature|permission|authenticate|invalid key/i.test(message)) {
    return 'Chave invalida ou sem permissao para consultar Spot.';
  }
  if (/timeout|network|connect|fetch/i.test(message)) {
    return 'Nao foi possivel consultar a Binance agora. Tente novamente.';
  }
  return 'Falha ao validar acesso na Binance Spot.';
}

export async function testPersonalBinanceConnection(userId) {
  const account = await UserExchangeAccount.findOne({
    userId: tenantId(userId),
    exchangeId: 'binance'
  }).select('+encryptedApiKey +encryptedSecret');

  if (!account?.hasCredentials || !account.encryptedApiKey || !account.encryptedSecret) {
    const error = new Error('Conecte uma conta Binance antes de testar.');
    error.code = 'ACCOUNT_NOT_CONNECTED';
    throw error;
  }

  try {
    const adapter = new BinanceAdapter(
      decryptCredential(account.encryptedApiKey),
      decryptCredential(account.encryptedSecret),
      { marketType: PUBLIC_MARKET_TYPE }
    );
    await adapter.initialize();
    const bal = await adapter.ccxt.fetchBalance();
    const permissions = adapter.ccxt.has?.fetchPermissions
      ? await adapter.ccxt.fetchPermissions()
      : [];
    const spotPermission = (permissions || []).some(permission => String(permission).toUpperCase() === 'SPOT');
    if (!spotPermission) {
      const error = new Error('A chave da Binance nao possui permissao Spot para negociar.');
      error.code = 'BINANCE_SPOT_PERMISSION_REQUIRED';
      throw error;
    }

    account.connectionStatus = 'CONNECTED';
    account.permissionsVerified = true;
    account.verifiedAt = new Date();
    account.label = PUBLIC_EXCHANGE_LABEL;
    account.marketType = PUBLIC_MARKET_TYPE;
    account.verificationMessage = 'Acesso Spot e permissao de negociacao validados.';
    account.lastError = '';
    await account.save();

    const balance = {
      total: bal.total?.USDT || 0,
      free: bal.free?.USDT || 0
    };
    return safeAccount(account, balance);
  } catch (error) {
    account.connectionStatus = 'ERROR';
    account.permissionsVerified = false;
    account.lastError = readableConnectionError(error);
    account.verificationMessage = 'Conexao nao validada.';
    await account.save();

    const connectionError = new Error(account.lastError);
    connectionError.code = 'BINANCE_CONNECTION_FAILED';
    throw connectionError;
  }
}

export async function removePersonalBinanceConnection(userId) {
  const account = await UserExchangeAccount.findOneAndUpdate(
    { userId: tenantId(userId), exchangeId: 'binance' },
    {
      $unset: { encryptedApiKey: 1, encryptedSecret: 1 },
      $set: {
        hasCredentials: false,
        isActive: false,
        connectionStatus: 'DISCONNECTED',
        permissionsVerified: false,
        verificationMessage: 'Conta desconectada.',
        lastError: ''
      }
    },
    { new: true }
  );

  return safeAccount(account);
}

export async function listPersonalTrades(userId, limit = 50) {
  const safeLimit = Math.round(boundedNumber(limit, 50, 1, 100));
  return Trade.find({ userId: tenantId(userId) })
    .sort({ timestamp: -1 })
    .limit(safeLimit);
}
