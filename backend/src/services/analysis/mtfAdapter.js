function normalizeCompositeDirection(direction) {
  const text = String(direction || '').toUpperCase();
  if (['LONG', 'BUY', 'BULLISH', 'COMPRAR', 'ALTA'].includes(text)) return 'LONG';
  if (['SHORT', 'SELL', 'BEARISH', 'VENDER', 'BAIXA'].includes(text)) return 'SHORT';
  return 'NEUTRAL';
}

function findTimeframeDirection(composite = {}, timeframe) {
  const readings = Array.isArray(composite.timeframes)
    ? composite.timeframes
    : Object.entries(composite.readings || {}).map(([tf, value]) => ({ timeframe: tf, ...value }));
  return readings.find((item) => String(item.timeframe).toLowerCase() === timeframe)?.direction;
}

export function getOfficialMultiTFTrend(composite = null, fallbackTrend = {}) {
  if (!composite) {
    return {
      d1: fallbackTrend.d1,
      h4: fallbackTrend.h4,
      h1: fallbackTrend.h1,
      source: 'marketData.trend fallback'
    };
  }

  return {
    d1: normalizeCompositeDirection(findTimeframeDirection(composite, '1d')),
    h4: normalizeCompositeDirection(findTimeframeDirection(composite, '4h')),
    h1: normalizeCompositeDirection(findTimeframeDirection(composite, '1h')),
    source: 'buildMultiTimeframeComposite'
  };
}
