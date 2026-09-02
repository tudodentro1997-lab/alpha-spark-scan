const DAY_MS = 24 * 60 * 60 * 1000;

function num(value, fallback = null) {
  if (value == null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalized(value) {
  return String(value || '').trim().toUpperCase();
}

function mean(values = []) {
  const valid = values.filter(Number.isFinite);
  return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null;
}

function median(values = []) {
  const valid = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!valid.length) return null;
  const middle = Math.floor(valid.length / 2);
  return valid.length % 2 ? valid[middle] : (valid[middle - 1] + valid[middle]) / 2;
}

function favorableDistance(side, entry, target) {
  if (![entry, target].every(Number.isFinite)) return null;
  if (side === 'LONG') return target > entry ? target - entry : null;
  if (side === 'SHORT') return target < entry ? entry - target : null;
  return null;
}

function indicatorSnapshot(trade = {}, timeframe = '15m') {
  const audit = trade.replayAudit || trade.analysisSnapshot?.replayAudit || {};
  return audit.indicators?.[timeframe] || {};
}

function analysisSummary(trade = {}) {
  const audit = trade.replayAudit || trade.analysisSnapshot?.replayAudit || {};
  return audit.analysisSummary || trade.analysisSnapshot?.analysisSummary || {};
}

function firstTarget(trade = {}, summary = {}) {
  return num(
    trade.takeProfits?.[0]?.price,
    num(summary.takeProfit1, num(trade.takeProfit1, null))
  );
}

function drawdownR(observations = []) {
  let equity = 0;
  let peak = 0;
  let maxDrawdown = 0;
  for (const observation of [...observations].sort((a, b) => a.timestampMs - b.timestampMs)) {
    equity += num(observation.resultR, 0);
    peak = Math.max(peak, equity);
    maxDrawdown = Math.max(maxDrawdown, peak - equity);
  }
  return maxDrawdown;
}

function metricBin(value, boundaries, labels) {
  if (!Number.isFinite(value)) return 'UNAVAILABLE';
  for (let index = 0; index < boundaries.length; index += 1) {
    if (value < boundaries[index]) return labels[index];
  }
  return labels[labels.length - 1];
}

export const PLAN_QUALITY_SHADOW_VERSION = 'plan-quality-shadow-v1';

export const CONTINUATION_SHADOW_POLICIES = Object.freeze([
  {
    key: 'baseline',
    label: 'Baseline congelado',
    description: 'Mantem todos os trades de continuacao executados no replay.'
  },
  {
    key: 'structural_tp1',
    label: 'TP1 estrutural',
    description: 'Exige que o snapshot declare TP1 estrutural.'
  },
  {
    key: 'tp1_rr_at_least_1_2',
    label: 'TP1/R >= 1,2',
    description: 'Ablacao diagnostica alinhada ao contrato do brain; nao altera o alvo.'
  },
  {
    key: 'stop_atr_0_8_to_3_0',
    label: 'Stop entre 0,8 e 3,0 ATR',
    description: 'Exclui stop dentro do ruido e risco estrutural excessivamente largo.'
  },
  {
    key: 'entry_not_late',
    label: 'Entrada nao atrasada',
    description: 'Exclui fases de timing declaradas como late/chasing.'
  },
  {
    key: 'entry_within_1_5_atr_ema21',
    label: 'Entrada ate 1,5 ATR da EMA21',
    description: 'Mede extensao relativa a volatilidade sem deslocar a entrada.'
  },
  {
    key: 'balanced_geometry',
    label: 'Geometria balanceada',
    description: 'Combina TP estrutural, TP1/R, stop/ATR e entrada nao esticada.'
  }
]);

export function buildPlanQualityObservation(trade = {}, mode = null) {
  const summary = analysisSummary(trade);
  const indicators15m = indicatorSnapshot(trade, '15m');
  const side = normalized(trade.side || summary.side || summary.rawSignal);
  const entry = num(trade.entryPrice, num(trade.entry, num(summary.entry, null)));
  const entryFill = num(trade.entryFill, entry);
  const stopLoss = num(trade.stopLoss, num(summary.stopLoss, null));
  const takeProfit1 = firstTarget(trade, summary);
  const atr15m = num(indicators15m.atr14, null);
  const atrPct15m = num(indicators15m.atrPct, null);
  const riskDistance = [entry, stopLoss].every(Number.isFinite)
    ? Math.abs(entry - stopLoss)
    : null;
  const tp1Distance = favorableDistance(side, entry, takeProfit1);
  const stopAtr15m = Number.isFinite(riskDistance) && atr15m > 0 ? riskDistance / atr15m : null;
  const tp1R = Number.isFinite(tp1Distance) && riskDistance > 0 ? tp1Distance / riskDistance : null;
  const targetRoomAtr15m = Number.isFinite(tp1Distance) && atr15m > 0 ? tp1Distance / atr15m : null;
  const emaDistancePct = num(indicators15m.ema?.distanceFromEma21Pct, null);
  const vwapDistancePct = num(indicators15m.vwap?.distancePct, null);
  const emaDistanceAtr15m = Number.isFinite(emaDistancePct) && atrPct15m > 0
    ? Math.abs(emaDistancePct) / atrPct15m
    : null;
  const vwapDistanceAtr15m = Number.isFinite(vwapDistancePct) && atrPct15m > 0
    ? Math.abs(vwapDistancePct) / atrPct15m
    : null;
  const timingPhase = normalized(summary.entryTimingPhase || trade.entryTimingPhase || 'UNKNOWN');
  const lateEntry = /LATE|CHASING|EXHAUST/.test(timingPhase);
  const structuralTp1 = summary.hasStructuralTP1 === true
    || trade.analysisSnapshot?.hasStructuralTP1 === true;
  const initialRiskUsd = num(trade.initialRiskUsd, null);
  const costs = num(trade.fees, 0) + num(trade.slippageCost, 0);
  const costsR = initialRiskUsd > 0 ? costs / initialRiskUsd : null;
  const timestampMs = num(trade.entryTimestamp, null);

  return {
    version: PLAN_QUALITY_SHADOW_VERSION,
    tradeId: trade.id || null,
    mode: mode || trade.mode || null,
    timestampMs,
    timestamp: Number.isFinite(timestampMs) ? new Date(timestampMs).toISOString() : null,
    symbol: trade.symbol || null,
    setup: normalized(trade.setup || summary.setupType || 'UNKNOWN'),
    side,
    executionMode: normalized(trade.executionMode || 'UNKNOWN'),
    entry,
    entryFill,
    stopLoss,
    takeProfit1,
    atr15m,
    atrPct15m,
    riskDistance,
    tp1Distance,
    stopAtr15m,
    tp1R,
    targetRoomAtr15m,
    structuralTp1,
    timingPhase,
    lateEntry,
    emaDistancePct,
    emaDistanceAtr15m,
    vwapDistancePct,
    vwapDistanceAtr15m,
    score: num(summary.score100, num(trade.analysisSnapshot?.score, null)),
    resultR: num(trade.resultR, 0),
    netPnl: num(trade.netPnl, 0),
    maxFavorableR: num(trade.maxFavorableR, null),
    maxAdverseR: num(trade.maxAdverseR, null),
    costsR,
    closeReason: trade.closeReason || null,
    lookaheadPass: trade.lookahead?.passed !== false
      && (trade.replayAudit?.lookaheadPass ?? trade.analysisSnapshot?.replayAudit?.lookaheadPass) !== false,
    bins: {
      tp1R: metricBin(tp1R, [0.95, 1.2, 2], ['LT_0_95', '0_95_TO_1_19', '1_20_TO_1_99', 'GE_2_0']),
      stopAtr15m: metricBin(stopAtr15m, [0.8, 1.5, 2, 3], ['LT_0_8', '0_8_TO_1_49', '1_5_TO_1_99', '2_0_TO_2_99', 'GE_3_0']),
      emaDistanceAtr15m: metricBin(emaDistanceAtr15m, [0.5, 1, 1.5], ['LT_0_5', '0_5_TO_0_99', '1_0_TO_1_49', 'GE_1_5'])
    }
  };
}

export function matchesContinuationShadowPolicy(observation = {}, policyKey = 'baseline') {
  if (!/CONTINUATION/.test(normalized(observation.setup))) return false;
  switch (policyKey) {
    case 'baseline':
      return true;
    case 'structural_tp1':
      return observation.structuralTp1 === true;
    case 'tp1_rr_at_least_1_2':
      return num(observation.tp1R, -Infinity) >= 1.2;
    case 'stop_atr_0_8_to_3_0':
      return num(observation.stopAtr15m, -Infinity) >= 0.8
        && num(observation.stopAtr15m, Infinity) <= 3;
    case 'entry_not_late':
      return observation.lateEntry === false;
    case 'entry_within_1_5_atr_ema21':
      return num(observation.emaDistanceAtr15m, Infinity) <= 1.5;
    case 'balanced_geometry':
      return observation.structuralTp1 === true
        && num(observation.tp1R, -Infinity) >= 1.2
        && num(observation.stopAtr15m, -Infinity) >= 0.8
        && num(observation.stopAtr15m, Infinity) <= 3
        && num(observation.emaDistanceAtr15m, Infinity) <= 1.5
        && observation.lateEntry === false;
    default:
      throw new Error(`Politica shadow desconhecida: ${policyKey}`);
  }
}

export function summarizePlanQuality(observations = []) {
  const ordered = [...observations].sort((a, b) => a.timestampMs - b.timestampMs);
  const wins = ordered.filter(item => item.resultR > 0);
  const losses = ordered.filter(item => item.resultR < 0);
  const grossProfitR = wins.reduce((sum, item) => sum + item.resultR, 0);
  const grossLossR = Math.abs(losses.reduce((sum, item) => sum + item.resultR, 0));
  const totalR = ordered.reduce((sum, item) => sum + item.resultR, 0);
  return {
    trades: ordered.length,
    wins: wins.length,
    losses: losses.length,
    breakEven: ordered.length - wins.length - losses.length,
    winRatePct: ordered.length ? (wins.length / ordered.length) * 100 : 0,
    profitFactorR: grossLossR > 0 ? grossProfitR / grossLossR : grossProfitR > 0 ? Infinity : 0,
    totalR,
    avgR: ordered.length ? totalR / ordered.length : 0,
    maxDrawdownR: drawdownR(ordered),
    avgMfeR: mean(ordered.map(item => item.maxFavorableR)),
    avgMaeR: mean(ordered.map(item => item.maxAdverseR)),
    avgCostsR: mean(ordered.map(item => item.costsR)),
    geometry: {
      stopAtr15mAvg: mean(ordered.map(item => item.stopAtr15m)),
      stopAtr15mMedian: median(ordered.map(item => item.stopAtr15m)),
      tp1RAvg: mean(ordered.map(item => item.tp1R)),
      tp1RMedian: median(ordered.map(item => item.tp1R)),
      targetRoomAtr15mAvg: mean(ordered.map(item => item.targetRoomAtr15m)),
      targetRoomAtr15mMedian: median(ordered.map(item => item.targetRoomAtr15m)),
      emaDistanceAtr15mAvg: mean(ordered.map(item => item.emaDistanceAtr15m)),
      emaDistanceAtr15mMedian: median(ordered.map(item => item.emaDistanceAtr15m)),
      structuralTp1Count: ordered.filter(item => item.structuralTp1).length,
      lateEntryCount: ordered.filter(item => item.lateEntry).length
    }
  };
}

function groupSummary(observations, keyFn) {
  const groups = new Map();
  for (const observation of observations) {
    const key = keyFn(observation) || 'UNKNOWN';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(observation);
  }
  return [...groups.entries()]
    .map(([key, rows]) => ({ key, ...summarizePlanQuality(rows) }))
    .sort((a, b) => b.trades - a.trades);
}

export function buildPlanQualityFolds(window = {}, options = {}) {
  const start = num(window.start, null);
  const end = num(window.end, null);
  const trainDays = num(options.trainDays, 30);
  const validationDays = num(options.validationDays, 15);
  const stepDays = num(options.stepDays, validationDays);
  if (!(start > 0 && end > start)) throw new Error('Janela invalida para plan quality walk-forward.');
  const folds = [];
  for (
    let trainStart = start;
    trainStart + (trainDays + validationDays) * DAY_MS <= end + 1;
    trainStart += stepDays * DAY_MS
  ) {
    const trainEnd = trainStart + trainDays * DAY_MS;
    const validationEnd = trainEnd + validationDays * DAY_MS;
    folds.push({
      index: folds.length + 1,
      trainStart,
      trainEnd,
      validationStart: trainEnd,
      validationEnd,
      trainStartIso: new Date(trainStart).toISOString(),
      trainEndIso: new Date(trainEnd).toISOString(),
      validationStartIso: new Date(trainEnd).toISOString(),
      validationEndIso: new Date(validationEnd).toISOString()
    });
  }
  if (!folds.length) throw new Error('Janela insuficiente para walk-forward de qualidade do plano.');
  return folds;
}

function rowsInWindow(rows, start, end) {
  return rows.filter(row => row.timestampMs >= start && row.timestampMs < end);
}

function assessWalkForward(foldResults, validationRows, options = {}) {
  const minValidationTradesPerFold = num(options.minValidationTradesPerFold, 5);
  const minAggregateValidationTrades = num(options.minAggregateValidationTrades, 30);
  const minEligibleFolds = num(options.minEligibleFolds, 3);
  const minProfitFactor = num(options.minProfitFactor, 1.1);
  const eligible = foldResults.filter(fold => fold.validation.trades >= minValidationTradesPerFold);
  const aggregate = summarizePlanQuality(validationRows);
  const profitableFolds = eligible.filter(fold => fold.validation.totalR > 0).length;
  const stableFolds = eligible.filter(fold => fold.validation.profitFactorR >= 0.8).length;

  if (eligible.length < minEligibleFolds || aggregate.trades < minAggregateValidationTrades) {
    return {
      status: 'EVIDENCIA_INSUFICIENTE',
      reason: 'Amostra fora da amostra abaixo do gate minimo; proibido promover.',
      eligibleFolds: eligible.length,
      profitableFolds,
      stableFolds,
      aggregate
    };
  }

  if (
    aggregate.totalR > 0
    && aggregate.avgR > 0
    && aggregate.profitFactorR >= minProfitFactor
    && profitableFolds >= Math.ceil(eligible.length * 0.75)
    && stableFolds === eligible.length
  ) {
    return {
      status: 'PROMISSOR_SOMENTE_PARA_REPLAY_COMPLETO',
      reason: 'Passou a triagem congelada, mas ainda exige replay end-to-end e teste cego.',
      eligibleFolds: eligible.length,
      profitableFolds,
      stableFolds,
      aggregate
    };
  }

  return {
    status: 'REPROVADO_NO_WALK_FORWARD',
    reason: 'Nao sustentou resultado e estabilidade fora da amostra.',
    eligibleFolds: eligible.length,
    profitableFolds,
    stableFolds,
    aggregate
  };
}

export function analyzePlanQualityShadow(report = {}, options = {}) {
  if (num(report.lookaheadFailures, 0) !== 0) throw new Error('Replay com lookahead nao pode alimentar shadow.');
  if (num(report.decisionSampleStep, 1) !== 1) throw new Error('Shadow exige decisionSampleStep=1.');
  const folds = buildPlanQualityFolds(report.window, options);
  const modes = (report.modes || []).map(mode => {
    const observations = (mode.trades || []).map(trade => buildPlanQualityObservation(trade, mode.key));
    if (observations.some(item => item.lookaheadPass === false)) {
      throw new Error(`Modo ${mode.key} contem trade com falha anti-lookahead.`);
    }
    const continuation = observations.filter(item => /CONTINUATION/.test(item.setup));
    const policies = CONTINUATION_SHADOW_POLICIES.map(policy => {
      const accepted = continuation.filter(item => matchesContinuationShadowPolicy(item, policy.key));
      const foldResults = folds.map(fold => ({
        ...fold,
        train: summarizePlanQuality(rowsInWindow(accepted, fold.trainStart, fold.trainEnd)),
        validation: summarizePlanQuality(rowsInWindow(accepted, fold.validationStart, fold.validationEnd))
      }));
      const validationRows = foldResults.flatMap(fold => rowsInWindow(
        accepted,
        fold.validationStart,
        fold.validationEnd
      ));
      return {
        ...policy,
        acceptedTrades: accepted.length,
        excludedTrades: continuation.length - accepted.length,
        fullSample: summarizePlanQuality(accepted),
        folds: foldResults,
        assessment: assessWalkForward(foldResults, validationRows, options)
      };
    });
    return {
      key: mode.key,
      label: mode.label,
      observations,
      baseline: summarizePlanQuality(observations),
      bySetup: groupSummary(observations, item => item.setup),
      byTp1RBin: groupSummary(observations, item => item.bins.tp1R),
      byStopAtrBin: groupSummary(observations, item => item.bins.stopAtr15m),
      byEntryStretchBin: groupSummary(observations, item => item.bins.emaDistanceAtr15m),
      continuation: {
        baseline: summarizePlanQuality(continuation),
        policies
      }
    };
  });

  return {
    schema: PLAN_QUALITY_SHADOW_VERSION,
    generatedAt: new Date().toISOString(),
    source: {
      replayGeneratedAt: report.generatedAt,
      window: report.window,
      symbols: report.symbols,
      marketType: report.marketType,
      decisionTimeframe: report.decisionTimeframe,
      analysisTargetTimeframe: report.analysisTargetTimeframe,
      executionTimeframe: report.executionTimeframe,
      decisionSampleStep: report.decisionSampleStep,
      lookaheadFailures: report.lookaheadFailures
    },
    methodology: {
      shadowOnly: true,
      frozenExecutedTrades: true,
      changesProduction: false,
      trainDays: num(options.trainDays, 30),
      validationDays: num(options.validationDays, 15),
      stepDays: num(options.stepDays, num(options.validationDays, 15)),
      minValidationTradesPerFold: num(options.minValidationTradesPerFold, 5),
      minAggregateValidationTrades: num(options.minAggregateValidationTrades, 30),
      minEligibleFolds: num(options.minEligibleFolds, 3),
      limitation: 'Pos-filtro sobre trades executados congelados. Nao mede trades substitutos, novos fills ou capacidade liberada.'
    },
    folds,
    modes
  };
}
