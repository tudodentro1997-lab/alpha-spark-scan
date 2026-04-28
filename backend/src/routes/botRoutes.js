import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import logger from '../utils/logger.js';
import { Trade } from '../models/Trade.js';
import { Settings } from '../models/Settings.js';

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOG_PATH = path.join(__dirname, '../../../simulacao_ao_vivo.txt');

router.get('/logs', (req, res) => {
  try {
    if (!fs.existsSync(LOG_PATH)) {
      return res.json({ 
        balance: 100.00, 
        profit: 0, 
        logs: [{ id: '1', type: 'INFO', message: 'Iniciando monitoramento...', timestamp: new Date().toLocaleTimeString() }] 
      });
    }

    const content = fs.readFileSync(LOG_PATH, 'utf8');
    const lines = content.split('\n').filter(l => l.trim() !== '');
    
    // Tenta extrair o saldo e lucro do log real
    let balance = 100.00;
    let profit = 0.00;

    const saldoLine = [...lines].reverse().find(l => l.includes('[SALDO]'));
    if (saldoLine) {
      const balanceMatch = saldoLine.match(/\[SALDO\] R\$ ([\d.]+)/);
      const profitMatch = saldoLine.match(/Lucro Total: R\$ ([\d.-]+)/);
      if (balanceMatch) balance = parseFloat(balanceMatch[1]);
      if (profitMatch) profit = parseFloat(profitMatch[1]);
    } else {
        // Fallback: se não achar a linha de saldo, tenta calcular do histórico se possível
        // Mas por enquanto, vamos apenas manter o default de 100.00
    }
    
    const formattedLogs = lines.slice(-50).reverse().map((line, index) => {
      let type = 'INFO';
      if (line.includes('[ENTRADA]')) type = 'BUY';
      if (line.includes('[SAIDA]')) type = 'SELL';
      if (line.includes('[SALDO]')) type = 'BALANCE';
      if (line.includes('[ERRO]')) type = 'ERROR';

      // Limpa caracteres especiais do log (emojis, etc) para evitar quebra no JSON
      const cleanMessage = line.replace(/[^\x20-\x7E\u00A0-\uFFFF]/g, '').trim();

      return {
        id: index.toString(),
        type,
        message: cleanMessage,
        timestamp: new Date().toLocaleTimeString()
      };
    });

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
    res.json({ success: true, active });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/settings', (req, res) => {
  try {
    const { mode, risk } = req.body;
    
    if (mode) process.env.TRADING_MODE = mode;
    if (risk) process.env.RISK_PER_TRADE = risk.toString();

    // Em um sistema real, aqui atualizaríamos o arquivo .env permanentemente
    // Para este ambiente, estamos atualizando o processo em memória.
    
    logger.info(`⚙️ [BOT] Configurações atualizadas via App: MODO=${mode}, RISCO=${risk}%`);
    
    res.json({ success: true, message: 'Configurações aplicadas com sucesso!' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
