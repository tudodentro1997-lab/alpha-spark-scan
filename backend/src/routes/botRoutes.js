import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import logger from '../utils/logger.js';
import { Trade } from '../models/Trade.js';
import { Settings } from '../models/Settings.js';
import { binanceExecutor } from '../services/binanceExecutor.js';
import { runStreamingScan } from '../services/analysis/scanningService.js';

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOG_PATH = path.join(__dirname, '../../../simulacao_ao_vivo.txt');

router.get('/logs', async (req, res) => {
  try {
    const isRealMode = process.env.TRADING_MODE === 'REAL';
    
    // ── Dados de Simulação (Fallback ou se for modo TEST) ─────
    let balance = 100.00;
    let profit = 0.00;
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
      
      const todayTrades = await Trade.find({
        mode: 'REAL',
        timestamp: { $gte: startOfDay }
      });
      
      profit = todayTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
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
          if (profitMatch) profit = parseFloat(profitMatch[1]);
        }
        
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
       const recentTrades = await Trade.find().sort({ timestamp: -1 }).limit(10);
       formattedLogs = recentTrades.map((t, i) => ({
         id: `db-${i}`,
         type: t.side === 'buy' ? 'BUY' : 'SELL',
         message: `[${t.mode}] Trade em ${t.symbol} @ ${t.entryPrice} - Status: ${t.status}`,
         timestamp: t.timestamp.toLocaleTimeString()
       }));
    }

    res.json({
      balance,
      profit,
      logs: formattedLogs,
      mode: process.env.TRADING_MODE || 'TEST',
      risk: process.env.RISK_PER_TRADE || '2'
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 📊 Rota para obter o histórico de trades do MongoDB
router.get('/history', async (req, res) => {
  try {
    const trades = await Trade.find().sort({ timestamp: -1 }).limit(100);
    res.json({
      success: true,
      count: trades.length,
      trades: trades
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
    res.json({ success: true, active: status.value });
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
      runStreamingScan({ mode: 'safe', market: 'future' }).catch(err => {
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
    const { mode, risk, apiKey, apiSecret } = req.body;
    
    if (mode) process.env.TRADING_MODE = mode;
    if (risk) process.env.RISK_PER_TRADE = risk.toString();
    
    // Atualiza chaves API se fornecidas
    if (apiKey) process.env.BINANCE_API_KEY = apiKey;
    if (apiSecret) process.env.BINANCE_API_SECRET = apiSecret;

    // Força o executor a se reconectar com as novas chaves/modo
    await binanceExecutor.reinit();
    
    logger.info(`⚙️ [BOT] Configurações aplicadas: MODO=${mode}, RISCO=${risk}% ${apiKey ? '[API KEY ATUALIZADA]' : ''}`);
    
    res.json({ success: true, message: 'Configurações aplicadas e bot sincronizado!' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
