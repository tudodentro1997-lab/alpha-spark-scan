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

const clamp = (value, min = 0, max = 100) => Math.max(min, Math.min(max, Number(value) || 0));

export function classifyContextualTimeframeState({
  direction = 'NEUTRAL',
  structure = {},
  rsiExtreme = false,
  macdLosing = false,
  adxLosing = false,
  adxValue = null,
  wickAgainst = false,
  extended = false,
  lowVolume = false,
  bodyEfficiency = 0
} = {}) {
  const compressionPressure = clamp(Math.round(
    (Number.isFinite(adxValue) && adxValue < 18 ? 45 : 0)
    + (lowVolume ? 25 : 0)
    + (structure.trend === 'ranging' ? 30 : 0)
  ));
  const exhaustionRisk = clamp(Math.round(
    (rsiExtreme ? 25 : 0)
    + (macdLosing ? 20 : 0)
    + (adxLosing ? 15 : 0)
    + (wickAgainst ? 20 : 0)
    + (extended ? 20 : 0)
  ));
  const reversalPressure = clamp(Math.round(
    (exhaustionRisk >= 55 ? 35 : 0)
    + (structure.choch ? 35 : 0)
    + (wickAgainst ? 15 : 0)
    + (macdLosing ? 15 : 0)
  ));
  const trendStrength = clamp(Math.round(
    (['bullish', 'bearish'].includes(structure.trend) ? 45 : 0)
    + (Number.isFinite(adxValue) ? Math.min(35, adxValue) : 0)
    + (structure.bos ? 20 : 0)
  ));
  let state = 'RANGE';
  if (compressionPressure >= 65) state = 'COMPRESSION';
  else if (reversalPressure >= 70) state = 'REVERSAL_FORMING';
  else if (exhaustionRisk >= 65) state = 'EXHAUSTION';
  else if (extended) state = 'EXTENDED_TREND';
  else if (structure.phase === 'pullback' && direction !== 'NEUTRAL') state = 'HEALTHY_PULLBACK';
  else if (trendStrength >= 65 && direction !== 'NEUTRAL') state = 'HEALTHY_TREND';
  else if (structure.bos && bodyEfficiency >= 0.6) state = 'IGNITION';
  return {
    state,
    trendStrength,
    exhaustionRisk,
    reversalPressure,
    compressionPressure,
    timingQuality: clamp(100 - exhaustionRisk - (extended ? 15 : 0)),
    evidence: [
      ...(rsiExtreme ? ['rsi_extreme'] : []),
      ...(macdLosing ? ['macd_losing_momentum'] : []),
      ...(adxLosing ? ['adx_decelerating'] : []),
      ...(wickAgainst ? ['rejection_wick_against_trend'] : []),
      ...(extended ? ['price_extended_from_ema21'] : []),
      ...(compressionPressure >= 65 ? ['compression_pressure'] : [])
    ]
  };
}

export function aggregateContextualTimeframeStates(readings = [], opposingPct = 0, direction = 'NEUTRAL') {
  const available = readings.filter(item => item?.available);
  const stateCounts = available.reduce((counts, item) => {
    counts[item.state] = (counts[item.state] || 0) + 1;
    return counts;
  }, {});
  const elevatedConflict = opposingPct >= 0.35
    || (available.some(item => ['EXHAUSTION', 'REVERSAL_FORMING'].includes(item.state))
      && available.some(item => item.state === 'HEALTHY_TREND'));
  return {
    stateCounts,
    elevatedConflict,
    entryAction: elevatedConflict
      ? 'WAIT'
      : available.some(item => item.state === 'EXTENDED_TREND')
        ? 'WAIT_PULLBACK'
        : direction === 'NEUTRAL'
          ? 'WAIT'
          : 'CONTEXT_ALIGNED'
  };
}
