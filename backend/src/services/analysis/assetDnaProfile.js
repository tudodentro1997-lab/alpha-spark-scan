import { Trade } from '../../models/Trade.js';
import { AssetDna } from '../../models/AssetDna.js';
import logger from '../../utils/logger.js';

/**
 * Retorna o perfil de DNA da moeda persistido ou cria um novo com valores padrão.
 */
export async function getAssetDnaProfile(symbol) {
  if (!symbol) return null;
  const cleanSymbol = symbol.toUpperCase().trim();
  
  try {
    let dna = await AssetDna.findOne({ symbol: cleanSymbol });
    if (!dna) {
      dna = await AssetDna.create({
        symbol: cleanSymbol,
        winrate: 0,
        totalTrades: 0,
        winTrades: 0,
        lossTrades: 0,
        totalPnl: 0,
        fakeoutRatio: 0,
        averageWin: 0,
        averageLoss: 0,
        lastCalibratedAt: new Date()
      });
    }
    return dna;
  } catch (err) {
    logger.error(`[DNA] Erro ao obter perfil de DNA para ${cleanSymbol}: ${err.message}`);
    return {
      symbol: cleanSymbol,
      winrate: 0,
      totalTrades: 0,
      winTrades: 0,
      lossTrades: 0,
      totalPnl: 0,
      fakeoutRatio: 0,
      averageWin: 0,
      averageLoss: 0,
      lastCalibratedAt: new Date()
    };
  }
}

/**
 * Recalcula as métricas históricas de trade para um ativo e atualiza seu DNA no banco.
 */
export async function calibrateAssetDna(symbol) {
  if (!symbol) return null;
  const cleanSymbol = symbol.toUpperCase().trim();
  
  try {
    const closedTrades = await Trade.find({
      symbol: cleanSymbol,
      status: 'CLOSED'
    });
    
    if (closedTrades.length === 0) {
      return await getAssetDnaProfile(cleanSymbol);
    }
    
    const totalTrades = closedTrades.length;
    let winTrades = 0;
    let lossTrades = 0;
    let totalPnl = 0;
    let totalWinPnl = 0;
    let totalLossPnl = 0;
    let fakeoutTrades = 0;
    
    for (const t of closedTrades) {
      const pnl = t.pnl || 0;
      totalPnl += pnl;
      if (pnl > 0) {
        winTrades++;
        totalWinPnl += pnl;
      } else {
        lossTrades++;
        totalLossPnl += pnl;
        if (t.closeReason === 'STOP_LOSS' || t.closeReason === 'STOP' || t.monitor?.slHit === true) {
          fakeoutTrades++;
        }
      }
    }
    
    const winrate = (winTrades / totalTrades) * 100;
    const fakeoutRatio = lossTrades > 0 ? (fakeoutTrades / lossTrades) : 0;
    const averageWin = winTrades > 0 ? (totalWinPnl / winTrades) : 0;
    const averageLoss = lossTrades > 0 ? (totalLossPnl / lossTrades) : 0;
    
    const dna = await AssetDna.findOneAndUpdate(
      { symbol: cleanSymbol },
      {
        winrate: Number(winrate.toFixed(2)),
        totalTrades,
        winTrades,
        lossTrades,
        totalPnl: Number(totalPnl.toFixed(4)),
        fakeoutRatio: Number(fakeoutRatio.toFixed(4)),
        averageWin: Number(averageWin.toFixed(4)),
        averageLoss: Number(averageLoss.toFixed(4)),
        lastCalibratedAt: new Date()
      },
      { new: true, upsert: true }
    );
    
    logger.info(`[DNA] Perfil do ativo ${cleanSymbol} calibrado com sucesso. Winrate: ${dna.winrate}%, Total Trades: ${dna.totalTrades}`);
    return dna;
  } catch (err) {
    logger.error(`[DNA] Erro ao calibrar DNA do ativo ${cleanSymbol}: ${err.message}`);
    return await getAssetDnaProfile(cleanSymbol);
  }
}
