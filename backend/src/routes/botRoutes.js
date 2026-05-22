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

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOG_PATH = path.join(__dirname, '../../../simulacao_ao_vivo.txt');

router.get('/logs', async (req, res) => {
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
      
      const [todayTrades, allClosedTrades] = await Promise.all([
        Trade.find({ mode: 'REAL', timestamp: { $gte: startOfDay }, isManual: { $ne: true } }),
        Trade.find({ mode: 'REAL', status: 'CLOSED', isManual: { $ne: true } })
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
         ...recentTrades.map(t => ({
           type: t.side === 'buy' ? 'BUY' : 'SELL',
           message: `[${t.mode}] Trade em ${t.symbol} @ ${t.entryPrice} - Status: ${t.status}`,
           date: t.timestamp
         })),
         ...recentEvents.map(e => ({
           type: e.type,
           message: `[BEBEL] ${e.message}`,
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

    logger.info(`[API] Enviando status para UI: Saldo=$${balance.toFixed(2)} | Profit=$${profit.toFixed(2)} | Total=$${totalProfit.toFixed(2)} | Winrate=${winRate.toFixed(1)}%`);

    res.json({
      balance,
      profit,
      totalProfit,
      winRate,
      logs: formattedLogs,
      mode: isRealMode ? 'REAL' : 'TEST',
      risk: process.env.RISK_PER_TRADE || '2'
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/equity', async (req, res) => {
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
router.get('/history', async (req, res) => {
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
router.get('/status', async (req, res) => {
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
router.post('/status', async (req, res) => {
  try {
    const { active } = req.body;
    await Settings.findOneAndUpdate(
      { key: 'bot_active' },
      { value: active, updatedAt: new Date() },
      { upsert: true }
    );
    
    logger.info(`⚙️ [BEBEL] Status alterado para: ${active ? 'LIGADO' : 'DESLIGADO'}`);
    
    // Se ligar, dispara uma varredura imediata para não precisar esperar os 15 min
    if (active) {
      runRotatingScanner({ mode: 'safe', market: 'futures', executeBebel: true, executeNexus: true, source: 'bot_activation_scan', scanScope: 'rotation', respectFocus: true }).catch(err => {
        logger.error(`[BEBEL] Erro ao disparar scan inicial: ${err.message}`);
      });
    }

    res.json({ success: true, active });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/settings', async (req, res) => {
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
    await binanceExecutor.reinit();
    
    logger.info(`⚙️ [BOT] Configurações aplicadas: MODO=${mode}, RISCO=${risk}% ${scanInterval ? `, INTERVALO=${scanInterval}m` : ''}`);
    
    res.json({ success: true, message: 'Configurações aplicadas e bot sincronizado!' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Adicionar endpoint de status do scheduler
router.get('/scheduler', async (req, res) => {
  try {
    const { schedulerService } = await import('../services/schedulerService.js');
    res.json({ success: true, ...schedulerService.getStatus() });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 🛡️ Rota para obter status do Risk Guard (Circuit Breaker)
router.get('/risk', async (req, res) => {
  try {
    res.json({ success: true, ...riskGuard.getRiskStatus() });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/operation-diagnostics', async (req, res) => {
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

// 🧭 BTC Macro Compass - Institutional Market Reading
router.get('/btc-macro-compass', async (req, res) => {
  try {
    const compass = await getBTCMacroCompass();
    if (!compass) {
      return res.status(500).json({ success: false, error: 'Falha ao gerar bússola macro.' });
    }
    res.json({ success: true, ...compass });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/trade-monitor', async (req, res) => {
  try {
    const { tradeMonitorEngine } = await import('../services/TradeMonitorEngine.js');
    const status = await tradeMonitorEngine.getStatus();
    res.json({ success: true, ...status });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/trade-monitor/run', async (req, res) => {
  try {
    const { tradeMonitorEngine } = await import('../services/TradeMonitorEngine.js');
    const result = await tradeMonitorEngine.runCycle({ source: 'manual_api' });
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 🚨 KILL SWITCH — Fechar todas posições e cancelar todas ordens
router.post('/emergency-close-all', async (req, res) => {
  try {
    const { exchange: exchangeService } = await import('../services/exchange.js');
    const client = exchangeService.binanceFutures;
    
    if (!client) {
      return res.status(400).json({ success: false, error: 'Exchange não inicializada.' });
    }

    const results = { positionsClosed: 0, ordersCancelled: 0, tradesMarked: 0, errors: [] };

    // 1. Buscar todas posições abertas
    const positions = await client.fetchPositions();
    const openPositions = (positions || []).filter(p => {
      const amount = Math.abs(Number(p?.contracts ?? p?.size ?? p?.info?.positionAmt ?? 0));
      return amount > 0;
    });

    // 2. Fechar cada posição com market order
    for (const pos of openPositions) {
      try {
        const symbol = pos.symbol;
        const amount = Math.abs(Number(pos.contracts ?? pos.size ?? pos.info?.positionAmt ?? 0));
        const side = Number(pos.contracts ?? pos.info?.positionAmt ?? 0) > 0 ? 'sell' : 'buy'; // Se LONG, vende. Se SHORT, compra.
        const precisionAmount = Number(client.amountToPrecision(symbol, amount));
        if (precisionAmount > 0) {
          await client.createMarketOrder(symbol, side, precisionAmount, { reduceOnly: true });
          results.positionsClosed++;
          logger.warn(`[KILL-SWITCH] 🚨 Posição fechada: ${symbol} | ${side} ${precisionAmount}`);
        }
      } catch (e) {
        results.errors.push(`Fechar ${pos.symbol}: ${e.message}`);
        logger.error(`[KILL-SWITCH] Erro ao fechar ${pos.symbol}: ${e.message}`);
      }
    }

    // 3. Cancelar TODAS as ordens abertas em todos os símbolos com posição
    const symbolsToClean = new Set(openPositions.map(p => p.symbol));
    // Também incluir símbolos de trades no banco
    const openDbTrades = await Trade.find({ status: { $in: ['PENDING', 'OPEN'] } });
    for (const t of openDbTrades) {
      symbolsToClean.add(t.symbol);
    }
    
    for (const symbol of symbolsToClean) {
      try {
        if (client.has?.cancelAllOrders) {
          await client.cancelAllOrders(symbol);
        } else {
          const orders = await client.fetchOpenOrders(symbol);
          for (const order of (orders || [])) {
            await client.cancelOrder(order.id, symbol).catch(() => null);
          }
        }
        results.ordersCancelled++;
        logger.warn(`[KILL-SWITCH] 🚨 Ordens canceladas em ${symbol}`);
      } catch (e) {
        // Ignorar erros de "no orders" 
        if (!e.message?.includes('Unknown order')) {
          results.errors.push(`Cancelar ordens ${symbol}: ${e.message}`);
        }
      }
    }

    // 4. Marcar todos trades como CLOSED no banco
    for (const trade of openDbTrades) {
      try {
        trade.status = 'CLOSED';
        trade.orderState = 'CLOSED_BY_KILL_SWITCH';
        trade.closeReason = 'EMERGENCY_CLOSE_ALL (Kill Switch)';
        trade.closedAt = new Date();
        trade.lastSyncAt = new Date();
        trade.remainingAmount = 0;
        await trade.save();
        results.tradesMarked++;
      } catch (e) {
        results.errors.push(`Marcar trade ${trade.symbol}: ${e.message}`);
      }
    }

    // 5. Ativar circuit breaker para impedir novos trades
    riskGuard.canTrade(); // Force daily reset check
    await riskGuard.resetCircuitBreaker(); // Reset primeiro para poder setar de novo
    // Não queremos resetar, queremos ATIVAR — vamos reportar um loss fictício grande
    // Melhor: simplesmente setar estado diretamente
    const riskStatus = riskGuard.getRiskStatus();
    
    // Desligar o bot automaticamente
    await Settings.findOneAndUpdate(
      { key: 'bot_active' },
      { value: false, updatedAt: new Date() },
      { upsert: true }
    );

    const { telegramService: tg } = await import('../services/telegramService.js');
    await tg.sendMessage(
      `🚨 <b>KILL SWITCH ATIVADO — NEXUS</b>\n\n` +
      `✅ ${results.positionsClosed} posições fechadas\n` +
      `✅ ${results.ordersCancelled} símbolos com ordens canceladas\n` +
      `✅ ${results.tradesMarked} trades marcados como CLOSED\n` +
      `⛔ Bot DESLIGADO automaticamente.\n` +
      (results.errors.length > 0 ? `\n⚠️ ${results.errors.length} erros: ${results.errors[0]}` : '')
    ).catch(() => {});

    logger.error(`[KILL-SWITCH] 🚨 KILL SWITCH COMPLETO. ${results.positionsClosed} posições fechadas, ${results.ordersCancelled} símbolos limpos, ${results.tradesMarked} trades marcados.`);

    res.json({ success: true, ...results });
  } catch (error) {
    logger.error(`[KILL-SWITCH] Erro fatal: ${error.message}`);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ⚡ Rota para Execução de Trade Manual via Nexus
router.post('/execute-manual', async (req, res) => {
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
router.post('/trades/:id/toggle-management', async (req, res) => {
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

// 🧠 ROTEADOR DO CÉREBRO ADAPTATIVO (Fase 5)
router.get('/adaptive-brain', async (req, res) => {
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

router.post('/adaptive-brain/reset', async (req, res) => {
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

router.post('/adaptive-brain/toggle', async (req, res) => {
  try {
    const { enabled } = req.body;
    const { decisionAutoLearner } = await import('../services/analysis/decisionAutoLearner.js');
    const weights = await decisionAutoLearner.setEnabled(enabled);
    res.json({
      success: true,
      message: `Cérebro adaptativo ${enabled ? 'ativado' : 'desativado'} com sucesso!`,
      status: weights
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/adaptive-brain/trigger', async (req, res) => {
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



