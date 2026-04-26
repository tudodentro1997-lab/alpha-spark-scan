import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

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
    const lines = content.split('\n').filter(l => l.trim() !== '').slice(-20).reverse();
    
    // Tenta extrair o saldo (simplificado para o exemplo)
    // Em um sistema real, leríamos do banco ou de um estado global
    let balance = 102.64; // Mock balance based on last backtest
    
    const formattedLogs = lines.map((line, index) => {
      let type = 'INFO';
      if (line.includes('[ENTRADA]')) type = 'BUY';
      if (line.includes('[SAIDA]')) type = 'SELL';
      if (line.includes('[ERRO]')) type = 'ERROR';

      return {
        id: index.toString(),
        type,
        message: line.replace(/[^\x20-\x7E]/g, '').trim(),
        timestamp: new Date().toLocaleTimeString()
      };
    });

    res.json({
      balance,
      profit: 2.64,
      logs: formattedLogs
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
