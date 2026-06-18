const DAY_MS = 24 * 60 * 60 * 1000;

function num(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalized(value) {
  return String(value || '').trim().toUpperCase();
}

function reasonText(trade = {}) {
  return [
    trade.reason,
    trade.analysisSnapshot?.executionOverride?.originalReason,
    trade.analysisSnapshot?.executionOverride?.effectiveReason
  ].map(normalized).filter(Boolean).join('|');
}

function setupText(trade = {}) {
  return normalized(trade.setup || trade.analysisSnapshot?.setup);
}

function timingText(trade = {}) {
  return normalized(
    trade.analysisSnapshot?.replayAudit?.analysisSummary?.entryTimingPhase ||
    trade.analysisSnapshot?.analysisSummary?.entryTimingPhase ||
    trade.entryTimingPhase
  );
}

export const SCOUT_POLICY_CANDIDATES = Object.freeze([
  {
    key: 'baseline_all_scouts',
    label: 'Baseline: todos os scouts',
    description: 'Mantem todos os trades SCOUT executados no replay congelado.'
  },
  {
    key: 'structural_target_only',
    label: 'Somente alvo estrutural',
    description: 'Exclui scouts cujo motivo declara ausencia de alvo estrutural ou TP1 matematico nao executavel.'
  },
  {
    key: 'no_raw_continuation',
    label: 'Sem continuacao crua',
    description: 'Exclui continuacoes sem classificacao explicita de pullback/reteste.'
  },
  {
    key: 'no_rejection_override',
    label: 'Sem override de rejeicao',
    description: 'Exclui scouts originados de rejeicao contra a tendencia declarada.'
  },
  {
    key: 'pullback_retest_only',
    label: 'Somente pullback/reteste',
    description: 'Mantem apenas setups classificados como pullback ou reteste.'
  },
  {
    key: 'structural_pullback_only',
    label: 'Pullback/reteste com alvo estrutural',
    description: 'Combina pullback/reteste com exclusao de alvo nao estrutural; politica exploratoria estrita.'
  },
  {
    key: 'no_slightly_late_entry',
    label: 'Sem entrada levemente atrasada',
    description: 'Exclui scouts congelados cuja fase de timing ja era SLIGHTLY_LATE_REDUCED_SIZE.'
  }
]);

export function isScoutTrade(trade = {}) {
  return normalized(trade.executionMode) === 'SCOUT';
}

export function matchesScoutPolicy(trade = {}, policyKey = 'baseline_all_scouts') {
  if (!isScoutTrade(trade)) return false;

  const reason = reasonText(trade);
  const setup = setupText(trade);
  const timing = timingText(trade);
  const lacksStructuralTarget = /NO_STRUCTURAL_LIQUIDITY_TARGET|TP1_MATHEMATICAL_NOT_EXECUTABLE/.test(reason);
  const rawContinuation = /BULLISH_CONTINUATION|BEARISH_CONTINUATION/.test(setup)
    || /(^|\|)(LONG_CONTINUATION|SHORT_CONTINUATION)(\||$)/.test(reason);
  const rejectionOverride = /REJECTION_IN_(UPTREND|DOWNTREND)/.test(reason);
  const pullbackOrRetest = /PULLBACK|RETEST/.test(setup);

  switch (policyKey) {
    case 'baseline_all_scouts':
      return true;
    case 'structural_target_only':
      return !lacksStructuralTarget;
    case 'no_raw_continuation':
      return !rawContinuation;
    case 'no_rejection_override':
      return !rejectionOverride;
    case 'pullback_retest_only':
      return pullbackOrRetest;
    case 'structural_pullback_only':
      return pullbackOrRetest && !lacksStructuralTarget;
    case 'no_slightly_late_entry':
      return timing !== 'SLIGHTLY_LATE_REDUCED_SIZE';
    default:
      throw new Error(`Politica SCOUT desconhecida: ${policyKey}`);
  }
}

export function summarizeScoutTrades(trades = []) {
  const wins = trades.filter(trade => num(trade.netPnl) > 0);
  const losses = trades.filter(trade => num(trade.netPnl) < 0);
  const grossProfit = wins.reduce((sum, trade) => sum + num(trade.netPnl), 0);
  const grossLoss = Math.abs(losses.reduce((sum, trade) => sum + num(trade.netPnl), 0));
  const netPnl = trades.reduce((sum, trade) => sum + num(trade.netPnl), 0);
  const totalR = trades.reduce((sum, trade) => sum + num(trade.resultR), 0);

  return {
    trades: trades.length,
    wins: wins.length,
    losses: losses.length,
    breakEven: trades.length - wins.length - losses.length,
    winRate: trades.length ? (wins.length / trades.length) * 100 : 0,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0,
    netPnl,
    expectancy: trades.length ? netPnl / trades.length : 0,
    totalR,
    avgR: trades.length ? totalR / trades.length : 0
  };
}

export function buildRollingWalkForwardFolds(window = {}, options = {}) {
  const trainDays = num(options.trainDays, 30);
  const validationDays = num(options.validationDays, 15);
  const stepDays = num(options.stepDays, validationDays);
  const start = num(window.start);
  const end = num(window.end);

  if (!(start > 0 && end > start)) {
    throw new Error('Janela invalida para walk-forward.');
  }
  if (!(trainDays > 0 && validationDays > 0 && stepDays > 0)) {
    throw new Error('Duracoes do walk-forward precisam ser positivas.');
  }

  const trainMs = trainDays * DAY_MS;
  const validationMs = validationDays * DAY_MS;
  const stepMs = stepDays * DAY_MS;
  const folds = [];

  for (let trainStart = start; trainStart + trainMs + validationMs <= end + 1; trainStart += stepMs) {
    const trainEnd = trainStart + trainMs;
    const validationEnd = trainEnd + validationMs;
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

  if (!folds.length) {
    throw new Error('Janela insuficiente para gerar folds walk-forward.');
  }
  return folds;
}

function tradesInWindow(trades, start, end) {
  return trades.filter(trade => {
    const timestamp = num(trade.entryTimestamp);
    return timestamp >= start && timestamp < end;
  });
}

function assessPolicy(folds, validationTrades, options = {}) {
  const minTradesPerFold = num(options.minValidationTradesPerFold, 10);
  const minAggregateTrades = num(options.minAggregateValidationTrades, 30);
  const minEligibleFolds = num(options.minEligibleFolds, 3);
  const targetProfitFactor = num(options.targetProfitFactor, 1.1);
  const floorProfitFactor = num(options.floorProfitFactor, 0.8);
  const eligible = folds.filter(fold => fold.validation.summary.trades >= minTradesPerFold);
  const aggregate = summarizeScoutTrades(validationTrades);
  const profitableFolds = eligible.filter(fold => fold.validation.summary.netPnl > 0).length;
  const weakFolds = eligible.filter(fold => fold.validation.summary.profitFactor < floorProfitFactor).length;
  const requiredProfitableFolds = Math.max(2, Math.ceil(eligible.length * 0.75));

  if (eligible.length < minEligibleFolds || aggregate.trades < minAggregateTrades) {
    return {
      status: 'INCONCLUSIVO',
      reason: 'Amostra fora da amostra insuficiente para aprovar ou reprovar a politica.',
      eligibleFolds: eligible.length,
      profitableFolds,
      weakFolds,
      aggregate
    };
  }

  if (
    aggregate.netPnl > 0
    && aggregate.avgR > 0
    && aggregate.profitFactor >= targetProfitFactor
    && profitableFolds >= requiredProfitableFolds
    && weakFolds === 0
  ) {
    return {
      status: 'PROMISSOR_PARA_REPLAY_COMPLETO',
      reason: 'Passou os criterios de triagem nos holdouts; ainda precisa replay completo end-to-end.',
      eligibleFolds: eligible.length,
      profitableFolds,
      weakFolds,
      aggregate
    };
  }

  return {
    status: 'REPROVADO_NA_TRIAGEM',
    reason: 'Nao sustentou resultado liquido e estabilidade suficientes nos holdouts.',
    eligibleFolds: eligible.length,
    profitableFolds,
    weakFolds,
    aggregate
  };
}

export function evaluateScoutPolicyWalkForward(report = {}, options = {}) {
  if (num(report.lookaheadFailures) !== 0) {
    throw new Error('Replay reprovado: lookaheadFailures precisa ser zero.');
  }
  if (num(report.decisionSampleStep, 1) !== 1) {
    throw new Error('Replay reprovado: decisionSampleStep precisa ser 1 para validacao final.');
  }

  const folds = buildRollingWalkForwardFolds(report.window, options);
  const policyDefinitions = options.policies || SCOUT_POLICY_CANDIDATES;
  const modes = (report.modes || []).map(mode => {
    const scoutTrades = (mode.trades || []).filter(isScoutTrade);
    const nonScoutTrades = (mode.trades || []).length - scoutTrades.length;

    const policies = policyDefinitions.map(policy => {
      const acceptedTrades = scoutTrades.filter(trade => matchesScoutPolicy(trade, policy.key));
      const foldResults = folds.map(fold => {
        const trainTrades = tradesInWindow(acceptedTrades, fold.trainStart, fold.trainEnd);
        const validationTrades = tradesInWindow(acceptedTrades, fold.validationStart, fold.validationEnd);
        return {
          ...fold,
          train: { summary: summarizeScoutTrades(trainTrades) },
          validation: { summary: summarizeScoutTrades(validationTrades) }
        };
      });
      const validationTrades = foldResults.flatMap(fold => tradesInWindow(
        acceptedTrades,
        fold.validationStart,
        fold.validationEnd
      ));
      const assessment = assessPolicy(foldResults, validationTrades, options);

      return {
        key: policy.key,
        label: policy.label,
        description: policy.description,
        acceptedTrades: acceptedTrades.length,
        excludedTrades: scoutTrades.length - acceptedTrades.length,
        folds: foldResults,
        assessment
      };
    });

    return {
      key: mode.key,
      label: mode.label,
      totalTrades: (mode.trades || []).length,
      scoutTrades: scoutTrades.length,
      nonScoutTrades,
      policies
    };
  });

  return {
    schema: 'scout-policy-walk-forward-v1',
    generatedAt: new Date().toISOString(),
    source: {
      replayGeneratedAt: report.generatedAt,
      window: report.window,
      decisionSampleStep: report.decisionSampleStep,
      marketType: report.marketType,
      lookaheadFailures: report.lookaheadFailures,
      symbols: report.symbols
    },
    methodology: {
      trainDays: num(options.trainDays, 30),
      validationDays: num(options.validationDays, 15),
      stepDays: num(options.stepDays, num(options.validationDays, 15)),
      minValidationTradesPerFold: num(options.minValidationTradesPerFold, 10),
      minAggregateValidationTrades: num(options.minAggregateValidationTrades, 30),
      minEligibleFolds: num(options.minEligibleFolds, 3),
      targetProfitFactor: num(options.targetProfitFactor, 1.1),
      floorProfitFactor: num(options.floorProfitFactor, 0.8),
      frozenTradeScreening: true,
      limitation: 'Filtra trades ja executados. Nao mede trades substitutos, capacidade liberada ou mudancas no estado do Risk Guard.'
    },
    folds,
    modes
  };
}
