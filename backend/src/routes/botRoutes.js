import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import logger from '../utils/logger.js';
import { Trade } from '../models/Trade.js';
import { Settings } from '../models/Settings.js';
import { binanceExecutor } from '../services/binanceExecutor.js';
import { runRotatingScanner } from '../services/scanner/scannerV2.js';
import { riskGuard } from '../services/riskGuard.js';
import { getBTCMacroCompass } from '../services/analysis/macroCompass.js';
import { getOperationDiagnostics } from '../services/signalJournal.js';
import { requireAdmin, requireAuth } from '../middlewares/auth.js';
import { adminLimiter } from '../middlewares/rateLimiter.js';
import { adminAuditLog } from '../middlewares/adminAuditLog.js';
import { isObservationOnly, observationOrderRefusal } from '../services/exchange/observationExecutionLock.js';
import { tradeMonitorEngine } from '../services/TradeMonitorEngine.js';
import { telegramDestinationService, telegramAlertCategories } from '../services/telegramDestinationService.js';
import { telegramService } from '../services/telegramService.js';

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOG_PATH = path.join(__dirname, '../../../simulacao_ao_vivo.txt');
let executorReinitPromise = null;
let syncWarning = null;

const TELEGRAM_DESTINATION_INPUT_ERRORS = new Set([
  'CHAT_ID_INVALID', 'ALERT_CATEGORIES_INVALID', 'DESTINATION_NAME_INVALID', 'DESTINATION_ENABLED_INVALID'
]);

function respondTelegramDestinationError(res, error) {
  const code = String(error?.message || '');
  if (code === 'CHAT_ID_ALREADY_REGISTERED' || code === 'DESTINATION_LIMIT_REACHED') {
    return res.status(409).json({ success: false, error: code });
  }
  if (TELEGRAM_DESTINATION_INPUT_ERRORS.has(code)) {
    return res.status(400).json({ success: false, error: code });
  }
  return res.status(503).json({ success: false, error: 'TELEGRAM_DESTINATION_SAVE_FAILED' });
}

router.use(requireAuth);

router.use((req, res, next) => {
  if (req.path === '/btc-macro-compass') {
    return next();
  }
  adminLimiter(req, res, (err) => {
    if (err) return next(err);
    requireAdmin(req, res, (err2) => {
      if (err2) return next(err2);
      adminAuditLog(req, res, next);
    });
  });
});

function getTradeActivityOrigin(trade) {
  if (trade.isManual === true) {
    return {
      label: 'MANUAL',
      type: 'INFO',
      description: 'Trade manual/exchange'
    };
  }

  if (trade.clientOrderId && String(trade.clientOrderId).startsWith('MANUAL_')) {
    return {
      label: 'MANUAL',
      type: 'INFO',
      description: 'Trade manual/exchange'
    };
  }

  return {
    label: 'NEXUS',
    type: trade.side === 'buy' ? 'BUY' : 'SELL',
    description: trade.executionMode === 'SCOUT' ? 'Scout do Nexus' : 'Trade do Nexus'
  };
}

function formatTradeStatus(status) {
  if (status === 'OPEN') return 'aberto';
  if (status === 'CLOSED') return 'fechado';
  if (status === 'PENDING') return 'pendente';
  if (status === 'ERROR') return 'com erro';
  return 'atualizado';
}

function formatPublicCloseReason(reason) {
  const value = String(reason || '').toUpperCase();
  if (/STOP|LOSS/.test(value)) return 'por stop de proteção';
  if (/TAKE.?PROFIT|TARGET|TP\d?/.test(value)) return 'ao atingir um alvo';
  if (/MANUAL|USER/.test(value)) return 'por encerramento manual';
  return '';
}

function summarizeBotActivity(type, message) {
  const kind = String(type || '').toUpperCase();
  const text = String(message || '').toUpperCase();

  if (/PROTECTION|PROTECAO|STOP/.test(text)) return 'A proteção da operação foi atualizada.';
  if (/SCAN|VARREDURA/.test(text) || kind === 'SCAN') return 'A leitura do mercado foi atualizada.';
  if (/ENTRY|ENTRADA|BUY|ORDEM ABERTA/.test(text) || kind === 'BUY') return 'Uma nova operação foi registrada.';
  if (/EXIT|SAIDA|SELL|TRADE FECHADO/.test(text) || kind === 'SELL') return 'Uma operação foi encerrada.';
  if (kind === 'ERROR' || /ERRO|ERROR|FALHA/.test(text)) return 'Uma operação precisa de atenção. Confira o estado do bot.';
  if (kind === 'WARNING' || /AVISO|WARNING/.test(text)) return 'O bot identificou um ponto de atenção.';
  if (kind === 'STATUS') return 'O estado do bot foi atualizado.';
  if (kind === 'BALANCE') return 'O saldo da simulação foi atualizado.';
  return 'Atividade do bot registrada.';
}

function formatTradeActivityMessage(trade) {
  const origin = getTradeActivityOrigin(trade);
  const protectionFailed = trade.orderState === 'EMERGENCY_CANCELLED_NO_PROTECTION';
  const price = Number(trade.entryPrice || 0);
  const priceText = price > 0 ? ` a ${price.toLocaleString('pt-BR', { maximumFractionDigits: 8 })}` : '';
  const management = trade.isManual === true && trade.autoManage !== false
    ? ' (monitorada pelo Nexus)'
    : '';
  const closeReason = formatPublicCloseReason(trade.closeReason);
  const description = protectionFailed
    ? 'Execução interrompida porque a proteção não foi confirmada'
    : `Operação ${origin.label === 'MANUAL' ? 'manual' : 'do Nexus'} ${formatTradeStatus(trade.status)}`;

  return {
    type: protectionFailed ? 'ERROR' : origin.type,
    message: `${description} em ${trade.symbol}${priceText}${management}${closeReason ? `; ${closeReason}` : ''}.`,
    date: trade.closedAt || trade.timestamp
  };
}

const validBotOutcomeFilter = {
  isManual: { $ne: true }
};

router.get('/logs', requireAdmin, async (req, res) => {
  try {
    const isTestMode = await binanceExecutor.getIsTestMode();
    const isRealMode = !isTestMode;
    
    // ── Dados de Simulação (Fallback ou se for modo TEST) ─────
    let balance = isRealMode ? null : 100.00;
    let profit = 0.00;
    let totalProfit = 0.00;
    let winRate = 0.00;
    let formattedLogs = [];

    // 1. Tenta pegar saldo real se estiver em produção
    if (isRealMode) {
      const accountInfo = await binanceExecutor.getAccountInfo();
      if (accountInfo.success && typeof accountInfo.balance === 'number' && Number.isFinite(accountInfo.balance) && accountInfo.balance >= 0) {
        balance = accountInfo.balance;
      }
    } else {
      // Modo Simulação - Lê do arquivo TXT legado
      if (fs.existsSync(LOG_PATH)) {
        const content = fs.readFileSync(LOG_PATH, 'utf8');
        const lines = content.split('\n').filter(l => l.trim() !== '');
        
        const saldoLine = [...lines].reverse().find(l => l.includes('[SALDO]'));
        if (saldoLine) {
          const balanceMatch = saldoLine.match(/\[SALDO\] R\$ ([\d.]+)/);
          if (balanceMatch) balance = parseFloat(balanceMatch[1]);
        }
        
        formattedLogs = lines.slice(-50).reverse().map((line, index) => {
          let type = 'INFO';
          if (line.includes('[ENTRADA]')) type = 'BUY';
          if (line.includes('[SAIDA]')) type = 'SELL';
          if (line.includes('[SALDO]')) type = 'BALANCE';
          if (line.includes('[ERRO]')) type = 'ERROR';
          return { id: index.toString(), type, message: summarizeBotActivity(type, line), timestamp: new Date().toLocaleTimeString('pt-BR') };
        });
      }
    }

    // Adiciona logs do banco se o TXT estiver vazio ou se for modo Real
    if (formattedLogs.length === 0) {
       const { BotLog } = await import('../models/BotLog.js');
       
       const [recentTrades, recentEvents] = await Promise.all([
         Trade.find({ mode: isRealMode ? 'REAL' : 'TEST' }).sort({ timestamp: -1 }).limit(15),
         BotLog.find().sort({ timestamp: -1 }).limit(15)
       ]);

       const rawLogs = [
         ...recentTrades.map(formatTradeActivityMessage),
         ...recentEvents.map(e => ({
           type: e.type,
           message: `Atividade geral (modo não identificado): ${summarizeBotActivity(e.type, e.message)}`,
           date: e.timestamp
         }))
       ].sort((a, b) => b.date - a.date).slice(0, 30);

       formattedLogs = rawLogs.map((l, i) => ({
         id: `log-${i}`,
         type: l.type,
         message: l.message,
         timestamp: l.date.toLocaleTimeString('pt-BR')
       }));
    }

    // Calcular winrate global por camadas para o modo ativo
    let allClosedTrades = [];
    if (isRealMode) {
      allClosedTrades = await Trade.find({ mode: 'REAL', status: 'CLOSED', ...validBotOutcomeFilter });
    } else {
      allClosedTrades = await Trade.find({ mode: 'TEST', status: 'CLOSED', ...validBotOutcomeFilter });
    }

    // Stored PnL is not proof of complete exchange fees or funding.
    const unreconciledCount = allClosedTrades.filter(t => t.pnlReliable === false || typeof t.pnl !== 'number' || !Number.isFinite(t.pnl)).length;
    allClosedTrades = allClosedTrades.filter(t => t.pnlReliable !== false && typeof t.pnl === 'number' && Number.isFinite(t.pnl));
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const now = Date.now();
    profit = allClosedTrades.reduce((sum, t) => {
      const closedAt = t.closedAt ? new Date(t.closedAt).getTime() : NaN;
      return Number.isFinite(closedAt) && closedAt >= startOfDay.getTime() && closedAt <= now ? sum + t.pnl : sum;
    }, 0);
    totalProfit = allClosedTrades.reduce((sum, t) => sum + t.pnl, 0);
    const wins = allClosedTrades.filter(t => t.pnl > 0).length;
    winRate = allClosedTrades.length ? (wins / allClosedTrades.length) * 100 : null;
    const missingClosedAtCount = allClosedTrades.filter(t => !t.closedAt || !Number.isFinite(new Date(t.closedAt).getTime()) || new Date(t.closedAt).getTime() > now).length;

    let reversalTrades = 0;
    let reversalWins = 0;
    let continuationTrades = 0;
    let continuationWins = 0;

    for (const t of allClosedTrades) {
      const pnl = t.pnl || 0;
      const isWin = pnl > 0;

      const context = t.tradeContext || {};
      const profile = context.managementProfile || '';
      const typeStr = context.tradeType || t.reason || '';

      const isReversal = profile === 'reversal' || 
                         /^REVERSAL/.test(typeStr) || 
                         String(t.reason || '').toUpperCase().includes('REVERSAL') ||
                         String(t.setupType || '').toUpperCase().includes('REVERSAL');

      if (isReversal) {
        reversalTrades++;
        if (isWin) reversalWins++;
      } else {
        continuationTrades++;
        if (isWin) continuationWins++;
      }
    }

    const reversalWinrate = reversalTrades > 0 ? (reversalWins / reversalTrades) * 100 : 0;
    const continuationWinrate = continuationTrades > 0 ? (continuationWins / continuationTrades) * 100 : 0;

    logger.info(`[API] Enviando status para UI: Saldo=${balance === null ? 'indisponivel' : `$${balance.toFixed(2)}`} | Profit=$${profit.toFixed(2)} | Total=$${totalProfit.toFixed(2)} | Winrate=${winRate === null ? 'indisponivel' : `${winRate.toFixed(1)}%`} | ReversalWinrate=${reversalWinrate.toFixed(1)}% | ContinuationWinrate=${continuationWinrate.toFixed(1)}%`);

    res.json({
      balance,
      profit,
      totalProfit,
      winRate,
      pnlBasis: 'STORED_PNL_COSTS_UNVERIFIED',
      dailyPnlComplete: missingClosedAtCount === 0 && unreconciledCount === 0,
      missingClosedAtCount,
      unreconciledCount,
      reversalTrades,
      reversalWins,
      reversalWinrate: Number(reversalWinrate.toFixed(2)),
      continuationTrades,
      continuationWins,
      continuationWinrate: Number(continuationWinrate.toFixed(2)),
      logs: formattedLogs,
      mode: isRealMode ? 'REAL' : 'TEST',
      risk: process.env.RISK_PER_TRADE || '2'
    });
  } catch (error) {
    logger.error('[BOT_LOGS] Falha ao carregar atividade do bot', error);
    res.status(500).json({ error: 'Não foi possível carregar a atividade do bot agora.' });
  }
});

router.get('/equity', requireAdmin, async (req, res) => {
  try {
    const { mode = 'TEST' } = req.query;
    if (typeof mode !== 'string' || !['REAL', 'TEST'].includes(mode.toUpperCase())) {
      return res.status(400).json({ success: false, error: 'INVALID_TRADING_MODE' });
    }
    const trades = await Trade.find({ 
      status: 'CLOSED', 
      mode: mode.toUpperCase(),
      isManual: { $ne: true }
    }).sort({ closedAt: 1 });

    let currentBalance = mode.toUpperCase() === 'TEST' ? 100.00 : 0;
    const now = Date.now();
    const unreconciledCount = trades.filter(t => t.pnlReliable === false || typeof t.pnl !== 'number' || !Number.isFinite(t.pnl)).length;
    const eligible = trades.filter(t => t.pnlReliable !== false && typeof t.pnl === 'number' && Number.isFinite(t.pnl));
    const missingClosedAtCount = eligible.filter(t => !t.closedAt || !Number.isFinite(new Date(t.closedAt).getTime()) || new Date(t.closedAt).getTime() > now).length;
    const dated = eligible.filter(t => t.closedAt && Number.isFinite(new Date(t.closedAt).getTime()) && new Date(t.closedAt).getTime() <= now)
      .sort((a, b) => new Date(a.closedAt).getTime() - new Date(b.closedAt).getTime());
    const equityData = dated.map(t => {
      currentBalance += t.pnl;
      const closedAt = new Date(t.closedAt);
      return {
        date: closedAt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
        dayKey: `${closedAt.getFullYear()}-${closedAt.getMonth()}-${closedAt.getDate()}`,
        balance: parseFloat(currentBalance.toFixed(2)),
        pnl: t.pnl
      };
    });

    const dailyEquity = [];
    const seenDates = new Set();
    
    for (let i = equityData.length - 1; i >= 0; i--) {
       if (!seenDates.has(equityData[i].dayKey)) {
          const { dayKey, ...point } = equityData[i];
          dailyEquity.unshift(point);
          seenDates.add(dayKey);
       }
    }

    res.json({
      success: true,
      data: dailyEquity,
      pnlBasis: 'STORED_PNL_COSTS_UNVERIFIED',
      unreconciledCount,
      missingClosedAtCount
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 📊 Rota para obter o histórico de trades do MongoDB
router.get('/history', requireAdmin, async (req, res) => {
  try {
    const trades = await Trade.find().sort({ timestamp: -1 }).limit(50);
    
    // Agora o histórico retorna APENAS trades reais, como solicitado
    const history = trades.map(t => ({ ...t.toObject(), itemType: 'TRADE' }));

    res.json({
      success: true,
      count: history.length,
      trades: history
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 🟢 Rota para obter o status atual do bot (Ligado/Desligado)
router.get('/status', requireAdmin, async (req, res) => {
  try {
    let status = await Settings.findOne({ key: 'bot_active' });
    if (!status) {
      status = await Settings.create({ key: 'bot_active', value: false });
    }

    const hasApiKey = !!process.env.BINANCE_API_KEY;
    const hasApiSecret = !!process.env.BINANCE_API_SECRET;
    
    // Buscar config de scan
    let scanConfig = await Settings.findOne({ key: 'scan_config' });
    if (!scanConfig) {
      scanConfig = { value: { mode: 'GLOBAL', focusedAssets: [] } };
    }

    // Buscar active_exchanges (Default: 'all')
    let activeExchangesSetting = await Settings.findOne({ key: 'active_exchanges' });
    if (!activeExchangesSetting) {
      activeExchangesSetting = { value: 'all' };
    }

    // Buscar trading_profile (Default: 'MODERATE')
    let tradingProfileSetting = await Settings.findOne({ key: 'trading_profile' });
    if (!tradingProfileSetting) {
      tradingProfileSetting = { value: 'MODERATE' };
    }

    // Buscar modify_sl_tp_auto (Default: true)
    let modifySlTpAutoSetting = await Settings.findOne({ key: 'modify_sl_tp_auto' });
    if (!modifySlTpAutoSetting) {
      modifySlTpAutoSetting = { value: true };
    }

    res.json({ 
      success: true, 
      active: isObservationOnly() ? false : status.value,
      configuredActive: status.value,
      executionAvailability: isObservationOnly() ? 'OBSERVATION_ONLY' : 'NOT_EVALUATED',
      hasApiKey,
      hasApiSecret,
      scanConfig: scanConfig.value,
      activeExchanges: activeExchangesSetting.value,
      tradingProfile: tradingProfileSetting.value,
      modifySlTpAuto: modifySlTpAutoSetting.value
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 🔴 Rota para Ligar/Desligar o bot
router.post('/status', requireAdmin, async (req, res) => {
  try {
    const { active } = req.body;
    if (isObservationOnly() && active !== false) return res.status(403).json(observationOrderRefusal());
    await Settings.findOneAndUpdate(
      { key: 'bot_active' },
      { value: active, updatedAt: new Date() },
      { upsert: true }
    );
    
    logger.info(`⚙️ [NEXUS] Status alterado para: ${active ? 'LIGADO' : 'DESLIGADO'}`);
    
    // Se ligar, dispara uma varredura imediata para não precisar esperar os 15 min
    if (active) {
      runRotatingScanner({ mode: 'safe', market: 'futures', executeNexus: true, source: 'bot_activation_scan', scanScope: 'rotation', respectFocus: true }).catch(err => {
        logger.error(`[NEXUS] Erro ao disparar scan inicial: ${err.message}`);
      });
    }

    res.json({ success: true, active });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/settings', requireAdmin, async (req, res) => {
  try {
    const { 
      mode, 
      risk, 
      apiKey, 
      apiSecret, 
      geminiKey, 
      scanInterval, 
      riskConfig, 
      scanConfig,
      activeExchanges,
      active_exchanges,
      tradingProfile,
      trading_profile,
      modifySlTpAuto,
      modify_sl_tp_auto
    } = req.body;
    if (isObservationOnly() && mode && String(mode).trim().toUpperCase() !== 'TEST') {
      return res.status(403).json(observationOrderRefusal());
    }
    
    if (mode) {
       process.env.TRADING_MODE = mode;
       await Settings.findOneAndUpdate({ key: 'trading_mode' }, { value: mode }, { upsert: true });
    }
    if (risk) {
       process.env.RISK_PER_TRADE = risk.toString();
       await Settings.findOneAndUpdate({ key: 'risk_per_trade' }, { value: risk }, { upsert: true });
    }
    
    if (riskConfig) {
       await Settings.findOneAndUpdate({ key: 'risk_config' }, { value: riskConfig }, { upsert: true });
       await riskGuard.loadConfig(); // Recarregar em memória
    }

    if (scanConfig) {
      await Settings.findOneAndUpdate({ key: 'scan_config' }, { value: scanConfig }, { upsert: true });
      logger.info(`🎯 [SCAN-V2] Nova config de varredura: ${scanConfig.mode}`);
    }

    // ── NOVAS CONFIGURAÇÕES ADICIONADAS ──
    const targetActiveExchanges = activeExchanges !== undefined ? activeExchanges : active_exchanges;
    if (targetActiveExchanges !== undefined) {
      await Settings.findOneAndUpdate({ key: 'active_exchanges' }, { value: targetActiveExchanges }, { upsert: true });
      logger.info(`🔌 [SETTINGS] active_exchanges atualizado para: ${JSON.stringify(targetActiveExchanges)}`);
    }

    const targetTradingProfile = tradingProfile !== undefined ? tradingProfile : trading_profile;
    if (targetTradingProfile !== undefined) {
      await Settings.findOneAndUpdate({ key: 'trading_profile' }, { value: String(targetTradingProfile).toUpperCase() }, { upsert: true });
      logger.info(`🛡️ [SETTINGS] trading_profile atualizado para: ${targetTradingProfile}`);
    }

    const targetModifySlTpAuto = modifySlTpAuto !== undefined ? modifySlTpAuto : modify_sl_tp_auto;
    if (targetModifySlTpAuto !== undefined) {
      const parsedBool = targetModifySlTpAuto === true || targetModifySlTpAuto === 'true';
      await Settings.findOneAndUpdate({ key: 'modify_sl_tp_auto' }, { value: parsedBool }, { upsert: true });
      logger.info(`🎯 [SETTINGS] modify_sl_tp_auto atualizado para: ${parsedBool}`);
    }

    // Atualiza chaves API se fornecidas e se não forem a máscara de visualização
    if (apiKey && apiKey !== '****************') process.env.BINANCE_API_KEY = apiKey;
    if (apiSecret && apiSecret !== '****************') process.env.BINANCE_API_SECRET = apiSecret;
    if (geminiKey && geminiKey !== '****************') process.env.GEMINI_API_KEY = geminiKey;

    // Atualiza intervalo de scan se fornecido
    if (scanInterval) {
      const { schedulerService } = await import('../services/schedulerService.js');
      await schedulerService.updateInterval(parseInt(scanInterval));
    }

    // Força o executor a se reconectar com as novas chaves/modo
    // Persistir parametros nao deve falhar por uma indisponibilidade
    // transitoria ao reconstruir adaptadores de exchange.
    const syncQueued = Boolean(executorReinitPromise);
    if (!executorReinitPromise) {
      executorReinitPromise = Promise.resolve()
        .then(() => binanceExecutor.reinit())
        .catch((syncError) => {
          logger.error(`[BOT] Falha ao reinicializar exchanges apos salvar configuracoes: ${syncError.stack || syncError.message}`);
        })
        .finally(() => {
          executorReinitPromise = null;
        });
    }
    
    logger.info(`⚙️ [BOT] Configurações aplicadas: MODO=${mode}, RISCO=${risk}% ${scanInterval ? `, INTERVALO=${scanInterval}m` : ''}`);
    
    res.json({
      success: true,
      message: syncWarning ? 'Configurações salvas com aviso.' : 'Configurações aplicadas e bot sincronizado!',
      syncWarning,
      syncQueued,
      syncInProgress: true
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Adicionar endpoint de status do scheduler
router.get('/scheduler', requireAdmin, async (req, res) => {
  try {
    const { schedulerService } = await import('../services/schedulerService.js');
    res.json({ success: true, ...schedulerService.getStatus() });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 🛡️ Rota para obter status do Risk Guard (Circuit Breaker)
router.get('/risk', requireAdmin, async (req, res) => {
  try {
    res.json({ success: true, ...riskGuard.getRiskStatus() });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/operation-diagnostics', requireAdmin, async (req, res) => {
  try {
    const hours = Number(req.query.hours || 3);
    const sampleLimit = Number(req.query.sampleLimit || 5000);
    res.json({
      success: true,
      ...getOperationDiagnostics({ hours, sampleLimit })
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/simulated-audit', requireAdmin, async (req, res) => {
  try {
    const { simulatedNexusAuditService, getAuditDayKey } = await import('../services/simulatedNexusAuditService.js');
    const sourceGroup = String(req.query.scope || req.query.sourceGroup || 'all').toLowerCase();
    const allowed = new Set(['all', 'radar', 'autoscan', 'manual', 'execution', 'other']);
    const dashboard = await simulatedNexusAuditService.getSimulatedAuditDashboard({
      sourceGroup: allowed.has(sourceGroup) ? sourceGroup : 'all',
      date: req.query.date || getAuditDayKey(),
      limit: Math.min(Number(req.query.limit || 100), 500)
    });
    res.json({ success: true, ...dashboard });
  } catch (error) {
    logger.error(`[NEXUS SIM AUDIT] Erro ao carregar dashboard: ${error.message}`);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/simulated-audit/run', requireAdmin, async (req, res) => {
  try {
    const { simulatedNexusAuditService, getAuditDayKey } = await import('../services/simulatedNexusAuditService.js');
    const monitor = await simulatedNexusAuditService.monitorOpenSimulatedTrades({ limit: 200 });
    const date = req.body?.date || getAuditDayKey();
    const daily = await Promise.all(['all', 'radar', 'autoscan', 'manual', 'execution', 'other'].map(sourceGroup =>
      simulatedNexusAuditService.buildAndSaveDailyAudit({ date, sourceGroup })
    ));
    res.json({ success: true, monitor, daily: daily.map(item => item.toObject ? item.toObject() : item) });
  } catch (error) {
    logger.error(`[NEXUS SIM AUDIT] Erro ao executar auditoria manual: ${error.message}`);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 🧭 BTC Macro Compass - Institutional Market Reading
const BTC_COMPASS_CACHE_TTL_MS = 15 * 60 * 1000;
router.post('/simulated-audit/reset', requireAdmin, async (req, res) => {
  try {
    const { simulatedNexusAuditService } = await import('../services/simulatedNexusAuditService.js');
    const result = await simulatedNexusAuditService.resetSimulatedAuditHistory({ resetAt: new Date() });
    res.json({ success: true, ...result });
  } catch (error) {
    logger.error(`[NEXUS SIM AUDIT] Erro ao resetar historico simulado: ${error.message}`);
    res.status(500).json({ success: false, error: error.message });
  }
});

let btcMacroCompassCache = null;

router.get('/btc-macro-compass', async (req, res) => {
  try {
    const now = Date.now();
    if (btcMacroCompassCache?.expiresAt > now && btcMacroCompassCache?.data) {
      return res.json({
        success: true,
        cached: true,
        cachePolicy: 'closed_candles_15m_ttl',
        cacheUpdatedAt: new Date(btcMacroCompassCache.updatedAt).toISOString(),
        ...btcMacroCompassCache.data
      });
    }

    const compass = await getBTCMacroCompass();
    if (!compass) {
      return res.status(500).json({ success: false, error: 'Falha ao gerar bússola macro.' });
    }
    btcMacroCompassCache = {
      updatedAt: now,
      expiresAt: now + BTC_COMPASS_CACHE_TTL_MS,
      data: compass
    };

    res.json({
      success: true,
      cached: false,
      cachePolicy: 'closed_candles_15m_ttl',
      cacheUpdatedAt: new Date(now).toISOString(),
      ...compass
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/trade-monitor', requireAdmin, async (req, res) => {
  try {
    const { tradeMonitorEngine } = await import('../services/TradeMonitorEngine.js');
    const status = await tradeMonitorEngine.getStatus();
    res.json({ success: true, ...status });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/trade-monitor/run', requireAdmin, async (req, res) => {
  try {
    if (isObservationOnly()) return res.status(403).json(observationOrderRefusal());
    const { tradeMonitorEngine } = await import('../services/TradeMonitorEngine.js');
    const result = await tradeMonitorEngine.runCycle({ source: 'manual_api' });
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Fechamento coordenado apenas de futuros globais rastreados.
router.post('/emergency-close-all', requireAdmin, async (req, res) => {
  try {
    if (isObservationOnly()) return res.status(403).json(observationOrderRefusal());
    const { globalKillSwitchService } = await import('../services/exchange/GlobalKillSwitchService.js');
    const result = await globalKillSwitchService.executeAll();
    
    if (result.success) {
      res.json({ success: true, ...result });
    } else {
      res.status(409).json({ ...result, success: false, error: result.error || 'EMERGENCY_EXPOSURE_UNRESOLVED' });
    }
  } catch (error) {
    logger.error(`[KILL-SWITCH-ROUTE] Erro fatal: ${error.message}`);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ⚡ Rota para Execução de Trade Manual via Nexus
router.post('/execute-manual', requireAdmin, async (req, res) => {
  try {
    if (isObservationOnly()) return res.status(403).json(observationOrderRefusal());
    const rawSignal = req.body;
    if (!rawSignal || !rawSignal.symbol) {
      return res.status(400).json({ success: false, error: 'Parâmetro symbol é obrigatório.' });
    }

    const requestedDirection = String(rawSignal.direction ?? rawSignal.signal ?? '').toUpperCase().trim();
    const direction = ['LONG', 'BUY'].includes(requestedDirection) ? 'LONG'
      : ['SHORT', 'SELL'].includes(requestedDirection) ? 'SHORT' : null;
    if (!direction) return res.status(400).json({ success: false, error: 'MANUAL_DIRECTION_REQUIRED', message: 'Informe uma direção LONG ou SHORT válida.' });
    const officialDirection = rawSignal.rawSignal == null ? null : String(rawSignal.rawSignal).toUpperCase().trim();
    const finalDecision = rawSignal.finalExecutionDecision;
    const explicitBlock = rawSignal.blockedByGuard === true || rawSignal.isExecutable === false ||
      (rawSignal.executionBlockers != null && (!Array.isArray(rawSignal.executionBlockers) || rawSignal.executionBlockers.length > 0)) ||
      (officialDirection !== null && officialDirection !== direction) ||
      (finalDecision && (finalDecision.authority !== 'final_execution_decision' || finalDecision.status !== 'ENTRY_RELEASED' ||
        finalDecision.isExecutable !== true || finalDecision.fullAuthorized !== true || finalDecision.direction !== direction));
    if (explicitBlock) return res.status(400).json({ success: false, error: 'MANUAL_DECISION_BLOCKED', message: 'A decisão informada não autoriza esta entrada.' });
    const marketType = String(rawSignal.marketType || '').toLowerCase().trim();
    if (!['spot', 'futures'].includes(marketType)) {
      return res.status(400).json({ success: false, error: 'MANUAL_MARKET_REQUIRED', message: 'Informe o mercado Spot ou Futures.' });
    }

    const parseFloatClean = (val) => {
      if (typeof val === 'number') return val;
      if (typeof val === 'string') {
        // Remover tudo exceto números, ponto e sinal de menos
        const cleaned = val.replace(/[^0-9.-]/g, '');
        const parsed = parseFloat(cleaned);
        return isNaN(parsed) ? 0 : parsed;
      }
      return 0;
    };

    // Sanear campos financeiros importantes
    const signal = {
      symbol: rawSignal.symbol,
      marketType,
      direction: direction,
      signal: direction,
      entryPrice: parseFloatClean(rawSignal.entryPrice || rawSignal.price),
      stopLoss: parseFloatClean(rawSignal.stopLoss || rawSignal.stop),
      takeProfit: parseFloatClean(rawSignal.takeProfit || rawSignal.tp1),
      takeProfit2: parseFloatClean(rawSignal.takeProfit2 || rawSignal.tp2) || null,
      takeProfit3: parseFloatClean(rawSignal.takeProfit3 || rawSignal.tp3) || null,
      confidenceScore: parseInt(rawSignal.confidenceScore || rawSignal.score || '90'),
      reason: rawSignal.reason || 'Execução manual via painel Cockpit',
      isManual: true,
      tradeStrategy: {
        entry: parseFloatClean(rawSignal.entryPrice || rawSignal.price),
        stopLoss: parseFloatClean(rawSignal.stopLoss || rawSignal.stop),
        takeProfit: parseFloatClean(rawSignal.takeProfit || rawSignal.tp1),
        takeProfit2: parseFloatClean(rawSignal.takeProfit2 || rawSignal.tp2) || null,
        takeProfit3: parseFloatClean(rawSignal.takeProfit3 || rawSignal.tp3) || null,
      }
    };

    logger.info(`[API] ⚡ Recebida ordem manual para ${signal.symbol} (${signal.direction})`);

    if (!(signal.stopLoss > 0) || !(signal.takeProfit > 0)) {
      return res.status(400).json({
        success: false,
        error: 'MANUAL_TRADE_REQUIRES_PROTECTION',
        message: 'Trade manual precisa ter Stop Loss e Take Profit validos antes de ser enviado ao Nexus.'
      });
    }

    const result = await binanceExecutor.executeTrade(signal, { isManual: true });

    if (result && result.success) {
      res.json({ success: true, data: result });
    } else {
      res.status(400).json({ success: false, error: result?.error || 'UNKNOWN_ERROR', message: result?.reason || 'Falha desconhecida na execução do trade.' });
    }
  } catch (error) {
    logger.error(`[API] Erro ao processar trade manual: ${error.message}`);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 🔄 Rota para ativar/desativar a gestão de stops pelo Nexus em um trade específico
router.post('/trades/:id/toggle-management', requireAdmin, async (req, res) => {
  try {
    if (isObservationOnly()) return res.status(403).json(observationOrderRefusal());
    const { id } = req.params;
    const { autoManage } = req.body;
    
    if (autoManage === undefined) {
      return res.status(400).json({ success: false, error: 'O parâmetro autoManage é obrigatório.' });
    }

    const trade = await Trade.findById(id);
    if (!trade) {
      return res.status(404).json({ success: false, error: 'Trade não encontrado.' });
    }

    trade.autoManage = autoManage === true;
    await trade.save();

    logger.info(`⚙️ [BOT] Gestão de stops alterada para ${trade.autoManage ? 'ATIVA' : 'INATIVA'} no trade ${trade.symbol} (${id})`);

    // Adiciona log de bot
    try {
      const { BotLog } = await import('../models/BotLog.js');
      await BotLog.create({
        type: 'INFO',
        message: `⚙️ Gestão de stops alterada para ${trade.autoManage ? 'ATIVA' : 'INATIVA'} em ${trade.symbol}`,
        timestamp: new Date()
      });
    } catch (logErr) {
      logger.error(`[BOT] Erro ao salvar log de config de trade: ${logErr.message}`);
    }

    res.json({ success: true, id, autoManage: trade.autoManage });
  } catch (error) {
    logger.error(`[BOT] Erro ao alternar autoManage do trade: ${error.message}`);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 🎯 Rota para alterar SL/TP manualmente de um trade ativo
router.post('/trades/:id/update-protection', requireAdmin, async (req, res) => {
  try {
    if (isObservationOnly()) return res.status(403).json(observationOrderRefusal());
    const { id } = req.params;
    const { stopLoss, takeProfit } = req.body;
    
    const trade = await Trade.findById(id);
    if (!trade) return res.status(404).json({ success: false, error: 'Trade não encontrado.' });
    
    const newSl = stopLoss == null || stopLoss === '' ? null : Number(stopLoss);
    const newTp = takeProfit == null || takeProfit === '' ? null : Number(takeProfit);
    if ((newSl === null && newTp === null) ||
        [newSl, newTp].some(value => value !== null && (!Number.isFinite(value) || value <= 0))) {
      return res.status(400).json({ success: false, error: 'INVALID_PROTECTION_LEVEL' });
    }

    const exchangeName = trade.exchange || 'binance';

    const updated = await tradeMonitorEngine.withPhysicalExitLock(trade, async guard => {
      if (trade.status !== 'OPEN' || trade.monitor?.physicalExit || trade.monitor?.entryPending) return false;
      if (!['REAL', 'TEST'].includes(trade.mode)) return false;
      if (trade.mode === 'REAL') {
        if (newSl !== null) {
          const slOk = await binanceExecutor.ensureStopLoss(trade.symbol, trade.side, newSl, trade.amount, trade.stopLoss, exchangeName, trade, guard);
          if (!slOk) return false;
        }
        if (newTp !== null) {
          const targets = [ { price: newTp, pct: 1.0, label: 'TP Atualizado Manualmente' } ];
          const tpIds = await binanceExecutor.replaceTakeProfitOrders(trade.symbol, trade.side, trade.amount, targets, exchangeName, trade.tpOrderIds || [], guard);
          if (!Array.isArray(tpIds)) return false;
          trade.tpOrderIds = tpIds;
          if (tpIds.length !== targets.length) {
            trade.orderState = 'PROTECTED_WITH_TP_PENDING';
            await trade.save();
            return false;
          }
        }
      }
      if (newSl !== null) trade.stopLoss = newSl;
      if (newTp !== null) {
        trade.takeProfit = newTp;
        trade.takeProfit2 = null;
        trade.takeProfit3 = null;
      }
      await trade.save();
      return true;
    });
    if (!updated) return res.status(409).json({ success: false, error: 'PROTECTION_UPDATE_NOT_CONFIRMED' });
    logger.info(`⚙️ [BOT] SL/TP atualizados manualmente no trade ${trade.symbol} (${id}). SL: ${newSl}, TP: ${newTp}`);
    res.json({ success: true, trade });
  } catch (error) {
    logger.error(`[BOT] Erro ao atualizar SL/TP do trade: ${error.message}`);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ⛔ Rota para fechar operação manualmente
router.post('/trades/:id/close', requireAdmin, async (req, res) => {
  try {
    if (isObservationOnly()) return res.status(403).json(observationOrderRefusal());
    const { id } = req.params;
    const trade = await Trade.findById(id);
    if (!trade) return res.status(404).json({ success: false, error: 'Trade não encontrado.' });
    if (trade.status !== 'OPEN') return res.status(400).json({ success: false, error: 'Trade não está aberto.' });

    const closed = await tradeMonitorEngine.closeTrade(trade, {}, 'Fechamento manual pelo painel de monitoramento', false);
    if (!closed) return res.status(409).json({ success: false, error: 'CLOSE_NOT_CONFIRMED' });
    logger.info(`⚙️ [BOT] Trade ${trade.symbol} (${id}) fechado manualmente.`);
    res.json({ success: true, trade });
  } catch (error) {
    logger.error(`[BOT] Erro ao fechar trade manualmente: ${error.message}`);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 🧠 ROTEADOR DO CÉREBRO ADAPTATIVO (Fase 5)
router.get('/adaptive-brain', requireAdmin, async (req, res) => {
  try {
    const { decisionAutoLearner } = await import('../services/analysis/decisionAutoLearner.js');
    await decisionAutoLearner.init();
    res.json({
      success: true,
      status: decisionAutoLearner.activeWeights
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/adaptive-brain/reset', requireAdmin, async (req, res) => {
  try {
    const { decisionAutoLearner } = await import('../services/analysis/decisionAutoLearner.js');
    const weights = await decisionAutoLearner.resetToFactory();
    res.json({
      success: true,
      message: 'Calibragem de fábrica restaurada com sucesso!',
      status: weights
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/adaptive-brain/toggle', requireAdmin, async (req, res) => {
  try {
    const { enabled } = req.body;
    const { decisionAutoLearner } = await import('../services/analysis/decisionAutoLearner.js');
    const weights = await decisionAutoLearner.setEnabled(enabled);
    const activationApplied = !enabled || weights.enabled === true;
    res.json({
      success: activationApplied,
      message: activationApplied
        ? `Cérebro adaptativo ${weights.enabled ? 'ativado' : 'desativado'}.`
        : 'Ativacao bloqueada pela politica operacional.',
      status: weights
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/adaptive-brain/trigger', requireAdmin, async (req, res) => {
  try {
    const { decisionAutoLearner } = await import('../services/analysis/decisionAutoLearner.js');
    const result = await decisionAutoLearner.runDailyOptimization();
    res.json({
      success: result.success,
      message: result.success ? 'Otimização executada e aplicada com sucesso!' : result.reason,
      status: decisionAutoLearner.activeWeights
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/telegram/destinations', requireAdmin, async (_req, res) => {
  try {
    const destinations = await telegramDestinationService.list({ force: true });
    res.set('Cache-Control', 'no-store');
    res.json({
      success: true,
      configured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
      categories: telegramAlertCategories,
      destinations
    });
  } catch {
    res.status(503).json({ success: false, error: 'TELEGRAM_DESTINATIONS_UNAVAILABLE' });
  }
});

router.post('/telegram/destinations', requireAdmin, async (req, res) => {
  try {
    const destination = await telegramDestinationService.create(req.body || {});
    res.status(201).json({ success: true, destination });
  } catch (error) {
    respondTelegramDestinationError(res, error);
  }
});

router.put('/telegram/destinations/:id', requireAdmin, async (req, res) => {
  try {
    const destination = await telegramDestinationService.update(req.params.id, req.body || {});
    if (!destination) return res.status(404).json({ success: false, error: 'TELEGRAM_DESTINATION_NOT_FOUND' });
    res.json({ success: true, destination });
  } catch (error) {
    respondTelegramDestinationError(res, error);
  }
});

router.delete('/telegram/destinations/:id', requireAdmin, async (req, res) => {
  try {
    const removed = await telegramDestinationService.remove(req.params.id);
    if (!removed) return res.status(404).json({ success: false, error: 'TELEGRAM_DESTINATION_NOT_FOUND' });
    res.json({ success: true });
  } catch {
    res.status(503).json({ success: false, error: 'TELEGRAM_DESTINATION_DELETE_FAILED' });
  }
});

router.post('/telegram/destinations/:id/test', requireAdmin, async (req, res) => {
  try {
    const destination = (await telegramDestinationService.list({ force: true }))
      .find(item => item.id === req.params.id);
    if (!destination) return res.status(404).json({ success: false, error: 'TELEGRAM_DESTINATION_NOT_FOUND' });
    const receipt = await telegramService.sendMessageToDestination(
      '<b>Teste de envio Andros</b>\n\nEste destino recebeu a mensagem de teste.',
      destination,
      { category: 'system', phase: 'DESTINATION_TEST' }
    );
    res.status(receipt.delivered ? 200 : 502).json({ success: receipt.delivered, receipt });
  } catch {
    res.status(502).json({ success: false, error: 'TELEGRAM_TEST_DELIVERY_FAILED' });
  }
});

router.get('/telegram/deliveries', requireAdmin, (req, res) => {
  const history = telegramDestinationService.history({
    destinationId: req.query.destinationId,
    limit: req.query.limit
  });
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, deliveries: history });
});

export default router;
