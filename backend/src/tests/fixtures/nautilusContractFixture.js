export function validNautilusContract(overrides = {}) {
  return {
    contractVersion: 'andros-nautilus-v1', signalId: 'sig-1', correlationId: 'corr-1', source: 'AUTO_SIGNAL', mode: 'SHADOW',
    createdAt: '2026-09-02T12:00:00.000Z', decisionTimestamp: '2026-09-02T12:00:00.000Z', market: 'crypto', marketType: 'spot', venue: 'BINANCE',
    symbol: 'BTC/USDT', instrumentId: 'BTCUSDT.BINANCE', baseAsset: 'BTC', quoteAsset: 'USDT', pricePrecision: 2, quantityPrecision: 6,
    minQuantity: 0.00001, minNotional: 5, timeframe: '5m', direction: 'LONG', signalStage: 'EXECUTABLE', setupType: 'PULLBACK', regime: 'PULLBACK_LONG', score: 80,
    entry: { type: 'LIMIT', idealPrice: 100, zoneLow: 99, zoneHigh: 101 }, stopLoss: 95,
    takeProfits: [{ level: 1, price: 105, closePercentage: 50 }, { level: 2, price: 110, closePercentage: 25 }, { level: 3, price: 115, closePercentage: 25 }],
    moveStopToBreakevenAfter: 'TP1', risk: { capital: 1000, riskPercentage: 1, maxLoss: 10 },
    costModel: { makerFee: 0.001, takerFee: 0.001, estimatedSlippageBps: 5 },
    dataSnapshot: { lastClosedCandleTimestamp: '2026-09-02T11:59:59.999Z', dataHash: 'a'.repeat(64), candlesHash: 'b'.repeat(64) },
    guards: [], blockers: [], metadata: {}, ...overrides
  };
}
