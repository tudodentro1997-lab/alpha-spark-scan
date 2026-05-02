/**
 * ═══════════════════════════════════════════════════════
 *   ORDER BOOK ANALYZER — Liquidity Walls & Heatmap
 *   Detecta onde os "Grandes Players" estão com ordens 
 *   limitadas esperando (Passive Liquidity).
 * ═══════════════════════════════════════════════════════
 */

import logger from '../../utils/logger.js';

/**
 * Analisa o Order Book em busca de "paredes" de liquidez.
 * @param {object} depth - Objeto retornado pela CCXT fetchOrderBook
 * @param {number} currentPrice - Preço atual do ativo
 * @returns {object} análise das paredes e pressão de mercado
 */
export function analyzeOrderBook(depth, currentPrice) {
  if (!depth || !depth.bids || !depth.asks) return null;

  const bids = depth.bids; // [price, amount]
  const asks = depth.asks;

  // 1. Calcular volume médio para identificar "outliers" (paredes)
  const avgBidVolume = bids.reduce((sum, b) => sum + b[1], 0) / (bids.length || 1);
  const avgAskVolume = asks.reduce((sum, a) => sum + a[1], 0) / (asks.length || 1);

  // 2. Identificar Paredes Massivas (ex: 5x o volume médio)
  const buyWalls = bids
    .filter(b => b[1] > avgBidVolume * 4)
    .map(b => ({ price: b[0], amount: b[1], strength: b[1] / avgBidVolume, distance: ((currentPrice - b[0]) / currentPrice) * 100 }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  const sellWalls = asks
    .filter(a => a[1] > avgAskVolume * 4)
    .map(a => ({ price: a[0], amount: a[1], strength: a[1] / avgAskVolume, distance: ((a[0] - currentPrice) / currentPrice) * 100 }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  // 3. Imbalance de profundidade (Top 50 níveis)
  const totalBidVol = bids.slice(0, 50).reduce((sum, b) => sum + (b[0] * b[1]), 0);
  const totalAskVol = asks.slice(0, 50).reduce((sum, a) => sum + (a[0] * a[1]), 0);
  const imbalance = (totalBidVol - totalAskVol) / (totalBidVol + totalAskVol);

  // 4. Detecção de "Spoofing" básico (opcional futuro)
  // (Paredes muito longe do preço que somem/aparecem rápido)

  return {
    buyWalls,
    sellWalls,
    imbalance, // Positivo = mais compras passivas | Negativo = mais vendas passivas
    strongestBuyWall: buyWalls[0] || null,
    strongestSellWall: sellWalls[0] || null,
    totalDepthUSD: totalBidVol + totalAskVol,
    timestamp: Date.now()
  };
}

/**
 * Retorna bônus para o Score SMC baseado na liquidez passiva
 */
export function getOrderBookScoreBonus(obAnalysis, signalType) {
  if (!obAnalysis) return 0;

  let bonus = 0;

  // LONG: bônus se houver Buy Walls próximas (suporte)
  if (signalType === 'LONG') {
    const nearBuyWall = obAnalysis.buyWalls.find(w => w.distance < 0.5); // dentro de 0.5%
    if (nearBuyWall) bonus += 1.5;
    
    // Penalidade se houver Sell Wall massiva logo à frente
    const barrier = obAnalysis.sellWalls.find(w => w.distance < 1.0);
    if (barrier && barrier.strength > 10) bonus -= 1.0;

    if (obAnalysis.imbalance > 0.3) bonus += 1.0;
  }

  // SHORT: bônus se houver Sell Walls próximas (resistência)
  if (signalType === 'SHORT') {
    const nearSellWall = obAnalysis.sellWalls.find(w => w.distance < 0.5);
    if (nearSellWall) bonus += 1.5;

    const barrier = obAnalysis.buyWalls.find(w => w.distance < 1.0);
    if (barrier && barrier.strength > 10) bonus -= 1.0;

    if (obAnalysis.imbalance < -0.3) bonus += 1.0;
  }

  return bonus;
}
