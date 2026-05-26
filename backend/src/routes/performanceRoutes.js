import express from 'express';
import { TradeHistory } from '../models/TradeHistory.js';
import { requireAdmin, requireAuth } from '../middlewares/auth.js';
import logger from '../utils/logger.js';

const router = express.Router();

router.use(requireAuth);

function scopedPerformanceFilter(req, filter = {}) {
  if (req.user?.isAdmin) return filter;
  return { ...filter, userId: String(req.user.uid) };
}

router.get('/metrics', async (req, res) => {
  try {
    const { strategy, type } = req.query;
    
    let filter = {};
    if (strategy && strategy !== 'all') {
      filter.strategy = strategy;
    }
    if (type === 'manual') {
      filter.isManualTrade = true;
    } else if (type === 'all') {
      // Matches both
    } else {
      filter.isManualTrade = false; // Default to bot-only
    }
    
    // Contar apenas posições totalmente fechadas
    filter.status = 'CLOSED';

    const trades = await TradeHistory.find(scopedPerformanceFilter(req, filter));

    let totalTrades = trades.length;
    let wins = 0;
    let losses = 0;
    let totalPnl = 0;
    let grossProfit = 0;
    let grossLoss = 0;
    let sumWinPnl = 0;
    let sumLossPnl = 0;

    trades.forEach(t => {
      totalPnl += t.pnl;
      if (t.result === 'WIN' || t.pnl > 0) {
        wins++;
        grossProfit += t.pnl;
        sumWinPnl += t.pnl;
      } else if (t.result === 'LOSS' || t.pnl < 0) {
        losses++;
        grossLoss += Math.abs(t.pnl);
        sumLossPnl += Math.abs(t.pnl);
      }
    });

    const winRate = totalTrades > 0 ? (wins / totalTrades) * 100 : 0;
    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : (grossProfit > 0 ? 999 : 0);
    const avgWin = wins > 0 ? sumWinPnl / wins : 0;
    const avgLoss = losses > 0 ? sumLossPnl / losses : 0;
    
    // Expectativa Matemática = (WinRate * AvgWin) - (LossRate * AvgLoss)
    const winProb = wins / totalTrades || 0;
    const lossProb = losses / totalTrades || 0;
    const mathExpectancy = (winProb * avgWin) - (lossProb * avgLoss);

    res.json({
      success: true,
      data: {
        totalTrades,
        wins,
        losses,
        winRate,
        totalPnl,
        profitFactor,
        avgWin,
        avgLoss,
        mathExpectancy
      }
    });
  } catch (error) {
    logger.error(`[PERFORMANCE] Erro ao buscar métricas: ${error.message}`);
    res.status(500).json({ success: false, error: 'Internal Server Error' });
  }
});

router.get('/history', async (req, res) => {
  try {
    const { strategy, type, startDate, endDate, limit = 100 } = req.query;
    
    let filter = {};
    if (strategy && strategy !== 'all') {
      filter.strategy = strategy;
    }
    if (type === 'manual') {
      filter.isManualTrade = true;
    } else if (type === 'all') {
      // Matches both
    } else {
      filter.isManualTrade = false; // Default to bot-only
    }
    
    // Mostrar apenas o que já foi 100% finalizado
    filter.status = 'CLOSED';
    
    if (startDate || endDate) {
      filter.exitTime = {};
      if (startDate) filter.exitTime.$gte = new Date(startDate);
      if (endDate) filter.exitTime.$lte = new Date(endDate);
    }

    const trades = await TradeHistory.find(scopedPerformanceFilter(req, filter))
      .sort({ exitTime: -1 })
      .limit(parseInt(limit));

    res.json({ success: true, data: trades });
  } catch (error) {
    logger.error(`[PERFORMANCE] Erro ao buscar histórico: ${error.message}`);
    res.status(500).json({ success: false, error: 'Internal Server Error' });
  }
});

router.get('/equity-curve', async (req, res) => {
  try {
    const { strategy, type } = req.query;
    let filter = {};
    if (strategy && strategy !== 'all') filter.strategy = strategy;
    if (type === 'manual') {
      filter.isManualTrade = true;
    } else if (type === 'all') {
      // Matches both
    } else {
      filter.isManualTrade = false; // Default to bot-only
    }
    
    // Curva de capital só considera capital realizado
    filter.status = 'CLOSED';

    // Buscar trades ordenados por data (crescente)
    const trades = await TradeHistory.find(scopedPerformanceFilter(req, filter)).sort({ exitTime: 1 });

    let cumulativePnl = 0;
    const data = trades.map(t => {
      cumulativePnl += t.pnl;
      return {
        date: t.exitTime,
        pnl: cumulativePnl,
        tradePnl: t.pnl,
        symbol: t.symbol,
        result: t.result
      };
    });

    res.json({ success: true, data });
  } catch (error) {
    logger.error(`[PERFORMANCE] Erro ao buscar curva de capital: ${error.message}`);
    res.status(500).json({ success: false, error: 'Internal Server Error' });
  }
});

router.delete('/reset-history', requireAdmin, async (req, res) => {
  try {
    // Delete all records to start fresh
    await TradeHistory.deleteMany({});
    logger.info(`[PERFORMANCE] Histórico de trades apagado pelo usuário.`);
    res.json({ success: true, message: 'Histórico resetado com sucesso.' });
  } catch (error) {
    logger.error(`[PERFORMANCE] Erro ao resetar histórico: ${error.message}`);
    res.status(500).json({ success: false, error: 'Internal Server Error' });
  }
});

export default router;
