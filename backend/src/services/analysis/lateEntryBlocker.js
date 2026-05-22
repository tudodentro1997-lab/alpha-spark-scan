/**
 * Late Entry Blocker
 * Evita que ordens sejam executadas com atraso excessivo ou slippage prejudicial,
 * eliminando o FOMO técnico de comprar no topo ou vender no fundo.
 */

export function detectLateEntryBlocker(currentPrice, idealEntryPrice, stopLoss, atr, direction) {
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
  let distanceMoved = 0;
  let reason = 'OK';

  if (dir === 'LONG') {
    if (cPrice > entryPrice) {
      distanceMoved = cPrice - entryPrice;
      const exceedsRiskThreshold = distanceMoved > (riskDistance * 0.15);
      const exceedsAtrThreshold = distanceMoved > (atrValue * 1.5);
      
      if (exceedsRiskThreshold || exceedsAtrThreshold) {
        isTooLate = true;
        reason = exceedsRiskThreshold ? 'LATE_ENTRY_DETECTED_RISK_EXCEEDED' : 'LATE_ENTRY_DETECTED_ATR_EXCEEDED';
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
      const exceedsRiskThreshold = distanceMoved > (riskDistance * 0.15);
      const exceedsAtrThreshold = distanceMoved > (atrValue * 1.5);
      
      if (exceedsRiskThreshold || exceedsAtrThreshold) {
        isTooLate = true;
        reason = exceedsRiskThreshold ? 'LATE_ENTRY_DETECTED_RISK_EXCEEDED' : 'LATE_ENTRY_DETECTED_ATR_EXCEEDED';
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
    isTooLate,
    isStopHit
  };
}
