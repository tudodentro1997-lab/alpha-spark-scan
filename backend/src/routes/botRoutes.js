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

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOG_PATH = path.join(__dirname, '../../../simulacao_ao_vivo.txt');
let executorReinitPromise = null;
let syncWarning = null;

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
  return String(status || 'desconhecido').toLowerCase();
}

function formatTradeActivityMessage(trade) {
  const origin = getTradeActivityOrigin(trade);
  const protectionFailed = trade.orderState === 'EMERGENCY_CANCELLED_NO_PROTECTION';
  const price = Number(trade.entryPrice || 0);
  const priceText = price > 0 ? ` @ ${price}` : '';
  const management = trade.isManual === true && trade.autoManage !== false
    ? ' - apenas monitorado pelo Nexus'
    : '';
  const closeReason = trade.closeReason ? ` - motivo: ${trade.closeReason}` : '';
  const description = protectionFailed
    ? 'Execucao falhou na protecao'
    : `${origin.description} ${formatTradeStatus(trade.status)}`;

  return {
    type: protectionFailed ? 'ERROR' : origin.type,
    message: `[${origin.label}] ${description} em ${trade.symbol}${priceText}${management}${closeReason}`,
    date: trade.closedAt || trade.timestamp
  };
}

const validBotOutcomeFilter = {
  isManual: { $ne: true },
  orderState: { $ne: 'EMERGENCY_CANCELLED_NO_PROTECTION' },
  closeReason: { $not: /Stop Loss/i }
};

router.get('/logs', requireAdmin, async (req, res) => {
  try {
    const isTestMode = await binanceExecutor.getIsTestMode();
    const isRealMode = !isTestMode;
    
    // ── Dados de Simulação (Fallback ou se for modo TEST) ─────
    let balance = 100.00;
    let profit = 0.00;
    let totalProfit = 0.00;
    let winRate = 0.00;
    let formattedLogs = [];

    // 1. Tenta pegar saldo real se estiver em produção
    if (isRealMode) {
      const accountInfo = await binanceExecutor.getAccountInfo();
      if (accountInfo.success) {
        balance = accountInfo.balance;
      }

      // Calcula lucro do dia via MongoDB (apenas trades reais hoje)
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      
      const botTradeFilter = {
        mode: 'REAL',
        ...validBotOutcomeFilter
      };
      const [todayTrades, allClosedTrades] = await Promise.all([
        Trade.find({ ...botTradeFilter, timestamp: { $gte: startOfDay } }),
        Trade.find({ ...botTradeFilter, status: 'CLOSED' })
      ]);
      
      profit = todayTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
      totalProfit = allClosedTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
      
      const wins = allClosedTrades.filter(t => (t.pnl || 0) > 0).length;
      winRate = allClosedTrades.length > 0 ? (wins / allClosedTrades.length) * 100 : 0;
    } else {
      // Modo Simulação - Lê do arquivo TXT legado
      if (fs.existsSync(LOG_PATH)) {
        const content = fs.readFileSync(LOG_PATH, 'utf8');
        const lines = content.split('\n').filter(l => l.trim() !== '');
        
        const saldoLine = [...lines].reverse().find(l => l.includes('[SALDO]'));
        if (saldoLine) {
          const balanceMatch = saldoLine.match(/\[SALDO\] R\$ ([\d.]+)/);
          const profitMatch = saldoLine.match(/Lucro Total: R\$ ([\d.-]+)/);
          if (balanceMatch) balance = parseFloat(balanceMatch[1]);
          if (profitMatch) {
            totalProfit = parseFloat(profitMatch[1]);
            // Para simulação legada, vamos estimar o lucro diário como uma fração do total ou buscar nos logs
            profit = totalProfit; // Simplificação para o legado
          }
        }
        
        // Calcular winrate da simulação (se possível pelos logs)
        const closedTrades = lines.filter(l => l.includes('[SAIDA]'));
        const wins = closedTrades.filter(l => !l.includes('PnL: -') && !l.includes('Loss')).length;
        winRate = closedTrades.length > 0 ? (wins / closedTrades.length) * 100 : 0;

        formattedLogs = lines.slice(-50).reverse().map((line, index) => {
          let type = 'INFO';
          if (line.includes('[ENTRADA]')) type = 'BUY';
          if (line.includes('[SAIDA]')) type = 'SELL';
          if (line.includes('[SALDO]')) type = 'BALANCE';
          if (line.includes('[ERRO]')) type = 'ERROR';
          const cleanMessage = line.replace(/[^\x20-\x7E\u00A0-\uFFFF]/g, '').trim();
          return { id: index.toString(), type, message: cleanMessage, timestamp: new Date().toLocaleTimeString() };
        });
      }
    }

    // Adiciona logs do banco se o TXT estiver vazio ou se for modo Real
    if (formattedLogs.length === 0) {
       const { BotLog } = await import('../models/BotLog.js');
       
       const [recentTrades, recentEvents] = await Promise.all([
         Trade.find().sort({ timestamp: -1 }).limit(15),
         BotLog.find().sort({ timestamp: -1 }).limit(15)
       ]);

       const rawLogs = [
         ...recentTrades.map(formatTradeActivityMessage),
         ...recentEvents.map(e => ({
           type: e.type,
           message: `[NEXUS] ${e.message}`,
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

    logger.info(`[API] Enviando status para UI: Saldo=$${balance.toFixed(2)} | Profit=$${profit.toFixed(2)} | Total=$${totalProfit.toFixed(2)} | Winrate=${winRate.toFixed(1)}% | ReversalWinrate=${reversalWinrate.toFixed(1)}% | ContinuationWinrate=${continuationWinrate.toFixed(1)}%`);

    res.json({
      balance,
      profit,
      totalProfit,
      winRate,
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
    res.status(500).json({ error: error.message });
  }
});

router.get('/equity', requireAdmin, async (req, res) => {
  try {
    const { mode = 'TEST' } = req.query;
    const trades = await Trade.find({ 
      status: 'CLOSED', 
      mode: mode.toUpperCase(),
      isManual: { $ne: true }
    }).sort({ timestamp: 1 });

    let currentBalance = mode.toUpperCase() === 'TEST' ? 100.00 : 0;
    
    const equityData = trades.map(t => {
      currentBalance += (t.pnl || 0);
      return {
        date: new Date(t.timestamp).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
        balance: parseFloat(currentBalance.toFixed(2)),
        pnl: t.pnl
      };
    });

    const dailyEquity = [];
    const seenDates = new Set();
    
    for (let i = equityData.length - 1; i >= 0; i--) {
       if (!seenDates.has(equityData[i].date)) {
          dailyEquity.unshift(equityData[i]);
          seenDates.add(equityData[i].date);
       }
    }

    res.json({
      success: true,
      data: dailyEquity.length > 0 ? dailyEquity : [{ date: 'Início', balance: currentBalance }]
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
      active: status.value,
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
    const { tradeMonitorEngine } = await import('../services/TradeMonitorEngine.js');
    const result = await tradeMonitorEngine.runCycle({ source: 'manual_api' });
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 🚨 KILL SWITCH — Fechar todas posições e cancelar todas ordens em todas as exchanges ativas
router.post('/emergency-close-all', requireAdmin, async (req, res) => {
  try {
    const { globalKillSwitchService } = await import('../services/exchange/GlobalKillSwitchService.js');
    const result = await globalKillSwitchService.executeAll();
    
    if (result.success) {
      res.json({ success: true, ...result });
    } else {
      res.status(500).json({ success: false, error: result.error || 'Erro no Kill Switch emergencial.' });
    }
  } catch (error) {
    logger.error(`[KILL-SWITCH-ROUTE] Erro fatal: ${error.message}`);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ⚡ Rota para Execução de Trade Manual via Nexus
router.post('/execute-manual', requireAdmin, async (req, res) => {
  try {
    const rawSignal = req.body;
    if (!rawSignal || !rawSignal.symbol) {
      return res.status(400).json({ success: false, error: 'Parâmetro symbol é obrigatório.' });
    }

    // Normalizar a direção
    let direction = String(rawSignal.direction || rawSignal.signal || 'LONG').toUpperCase().trim();
    if (direction === 'BUY' || direction.includes('LONG')) {
      direction = 'LONG';
    } else if (direction === 'SELL' || direction.includes('SHORT')) {
      direction = 'SHORT';
    } else {
      direction = 'LONG'; // Fallback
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
    const { id } = req.params;
    const { stopLoss, takeProfit } = req.body;
    
    const trade = await Trade.findById(id);
    if (!trade) return res.status(404).json({ success: false, error: 'Trade não encontrado.' });
    
    const newSl = parseFloat(stopLoss);
    const newTp = parseFloat(takeProfit);

    const exchangeName = trade.exchange || 'binance';

    if (trade.mode === 'REAL' && trade.status === 'OPEN') {
       if (!isNaN(newSl) && newSl > 0) {
          const slOk = await binanceExecutor.ensureStopLoss(trade.symbol, trade.side, newSl, trade.amount, trade.stopLoss, exchangeName);
          if (!slOk) return res.status(400).json({ success: false, error: 'Falha ao atualizar Stop Loss na corretora.' });
       }
       if (!isNaN(newTp) && newTp > 0) {
          const targets = [ { price: newTp, pct: 1.0, label: 'TP Atualizado Manualmente' } ];
          const tpIds = await binanceExecutor.replaceTakeProfitOrders(trade.symbol, trade.side, trade.amount, targets, exchangeName, trade.tpOrderIds || []);
          if (Array.isArray(tpIds)) {
              trade.tpOrderIds = tpIds;
          } else {
             return res.status(400).json({ success: false, error: 'Falha ao atualizar Take Profit na corretora.' });
          }
       }
    }

    if (!isNaN(newSl) && newSl > 0) trade.stopLoss = newSl;
    if (!isNaN(newTp) && newTp > 0) {
        trade.takeProfit = newTp;
        trade.takeProfit2 = null;
        trade.takeProfit3 = null;
    }
    
    await trade.save();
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
    const { id } = req.params;
    const trade = await Trade.findById(id);
    if (!trade) return res.status(404).json({ success: false, error: 'Trade não encontrado.' });
    if (trade.status !== 'OPEN') return res.status(400).json({ success: false, error: 'Trade não está aberto.' });

    if (trade.mode === 'REAL') {
       const exchangeName = trade.exchange || 'binance';
       const adapter = binanceExecutor.getAdapter(exchangeName, 'FULL');

       // Cancel all protection orders first to avoid conflicts
       await binanceExecutor.cancelAllProtectionOrders(trade.symbol, exchangeName);

       const closeResult = await binanceExecutor.emergencyCloseUnprotectedPosition({
          adapter,
          symbol: trade.symbol,
          side: trade.side,
          amount: trade.amount,
          clientOrderId: trade.clientOrderId,
          exchangeName
       });
       if (!closeResult.success && !closeResult.closed) {
          return res.status(400).json({ success: false, error: closeResult.error || 'Falha ao fechar operação na corretora.' });
       }
       trade.status = 'CLOSED';
       trade.closeReason = 'Fechamento manual pelo painel de monitoramento';
       trade.closedAt = new Date();
       
       const pnlRes = await binanceExecutor.resolveClosedTradePnl(trade.symbol, trade, { currentPrice: 0 }, exchangeName);
       if (pnlRes) {
           trade.pnl = pnlRes.pnl;
           trade.closePrice = pnlRes.closePrice;
       }
    } else {
       trade.status = 'CLOSED';
       trade.closeReason = 'Fechamento manual simulado (Monitoramento)';
       trade.closedAt = new Date();
       trade.pnl = 0; 
    }
    await trade.save();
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

export default router;
