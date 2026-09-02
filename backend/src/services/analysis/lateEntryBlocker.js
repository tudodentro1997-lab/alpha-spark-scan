/**
 * Late Entry Blocker
 * Evita que ordens sejam executadas com atraso excessivo ou slippage prejudicial,
 * eliminando o FOMO técnico de comprar no topo ou vender no fundo.
 */

export function detectLateEntryBlocker(currentPrice, idealEntryPrice, stopLoss, atr, direction, options = {}) {
  const cPrice = Number(currentPrice);
  const entryPrice = Number(idealEntryPrice);
  const slPrice = Number(stopLoss);
  const atrValue = Number(atr);
  const dir = String(direction).toUpperCase().trim();

  if (!cPrice || !entryPrice || !slPrice || !atrValue || (dir !== 'LONG' && dir !== 'SHORT')) {
    return { blocked: false, reason: 'OK', slippagePct: 0 };
  }

  const riskDistance = Math.abs(entryPrice - slPrice);
  if (riskDistance === 0) {
    return { blocked: false, reason: 'OK', slippagePct: 0 };
  }

  let isTooLate = false;
  let isStopHit = false;
  let isWarning = false;
  let distanceMoved = 0;
  let reason = 'OK';
  const warnRiskMultiple = Number(options.warnRiskMultiple ?? 0.15);
  const blockRiskMultiple = Number(options.blockRiskMultiple ?? 0.65);
  const warnAtrMultiple = Number(options.warnAtrMultiple ?? 0.9);
  const blockAtrMultiple = Number(options.blockAtrMultiple ?? 1.75);

  if (dir === 'LONG') {
    if (cPrice > entryPrice) {
      distanceMoved = cPrice - entryPrice;
      const exceedsRiskWarning = distanceMoved > (riskDistance * warnRiskMultiple);
      const exceedsAtrWarning = distanceMoved > (atrValue * warnAtrMultiple);
      const exceedsRiskThreshold = distanceMoved > (riskDistance * blockRiskMultiple);
      const exceedsAtrThreshold = distanceMoved > (atrValue * blockAtrMultiple);
      
      if (exceedsRiskThreshold || exceedsAtrThreshold) {
        isTooLate = true;
        reason = exceedsRiskThreshold ? 'LATE_ENTRY_SEVERE_RISK_EXCEEDED' : 'LATE_ENTRY_SEVERE_ATR_EXCEEDED';
      } else if (exceedsRiskWarning || exceedsAtrWarning) {
        isWarning = true;
        reason = exceedsRiskWarning ? 'LATE_ENTRY_WARNING_RISK_USED' : 'LATE_ENTRY_WARNING_ATR_USED';
      }
    } else {
      // Preço abaixo da entrada (melhor RR ou stop atingido)
      if (cPrice <= slPrice) {
        isStopHit = true;
        reason = 'LATE_ENTRY_INVALIDATED_STOP_HIT';
      }
    }
  } else if (dir === 'SHORT') {
    if (cPrice < entryPrice) {
      distanceMoved = entryPrice - cPrice;
      const exceedsRiskWarning = distanceMoved > (riskDistance * warnRiskMultiple);
      const exceedsAtrWarning = distanceMoved > (atrValue * warnAtrMultiple);
      const exceedsRiskThreshold = distanceMoved > (riskDistance * blockRiskMultiple);
      const exceedsAtrThreshold = distanceMoved > (atrValue * blockAtrMultiple);
      
      if (exceedsRiskThreshold || exceedsAtrThreshold) {
        isTooLate = true;
        reason = exceedsRiskThreshold ? 'LATE_ENTRY_SEVERE_RISK_EXCEEDED' : 'LATE_ENTRY_SEVERE_ATR_EXCEEDED';
      } else if (exceedsRiskWarning || exceedsAtrWarning) {
        isWarning = true;
        reason = exceedsRiskWarning ? 'LATE_ENTRY_WARNING_RISK_USED' : 'LATE_ENTRY_WARNING_ATR_USED';
      }
    } else {
      // Preço acima da entrada (melhor RR ou stop atingido)
      if (cPrice >= slPrice) {
        isStopHit = true;
        reason = 'LATE_ENTRY_INVALIDATED_STOP_HIT';
      }
    }
  }

  const slippagePct = (Math.abs(cPrice - entryPrice) / entryPrice) * 100;

  return {
    blocked: isTooLate || isStopHit,
    reason,
    slippagePct: Number(slippagePct.toFixed(4)),
    distanceMoved,
    riskDistance,
    riskUsed: Number((riskDistance > 0 ? distanceMoved / riskDistance : 0).toFixed(4)),
    atrUsed: Number((atrValue > 0 ? distanceMoved / atrValue : 0).toFixed(4)),
    isWarning,
    isTooLate,
    isStopHit
  };
}
