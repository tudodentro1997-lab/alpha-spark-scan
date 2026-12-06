const WINDOW_OFFSETS_MINUTES = [-60, -30, -15, 0, 15, 30, 60, 240];

export function buildAndrosMovementTimeline({ observation, outcome, snapshots = [] }) {
  if (!observation) throw new Error('Observation is required to build Andros movement timeline.');
  const anchorTime = new Date(observation.timestamp || observation.createdAt);
  const expectedDirection = expectedDirectionForEvent(observation.eventType);
  const primaryTimeframe = observation.primaryTimeframe || '15m';
  const windows = WINDOW_OFFSETS_MINUTES.map(offsetMinutes => buildWindow({
    offsetMinutes,
    anchorTime,
    primaryTimeframe,
    snapshots
  }));
  const leadLag = classifyIndicatorLeadLag({ expectedDirection, windows });
  const movementClass = classifyMovement(outcome?.movePct);
  const candleIndicatorRead = buildCandleIndicatorRead({ expectedDirection, windows, leadLag, outcome });
  const timelineReadyAt = new Date(anchorTime.getTime() + 240 * 60_000);
  const futureWindowAvailable = windows.some(window => window.offsetMinutes === 240 && window.available);
  const futureWindowMatured = Date.now() >= timelineReadyAt.getTime();
  const availableWindows = windows.filter(window => window.available).length;
  const status = !futureWindowMatured
    ? 'pending_future'
    : futureWindowAvailable
      ? 'complete_pending_learning'
      : 'complete_with_gaps_pending_learning';

  return {
    schemaVersion: 'ANDROS_TIMELINE_V2',
    observationId: observation._id,
    outcomeId: outcome?._id || null,
    market: observation.market,
    symbol: observation.symbol,
    primaryTimeframe,
    eventType: observation.eventType,
    expectedDirection,
    anchorTime,
    timelineReadyAt,
    status,
    availableWindows,
    requiredWindows: WINDOW_OFFSETS_MINUTES.length,
    learningAppliedAt: null,
    anchorPrice: numberOrNull(observation.price),
    outcomeLabel: outcome?.outcomeLabel || null,
    confirmed: Boolean(outcome?.confirmed),
    failed: Boolean(outcome?.failed),
    inconclusive: Boolean(outcome?.inconclusive),
    movePct: numberOrNull(outcome?.movePct),
    maxFavorableMovePct: numberOrNull(outcome?.maxFavorableMovePct),
    maxAdverseMovePct: numberOrNull(outcome?.maxAdverseMovePct),
    movementClass,
    windows,
    leadLag,
    candleIndicatorRead,
    summary: buildSummary({ observation, outcome, expectedDirection, movementClass, leadLag, windows, candleIndicatorRead }),
    confidence: confidenceFromTimeline(windows, leadLag, outcome)
  };
}

export function classifyIndicatorLeadLag({ expectedDirection, windows }) {
  if (!['up', 'down'].includes(expectedDirection)) {
    return ['rsi', 'macd', 'ema', 'adx', 'volume', 'structure', 'candle'].map(indicator => ({
      indicator,
      status: 'neutral',
      firstOffsetMinutes: null,
      firstSeenAt: null,
      evidence: {},
      note: 'Evento sem direcao esperada; timeline registra contexto, nao antecipacao direcional.'
    }));
  }

  return [
    classifySeries('rsi', windows, expectedDirection, rsiAligned),
    classifySeries('macd', windows, expectedDirection, macdAligned),
    classifySeries('ema', windows, expectedDirection, emaAligned),
    classifySeries('adx', windows, expectedDirection, adxAligned),
    classifySeries('volume', windows, expectedDirection, volumeAligned),
    classifySeries('structure', windows, expectedDirection, structureAligned),
    classifySeries('candle', windows, expectedDirection, candleAligned)
  ];
}

function buildWindow({ offsetMinutes, anchorTime, primaryTimeframe, snapshots }) {
  const targetTime = new Date(anchorTime.getTime() + offsetMinutes * 60_000);
  const snapshot = nearestSnapshot(snapshots, targetTime, toleranceMinutes(offsetMinutes));
  const timeframeData = snapshot?.timeframes?.[primaryTimeframe]
    || snapshot?.timeframes?.['15m']
    || firstObjectValue(snapshot?.timeframes);
  const snapshotTime = snapshot?.timestamp ? new Date(snapshot.timestamp) : null;
  const gapMinutes = snapshotTime ? Math.round((snapshotTime.getTime() - targetTime.getTime()) / 60_000) : null;
  const candle = normalizeCandle(timeframeData?.ohlcv);
  const candleRead = classifyCandleMove(candle, timeframeData);

  return {
    label: offsetMinutes === 0 ? 'T0' : offsetMinutes < 0 ? `T${offsetMinutes}m` : `T+${offsetMinutes}m`,
    offsetMinutes,
    targetTime,
    snapshotId: snapshot?._id || null,
    snapshotTime,
    gapMinutes,
    available: Boolean(snapshot && timeframeData),
    price: numberOrNull(timeframeData?.price || timeframeData?.ohlcv?.close),
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
    candleDirection: candleRead.direction,
    candleMove: candleRead.move,
    bodyPct: candleRead.bodyPct,
    rangePct: candleRead.rangePct,
    upperWickPct: candleRead.upperWickPct,
    lowerWickPct: candleRead.lowerWickPct,
    rsi: numberOrNull(timeframeData?.rsi),
    macdHistogram: numberOrNull(timeframeData?.macd?.histogram),
    adx: numberOrNull(timeframeData?.adx?.value),
    atrPct: atrPct(timeframeData),
    volumeRatio: numberOrNull(timeframeData?.volumeRatio),
    emaState: classifyEmaState(timeframeData),
    trend: timeframeData?.trend || 'unknown',
    structureBias: timeframeData?.structure?.bias || 'unknown',
    volatility: timeframeData?.volatility || 'unknown',
    candlePattern: timeframeData?.candlePattern?.type || null,
    chartPattern: timeframeData?.pattern?.name || null
  };
}

function buildCandleIndicatorRead({ expectedDirection, windows, leadLag, outcome }) {
  const before = windows.filter(w => w.available && w.offsetMinutes < 0);
  const anchor = windows.find(w => w.available && w.offsetMinutes === 0) || windows.find(w => w.available && w.offsetMinutes > 0);
  const after = windows.filter(w => w.available && w.offsetMinutes > 0);
  const firstDirectionalCandle = windows.find(w => w.available && candleAligned(w, expectedDirection));
  const indicatorBefore = leadLag.filter(item => item.status === 'anticipated').map(item => item.indicator);
  const indicatorConfirming = leadLag.filter(item => item.status === 'confirmed').map(item => item.indicator);
  const indicatorLagging = leadLag.filter(item => item.status === 'lagged').map(item => item.indicator);
  const indicatorFailed = leadLag.filter(item => item.status === 'failed').map(item => item.indicator);
  const contradictoryBefore = before
    .map(window => ({
      label: window.label,
      candleMove: window.candleMove,
      contradictions: indicatorsContradictingDirection(window, expectedDirection)
    }))
    .filter(item => item.contradictions.length > 0);

  return {
    purpose: 'Registrar movimento dos candles versus estado dos indicadores antes, durante e depois do desfecho.',
    expectedDirection,
    outcome: {
      label: outcome?.outcomeLabel || null,
      confirmed: Boolean(outcome?.confirmed),
      failed: Boolean(outcome?.failed),
      inconclusive: Boolean(outcome?.inconclusive),
      movePct: numberOrNull(outcome?.movePct)
    },
    candleBefore: before.map(compactCandleWindow),
    candleAtEvent: anchor ? compactCandleWindow(anchor) : null,
    candleAfter: after.map(compactCandleWindow),
    firstDirectionalCandle: firstDirectionalCandle ? compactCandleWindow(firstDirectionalCandle) : null,
    indicatorBefore,
    indicatorConfirming,
    indicatorLagging,
    indicatorFailed,
    contradictoryBefore,
    learning: buildCandleIndicatorLearning({
      expectedDirection,
      firstDirectionalCandle,
      indicatorBefore,
      indicatorConfirming,
      indicatorLagging,
      contradictoryBefore,
      outcome
    })
  };
}

function compactCandleWindow(window) {
  return {
    label: window.label,
    offsetMinutes: window.offsetMinutes,
    price: window.price,
    candleDirection: window.candleDirection,
    candleMove: window.candleMove,
    bodyPct: window.bodyPct,
    rangePct: window.rangePct,
    upperWickPct: window.upperWickPct,
    lowerWickPct: window.lowerWickPct,
    rsi: window.rsi,
    macdHistogram: window.macdHistogram,
    adx: window.adx,
    volumeRatio: window.volumeRatio,
    emaState: window.emaState,
    structureBias: window.structureBias
  };
}

function buildCandleIndicatorLearning({ expectedDirection, firstDirectionalCandle, indicatorBefore, indicatorConfirming, indicatorLagging, contradictoryBefore, outcome }) {
  if (!['up', 'down'].includes(expectedDirection)) {
    return 'Evento sem direcao esperada; usar como contexto de range/compressao, nao como regra direcional.';
  }
  const result = outcome?.confirmed ? 'confirmado' : outcome?.failed ? 'falhou' : 'inconclusivo';
  const candleText = firstDirectionalCandle
    ? `O primeiro candle alinhado apareceu em ${firstDirectionalCandle.label} como ${firstDirectionalCandle.candleMove}.`
    : 'Nenhum candle direcional claro apareceu na janela.';
  const beforeText = indicatorBefore.length
    ? `Antes do candle/movimento, os indicadores ja alinhados eram: ${indicatorBefore.join(', ')}.`
    : 'Antes do candle/movimento, nenhum indicador antecipou com clareza.';
  const confirmText = indicatorConfirming.length
    ? `No evento/inicio posterior, confirmaram: ${indicatorConfirming.join(', ')}.`
    : 'No evento, faltou confirmacao clara de indicadores.';
  const lagText = indicatorLagging.length
    ? `Indicadores atrasados: ${indicatorLagging.join(', ')}.`
    : 'Sem atraso relevante registrado.';
  const contradictionText = contradictoryBefore.length
    ? `Havia contradicao antes do movimento em ${contradictoryBefore.map(item => `${item.label}:${item.contradictions.join('/')}`).join(', ')}.`
    : 'Nao houve contradicao relevante antes do movimento.';
  return `${candleText} ${beforeText} ${confirmText} ${lagText} ${contradictionText} Desfecho: ${result}.`;
}

function nearestSnapshot(snapshots, targetTime, tolerance) {
  let best = null;
  let bestGap = Infinity;
  for (const snapshot of snapshots || []) {
    const timestamp = new Date(snapshot.timestamp).getTime();
    if (!Number.isFinite(timestamp)) continue;
    const gap = Math.abs(timestamp - targetTime.getTime()) / 60_000;
    if (gap <= tolerance && gap < bestGap) {
      best = snapshot;
      bestGap = gap;
    }
  }
  return best;
}

function toleranceMinutes(offsetMinutes) {
  if (Math.abs(offsetMinutes) <= 60) return 12;
  return 75;
}

function classifySeries(indicator, windows, direction, matcher) {
  const available = windows.filter(w => w.available);
  const first = available.find(w => matcher(w, direction));
  if (!first) {
    return {
      indicator,
      status: 'failed',
      firstOffsetMinutes: null,
      firstSeenAt: null,
      evidence: {},
      note: 'Nao houve alinhamento claro deste indicador na janela observada.'
    };
  }

  const status = first.offsetMinutes < 0
    ? 'anticipated'
    : first.offsetMinutes <= 15
      ? 'confirmed'
      : 'lagged';

  return {
    indicator,
    status,
    firstOffsetMinutes: first.offsetMinutes,
    firstSeenAt: first.snapshotTime,
    evidence: evidenceFor(indicator, first),
    note: noteFor(indicator, status, first)
  };
}

function rsiAligned(window, direction) {
  if (window.rsi == null) return false;
  return direction === 'down' ? window.rsi < 50 : window.rsi > 50;
}

function macdAligned(window, direction) {
  if (window.macdHistogram == null) return false;
  return direction === 'down' ? window.macdHistogram < 0 : window.macdHistogram > 0;
}

function emaAligned(window, direction) {
  return direction === 'down' ? window.emaState === 'bearish' : window.emaState === 'bullish';
}

function adxAligned(window) {
  return Number(window.adx || 0) >= 20;
}

function volumeAligned(window) {
  return Number(window.volumeRatio || 0) >= 1.25;
}

function structureAligned(window, direction) {
  return direction === 'down' ? window.structureBias === 'bearish' : window.structureBias === 'bullish';
}

function candleAligned(window, direction) {
  const type = String(window.candlePattern || '');
  const move = String(window.candleMove || '');
  if (direction === 'down') return /bearish|sell|breakdown|upper_rejection|engulfing/.test(`${type} ${move}`);
  return /bullish|buy|breakout|lower_rejection|engulfing/.test(`${type} ${move}`);
}

function evidenceFor(indicator, window) {
  const base = { label: window.label, offsetMinutes: window.offsetMinutes, price: window.price };
  if (indicator === 'rsi') return { ...base, rsi: window.rsi };
  if (indicator === 'macd') return { ...base, macdHistogram: window.macdHistogram };
  if (indicator === 'ema') return { ...base, emaState: window.emaState };
  if (indicator === 'adx') return { ...base, adx: window.adx };
  if (indicator === 'volume') return { ...base, volumeRatio: window.volumeRatio };
  if (indicator === 'structure') return { ...base, structureBias: window.structureBias };
  if (indicator === 'candle') return { ...base, candlePattern: window.candlePattern };
  return base;
}

function noteFor(indicator, status, window) {
  const timing = status === 'anticipated' ? 'antes do evento' : status === 'confirmed' ? 'no evento/inicio posterior' : 'somente depois do movimento';
  return `${indicator.toUpperCase()} alinhou ${timing} (${window.label}).`;
}

function classifyEmaState(data) {
  const price = numberOrNull(data?.price || data?.ohlcv?.close);
  const ema9 = numberOrNull(data?.emas?.ema9);
  const ema21 = numberOrNull(data?.emas?.ema21);
  if (price == null || ema9 == null || ema21 == null) return 'unknown';
  if (price > ema21 && ema9 > ema21) return 'bullish';
  if (price < ema21 && ema9 < ema21) return 'bearish';
  return 'mixed';
}

function atrPct(data) {
  const price = numberOrNull(data?.price || data?.ohlcv?.close);
  const atr = numberOrNull(data?.atr);
  if (price == null || atr == null || price <= 0) return null;
  return (atr / price) * 100;
}

function normalizeCandle(candle) {
  return {
    open: numberOrNull(candle?.open),
    high: numberOrNull(candle?.high),
    low: numberOrNull(candle?.low),
    close: numberOrNull(candle?.close),
    volume: numberOrNull(candle?.volume)
  };
}

function classifyCandleMove(candle, data) {
  const { open, high, low, close } = candle;
  if ([open, high, low, close].some(value => value == null) || close <= 0) {
    return { direction: 'unknown', move: 'unknown', bodyPct: null, rangePct: null, upperWickPct: null, lowerWickPct: null };
  }
  const range = Math.max(0, high - low);
  const body = Math.abs(close - open);
  const upperWick = high - Math.max(open, close);
  const lowerWick = Math.min(open, close) - low;
  const bodyPct = (body / close) * 100;
  const rangePct = (range / close) * 100;
  const upperWickPct = (upperWick / close) * 100;
  const lowerWickPct = (lowerWick / close) * 100;
  const direction = close > open ? 'bullish' : close < open ? 'bearish' : 'doji';
  const volumeConfirmed = Number(data?.volumeRatio || 0) >= 1.25;
  const nearSupport = numberOrNull(data?.distanceToSupportPct) != null && Number(data.distanceToSupportPct) < 1.2;
  const nearResistance = numberOrNull(data?.distanceToResistancePct) != null && Number(data.distanceToResistancePct) < 1.2;

  let move = `${direction}_normal`;
  if (bodyPct >= 0.6 && rangePct >= 0.8) move = direction === 'bullish' ? 'bullish_impulse' : direction === 'bearish' ? 'bearish_impulse' : 'wide_doji';
  if (direction === 'bearish' && volumeConfirmed && bodyPct >= 0.45) move = 'bearish_volume_breakdown';
  if (direction === 'bullish' && volumeConfirmed && bodyPct >= 0.45) move = 'bullish_volume_breakout';
  if (upperWickPct > bodyPct * 1.4 && nearResistance) move = 'upper_rejection_at_resistance';
  if (lowerWickPct > bodyPct * 1.4 && nearSupport) move = 'lower_rejection_at_support';
  if (bodyPct < 0.12 && rangePct < 0.35) move = 'compression_small_body';

  return { direction, move, bodyPct, rangePct, upperWickPct, lowerWickPct };
}

function indicatorsContradictingDirection(window, direction) {
  if (!['up', 'down'].includes(direction)) return [];
  const contradictions = [];
  if (direction === 'down') {
    if (window.rsi != null && window.rsi > 55) contradictions.push('rsi_bullish');
    if (window.macdHistogram != null && window.macdHistogram > 0) contradictions.push('macd_bullish');
    if (window.emaState === 'bullish') contradictions.push('ema_bullish');
    if (window.structureBias === 'bullish') contradictions.push('structure_bullish');
  } else {
    if (window.rsi != null && window.rsi < 45) contradictions.push('rsi_bearish');
    if (window.macdHistogram != null && window.macdHistogram < 0) contradictions.push('macd_bearish');
    if (window.emaState === 'bearish') contradictions.push('ema_bearish');
    if (window.structureBias === 'bearish') contradictions.push('structure_bearish');
  }
  return contradictions;
}

function expectedDirectionForEvent(eventType) {
  const value = String(eventType || '').toLowerCase();
  if (/downtrend_weakening|bottom_reaction_watch|reversal_attempt_up/.test(value)) return 'up';
  if (/uptrend_weakening|top_reaction_watch|reversal_attempt_down/.test(value)) return 'down';
  if (/observed_strong_down_move/.test(value)) return 'down';
  if (/observed_strong_up_move/.test(value)) return 'up';
  if (/exhaustion_up|false_breakout_down|breakdown|reversal_down|pullback_trend_down/.test(value)) return 'down';
  if (/exhaustion_down|false_breakout_up|breakout|reversal_up|pullback_trend_up/.test(value)) return 'up';
  if (/down|resistance|bearish|queda/.test(value)) return 'down';
  if (/up|support|bullish|alta/.test(value)) return 'up';
  return 'neutral';
}

function classifyMovement(movePct) {
  const abs = Math.abs(Number(movePct || 0));
  if (!Number.isFinite(abs)) return 'unknown';
  if (abs < 0.35) return 'inconclusive';
  if (abs < 1) return 'small';
  if (abs < 3) return 'medium';
  return 'strong';
}

function confidenceFromTimeline(windows, leadLag, outcome) {
  const available = windows.filter(w => w.available).length;
  const anticipated = leadLag.filter(i => i.status === 'anticipated').length;
  const confirmed = leadLag.filter(i => i.status === 'confirmed').length;
  if (available < 3 || outcome?.inconclusive) return 'hypothesis';
  if (anticipated >= 2 && confirmed >= 1 && outcome?.confirmed) return 'medium';
  return 'low';
}

function buildSummary({ observation, outcome, expectedDirection, movementClass, leadLag, windows, candleIndicatorRead }) {
  const anticipated = leadLag.filter(i => i.status === 'anticipated').map(i => i.indicator);
  const lagged = leadLag.filter(i => i.status === 'lagged').map(i => i.indicator);
  const available = windows.filter(w => w.available).length;
  const result = outcome?.confirmed ? 'confirmou' : outcome?.failed ? 'falhou' : 'ficou inconclusivo';
  return [
    `${observation.symbol} ${result} a hipotese ${observation.eventType} (${expectedDirection}) com movimento ${movementClass}.`,
    candleIndicatorRead?.firstDirectionalCandle ? `Candle-chave: ${candleIndicatorRead.firstDirectionalCandle.candleMove} em ${candleIndicatorRead.firstDirectionalCandle.label}.` : 'Sem candle-chave claro.',
    anticipated.length ? `Anteciparam: ${anticipated.join(', ')}.` : 'Nenhum indicador antecipou com clareza.',
    lagged.length ? `Atrasaram: ${lagged.join(', ')}.` : 'Sem atraso relevante detectado.',
    `Janelas disponiveis: ${available}/${WINDOW_OFFSETS_MINUTES.length}.`
  ].join(' ');
}

function firstObjectValue(value) {
  if (!value || typeof value !== 'object') return null;
  return Object.values(value)[0] || null;
}

function numberOrNull(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
