const BULLISH = 'bullish';
const BEARISH = 'bearish';

function upper(value) {
  return String(value || '').trim().toUpperCase();
}

function normalizeSignal(value) {
  const v = upper(value);
  if (v === 'LONG' || v === 'BUY') return 'LONG';
  if (v === 'SHORT' || v === 'SELL') return 'SHORT';
  return 'NO_TRADE';
}

function normalizeTrend(value) {
  const v = String(value || '').toLowerCase();
  if (['bullish', 'alta', 'uptrend', 'up'].includes(v)) return BULLISH;
  if (['bearish', 'baixa', 'downtrend', 'down'].includes(v)) return BEARISH;
  return 'ranging';
}

function trendForSignal(signal) {
  return signal === 'LONG' ? BULLISH : signal === 'SHORT' ? BEARISH : 'ranging';
}

function trendAgainstSignal(signal) {
  return signal === 'LONG' ? BEARISH : signal === 'SHORT' ? BULLISH : 'ranging';
}

function trendToContext(trend) {
  if (trend === BULLISH) return 'UPTREND';
  if (trend === BEARISH) return 'DOWNTREND';
  return 'RANGE';
}

function hasFilter(module, names = []) {
  return Array.isArray(module?.filters) &&
    module.filters.some(filter => names.includes(filter?.name) && filter.passed === true);
}

function hasDirectionalSweep(signal, sweeps = []) {
  const expected = signal === 'LONG' ? 'BULLISH_SWEEP' : signal === 'SHORT' ? 'BEARISH_SWEEP' : null;
  return expected ? sweeps.some(sweep => upper(sweep?.type).includes(expected)) : false;
}

function getStage(input, key) {
  return input?.stages?.[key] || input?.[key] || {};
}

function buildInvalidationRules(tradeType) {
  if (tradeType === 'PULLBACK_SHORT' || tradeType === 'SHORT_CONTINUATION' || tradeType === 'REJECTION_IN_DOWNTREND' || tradeType === 'BREAKDOWN_SHORT') {
    return [
      'CHOCH de alta no 5m/15m',
      'Fechamento acima do ultimo lower high',
      'Volume comprador forte contra a venda',
      'VWAP/EMA recuperada com aceitacao'
    ];
  }

  if (tradeType === 'PULLBACK_LONG' || tradeType === 'LONG_CONTINUATION' || tradeType === 'REJECTION_IN_UPTREND' || tradeType === 'BREAKOUT_LONG') {
    return [
      'CHOCH de baixa no 5m/15m',
      'Fechamento abaixo do ultimo higher low',
      'Volume vendedor forte contra a compra',
      'VWAP/EMA perdida com aceitacao'
    ];
  }

  if (tradeType === 'REVERSAL_SHORT') {
    return [
      'Preco recupera o topo rejeitado',
      'Fluxo comprador retoma com forca',
      'Falha em seguir para baixo apos o gatilho',
      'VWAP/EMA recuperada rapidamente'
    ];
  }

  if (tradeType === 'REVERSAL_LONG') {
    return [
      'Preco perde o fundo defendido',
      'Fluxo vendedor retoma com forca',
      'Falha em seguir para cima apos o gatilho',
      'VWAP/EMA perdida rapidamente'
    ];
  }

  return ['Estrutura invalida a tese original'];
}

function buildNormalNoise(tradeType) {
  if (/SHORT|BREAKDOWN/.test(tradeType)) {
    return [
      'Repique pequeno no 1m',
      'Candle comprador isolado',
      'Toque/recuperacao fraca de EMA curta',
      'Pullback sem romper o ultimo lower high'
    ];
  }

  if (/LONG|BREAKOUT/.test(tradeType)) {
    return [
      'Respiro pequeno no 1m',
      'Candle vendedor isolado',
      'Toque/perda fraca de EMA curta',
      'Pullback sem romper o ultimo higher low'
    ];
  }

  return [];
}

function labelFor(tradeType) {
  const labels = {
    LONG_CONTINUATION: 'Compra a favor da tendencia',
    SHORT_CONTINUATION: 'Venda a favor da tendencia',
    PULLBACK_LONG: 'Compra no pullback da alta',
    PULLBACK_SHORT: 'Venda no pullback da queda',
    REJECTION_IN_UPTREND: 'Rejeicao em tendencia de alta',
    REJECTION_IN_DOWNTREND: 'Rejeicao em tendencia de baixa',
    REVERSAL_LONG: 'Compra de reversao',
    REVERSAL_SHORT: 'Venda de reversao',
    BREAKOUT_LONG: 'Rompimento para cima',
    BREAKDOWN_SHORT: 'Rompimento para baixo',
    RANGE_WATCH: 'Lateralizacao em observacao',
    SQUEEZE_WATCH: 'Compressao em observacao',
    NO_TRADE: 'Sem operacao'
  };
  return labels[tradeType] || tradeType;
}

export function classifyTradeContext(input = {}) {
  const signal = normalizeSignal(input.signal || input.rawSignal || input.trade?.type || input.trade?.rawSignal);
  if (signal !== 'LONG' && signal !== 'SHORT') {
    return {
      version: 'trade-context-v1',
      signal,
      tradeType: 'NO_TRADE',
      label: labelFor('NO_TRADE'),
      marketContext: 'UNKNOWN',
      managementProfile: 'none',
      invalidatesIf: [],
      normalNoise: [],
      confidence: 0
    };
  }

  const reason = upper(input.reason || input.signalReason || input.trade?.reason);
  const setupType = upper(input.setupType || input.directionalDecision?.setupType || input.trade?.tradeContext?.rawSetupType);
  const marketRegime = upper(input.marketRegime?.dominantRegime || input.marketRegime || input.trade?.tradeContext?.dominantRegime);
  const regimeAction = upper(input.marketRegime?.action || input.regimeAction || input.trade?.tradeContext?.regimeAction);
  const modules = input.marketRegime?.modules || {};
  const stage1 = getStage(input, 'stage1') || input.smartMoneyData || {};
  const stage4h = getStage(input, 'stage1_4h') || getStage(input, 'stage4h') || {};
  const stage1d = getStage(input, 'stage1_1d') || getStage(input, 'stage1d') || {};
  const smartMoneyData = input.smartMoneyData || {};
  const sweeps = input.stages?.stage2?.sweeps || smartMoneyData.liquiditySweeps || input.liquiditySweeps || [];
  const signalTrend = trendForSignal(signal);
  const oppositeTrend = trendAgainstSignal(signal);
  const trends = [
    normalizeTrend(stage1d.trend),
    normalizeTrend(stage4h.trend),
    normalizeTrend(stage1.trend || smartMoneyData.trend)
  ].filter(Boolean);
  const alignedTrendVotes = trends.filter(trend => trend === signalTrend).length;
  const oppositeTrendVotes = trends.filter(trend => trend === oppositeTrend).length;
  const dominantTrend = alignedTrendVotes > oppositeTrendVotes
    ? signalTrend
    : oppositeTrendVotes > alignedTrendVotes
      ? oppositeTrend
      : normalizeTrend(stage1.trend || smartMoneyData.trend);
  const marketContext = trendToContext(dominantTrend);
  const phase = upper(stage1.phase || smartMoneyData.phase || input.trade?.tradeContext?.phase);
  const hasChoch = stage1.choch === true || smartMoneyData.chochDetected === true || hasFilter(modules.reversal, ['choch']);
  const hasBos = stage1.bos === true || smartMoneyData.bosDetected === true || hasFilter(modules.trend, ['bos_confirmed']);
  const hasSweep = hasDirectionalSweep(signal, sweeps) || hasFilter(modules.reversal, ['liquidity_sweep']);
  const hasReversalIntent = setupType === 'REVERSAL' || reason.includes('REVERSAL') || regimeAction.includes('REVERSAL') || marketRegime === 'REVERSAL';
  const hasBreakoutIntent = setupType === 'BREAKOUT' || reason.includes('BREAKOUT') || reason.includes('BREAKDOWN') || regimeAction.includes('BREAKOUT') || marketRegime === 'BREAKOUT';
  const hasPullbackIntent = setupType === 'PULLBACK' || reason.includes('PULLBACK') || phase.includes('PULLBACK') || phase.includes('RETEST');
  const hasHardReversalEvidence = hasChoch && hasSweep;
  const alignedWithBiggerTrend = alignedTrendVotes >= Math.max(1, oppositeTrendVotes);
  const againstBiggerTrend = oppositeTrendVotes > alignedTrendVotes;

  let tradeType;
  if (hasBreakoutIntent && signal === 'LONG') tradeType = 'BREAKOUT_LONG';
  else if (hasBreakoutIntent && signal === 'SHORT') tradeType = 'BREAKDOWN_SHORT';
  else if (signal === 'SHORT' && alignedWithBiggerTrend && dominantTrend === BEARISH) {
    tradeType = hasPullbackIntent || hasReversalIntent ? 'PULLBACK_SHORT' : hasBos ? 'SHORT_CONTINUATION' : 'REJECTION_IN_DOWNTREND';
  } else if (signal === 'LONG' && alignedWithBiggerTrend && dominantTrend === BULLISH) {
    tradeType = hasPullbackIntent || hasReversalIntent ? 'PULLBACK_LONG' : hasBos ? 'LONG_CONTINUATION' : 'REJECTION_IN_UPTREND';
  } else if (signal === 'SHORT' && againstBiggerTrend && hasReversalIntent && (hasHardReversalEvidence || marketRegime === 'REVERSAL')) {
    tradeType = 'REVERSAL_SHORT';
  } else if (signal === 'LONG' && againstBiggerTrend && hasReversalIntent && (hasHardReversalEvidence || marketRegime === 'REVERSAL')) {
    tradeType = 'REVERSAL_LONG';
  } else if (marketRegime === 'SQUEEZE') {
    tradeType = 'SQUEEZE_WATCH';
  } else if (marketRegime === 'RANGE') {
    tradeType = 'RANGE_WATCH';
  } else if (signal === 'SHORT') {
    tradeType = hasReversalIntent && dominantTrend === BULLISH ? 'REVERSAL_SHORT' : 'SHORT_CONTINUATION';
  } else {
    tradeType = hasReversalIntent && dominantTrend === BEARISH ? 'REVERSAL_LONG' : 'LONG_CONTINUATION';
  }

  const rawLabel = `${setupType || 'UNKNOWN'}_${signal}`;
  const correctedFrom = rawLabel !== tradeType && (reason.includes('REVERSAL') || setupType === 'REVERSAL')
    ? rawLabel
    : null;
  const managementProfile = /^REVERSAL/.test(tradeType)
    ? 'reversal'
    : /CONTINUATION|PULLBACK|REJECTION|BREAKOUT|BREAKDOWN/.test(tradeType)
      ? 'trend_continuation'
      : /SQUEEZE|RANGE/.test(tradeType)
        ? 'watchlist'
        : 'generic';

  return {
    version: 'trade-context-v1',
    signal,
    tradeType,
    label: labelFor(tradeType),
    rawSetupType: setupType || null,
    correctedFrom,
    marketContext,
    dominantTrend,
    dominantRegime: marketRegime || null,
    regimeAction: regimeAction || null,
    phase: phase || null,
    managementProfile,
    requiresFastResponse: managementProfile === 'reversal',
    stopStyle: managementProfile === 'reversal' ? 'short_confirmation_stop' : 'structural_invalidation_stop',
    invalidatesIf: buildInvalidationRules(tradeType),
    normalNoise: buildNormalNoise(tradeType),
    evidence: {
      alignedTrendVotes,
      oppositeTrendVotes,
      hasChoch,
      hasBos,
      hasSweep,
      hasHardReversalEvidence,
      hasPullbackIntent,
      hasBreakoutIntent,
      hasReversalIntent
    },
    confidence: Math.min(100, 45 + alignedTrendVotes * 15 + (hasBos ? 10 : 0) + (hasHardReversalEvidence ? 15 : 0))
  };
}

export function isTrendContinuationContext(context = {}) {
  return context.managementProfile === 'trend_continuation' ||
    /CONTINUATION|PULLBACK|REJECTION|BREAKOUT|BREAKDOWN/.test(upper(context.tradeType));
}

export function isReversalContext(context = {}) {
  return context.managementProfile === 'reversal' || /^REVERSAL/.test(upper(context.tradeType));
}
