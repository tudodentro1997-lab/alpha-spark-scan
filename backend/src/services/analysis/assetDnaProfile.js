import { Trade } from '../../models/Trade.js';
import { AssetDna } from '../../models/AssetDna.js';
import logger from '../../utils/logger.js';

const MIN_DNA_RISK_SAMPLE = 10;

function normalizeCloseReason(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
}

export function isStopLossOutcome(trade = {}) {
  if (trade?.monitor?.slHit === true) return true;
  const reason = normalizeCloseReason(trade?.closeReason);
  if (!reason || reason.includes('FALHA NO STOP LOSS')) return false;
  return reason === 'STOP' ||
    reason === 'STOP_LOSS' ||
    reason === 'SL' ||
    /\bSTOP[\s_-]*LOSS(?:\s+ATINGIDO)?\b/.test(reason);
}

export function resolveAssetDnaThreshold({
  profile = null,
  userMinScore = 85
} = {}) {
  const requiredBase = Number.isFinite(Number(userMinScore)) ? Number(userMinScore) : 85;
  const totalTrades = Number(profile?.totalTrades || 0);
  const winrate = Number(profile?.winrate || 0);
  const fakeoutRatio = Number(profile?.fakeoutRatio || 0);
  let requiredMinScore = requiredBase;
  let reason = null;

  // DNA can make the gate safer, never easier. Positive history remains
  // diagnostic until it proves value in chronological out-of-sample tests.
  if (totalTrades >= MIN_DNA_RISK_SAMPLE && fakeoutRatio > 0.35) {
    requiredMinScore = Math.max(requiredMinScore, 90);
    reason = `DNA: Fakeout ratio elevado (${(fakeoutRatio * 100).toFixed(0)}%). Sarrafo elevado para ${requiredMinScore}.`;
  } else if (totalTrades >= MIN_DNA_RISK_SAMPLE && winrate < 40) {
    requiredMinScore = Math.max(requiredMinScore, 88);
    reason = `DNA: Winrate historico baixo (${winrate.toFixed(1)}%). Sarrafo elevado para ${requiredMinScore}.`;
  } else if (totalTrades > 0 && totalTrades < MIN_DNA_RISK_SAMPLE) {
    reason = `DNA: Amostra insuficiente (${totalTrades}/${MIN_DNA_RISK_SAMPLE}). Sarrafo nao foi reduzido.`;
  } else if (totalTrades >= MIN_DNA_RISK_SAMPLE && winrate >= 60 && fakeoutRatio <= 0.15) {
    reason = `DNA: Historico positivo (${winrate.toFixed(1)}%), mantido apenas como evidencia; sarrafo nao foi reduzido.`;
  }

  return {
    requiredMinScore,
    reason,
    sampleSize: totalTrades,
    minimumRiskSample: MIN_DNA_RISK_SAMPLE,
    canRelaxThreshold: false
  };
}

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
        reversalTrades: 0,
        reversalWins: 0,
        reversalWinrate: 0,
        continuationTrades: 0,
        continuationWins: 0,
        continuationWinrate: 0,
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
      reversalTrades: 0,
      reversalWins: 0,
      reversalWinrate: 0,
      continuationTrades: 0,
      continuationWins: 0,
      continuationWinrate: 0,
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
      status: 'CLOSED',
      orderState: { $ne: 'EMERGENCY_CANCELLED_NO_PROTECTION' }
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
    
    let reversalTrades = 0;
    let reversalWins = 0;
    let continuationTrades = 0;
    let continuationWins = 0;
    
    for (const t of closedTrades) {
      const pnl = t.pnl || 0;
      const isWin = pnl > 0;
      totalPnl += pnl;
      if (isWin) {
        winTrades++;
        totalWinPnl += pnl;
      } else {
        lossTrades++;
        totalLossPnl += pnl;
        if (isStopLossOutcome(t)) {
          fakeoutTrades++;
        }
      }
      
      // Separar por camadas do que o Nexus entende: Reversão vs Continuidade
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
    
    const winrate = (winTrades / totalTrades) * 100;
    const fakeoutRatio = lossTrades > 0 ? (fakeoutTrades / lossTrades) : 0;
    const averageWin = winTrades > 0 ? (totalWinPnl / winTrades) : 0;
    const averageLoss = lossTrades > 0 ? (totalLossPnl / lossTrades) : 0;
    
    const reversalWinrate = reversalTrades > 0 ? (reversalWins / reversalTrades) * 100 : 0;
    const continuationWinrate = continuationTrades > 0 ? (continuationWins / continuationTrades) * 100 : 0;
    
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
        reversalTrades,
        reversalWins,
        reversalWinrate: Number(reversalWinrate.toFixed(2)),
        continuationTrades,
        continuationWins,
        continuationWinrate: Number(continuationWinrate.toFixed(2)),
        lastCalibratedAt: new Date()
      },
      { new: true, upsert: true }
    );
    
    logger.info(`[DNA] Perfil do ativo ${cleanSymbol} calibrado com sucesso. Winrate: ${dna.winrate}%, Total Trades: ${dna.totalTrades}, Reversal Winrate: ${dna.reversalWinrate}% (${reversalWins}/${reversalTrades}), Continuation Winrate: ${dna.continuationWinrate}% (${continuationWins}/${continuationTrades})`);
    return dna;
  } catch (err) {
    logger.error(`[DNA] Erro ao calibrar DNA do ativo ${cleanSymbol}: ${err.message}`);
    return await getAssetDnaProfile(cleanSymbol);
  }
}
