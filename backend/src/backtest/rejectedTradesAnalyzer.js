import { evaluateFrozenPlan } from '../services/sharedEvaluator.js';

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function sideOf(analysis = {}, plan = {}) {
  const raw = String(analysis.rawSignal || analysis.signal || plan.direction || '').toUpperCase();
  if (raw.includes('LONG')) return 'LONG';
  if (raw.includes('SHORT')) return 'SHORT';
  return 'NO_TRADE';
}

function frozenPlanOf(analysis = {}, plan = {}) {
  const entry = num(
    plan.entry ?? plan.plannedEntry ?? plan.levels?.entry ?? analysis.entryPrice ?? analysis.tradeStrategy?.plannedEntry ?? analysis.tradeStrategy?.entry,
    0
  );
  const stopLoss = num(plan.stopLoss ?? plan.stop ?? plan.levels?.stopLoss ?? analysis.stopLoss ?? analysis.tradeStrategy?.stopLoss, 0);
  const takeProfit = num(
    plan.takeProfit ?? plan.takeProfit1 ?? plan.targets?.[0] ?? plan.levels?.takeProfit1 ?? analysis.takeProfit ?? analysis.tradeStrategy?.takeProfit,
    0
  );
  return { entry, stopLoss, takeProfit };
}

export function buildRejectedRecord({
  timestamp,
  symbol,
  analysis = {},
  plan = {},
  reasonBlocked = '',
  filter = '',
  dataUsedUntil = null,
  replayAudit = null
} = {}) {
  const side = sideOf(analysis, plan);
  const frozenPlan = frozenPlanOf(analysis, plan);
  return {
    timestamp: new Date(timestamp).toISOString(),
    timestampMs: timestamp,
    symbol,
    sideCandidate: side,
    score: num(analysis.score100, num(analysis.confidenceScore, num(plan.score, 0))),
    reasonBlocked: reasonBlocked || plan?.scout?.blockers?.[0] || plan?.reasons?.[0] || analysis.noTradeReason || 'NO_TRADE',
    filter: filter || plan?.state || analysis.signalStage || 'UNKNOWN',
    wouldHaveWon: false,
    wouldHaveLost: false,
    wasCorrectBlock: null,
    evaluationStatus: 'PENDING',
    frozenPlan,
    notes: '',
    dataUsedUntil,
    replayAudit
  };
}

export function evaluateRejectedTrades(rejected = [], marketBySymbol = {}, options = {}) {
  const horizonCandles = Math.max(1, Math.round(num(options.horizonCandles, 48)));
  for (const record of rejected) {
    record.wouldHaveWon = false;
    record.wouldHaveLost = false;
    record.wasCorrectBlock = null;
    if (record.sideCandidate !== 'LONG' && record.sideCandidate !== 'SHORT') {
      record.evaluationStatus = 'NOT_EVALUABLE_NO_DIRECTION';
      record.notes = 'Sem direcao operacional; nao classificado como bloqueio correto ou incorreto.';
      continue;
    }
    const entry = num(record.frozenPlan?.entry ?? record.entryPriceCandidate, 0);
    const stop = num(record.frozenPlan?.stopLoss ?? record.idealSL, 0);
    const target = num(record.frozenPlan?.takeProfit ?? record.idealTP1, 0);
    const geometryValid = entry > 0 && stop > 0 && target > 0 && (
      record.sideCandidate === 'LONG'
        ? stop < entry && target > entry
        : stop > entry && target < entry
    );
    if (!geometryValid) {
      record.evaluationStatus = 'NOT_EVALUABLE_MISSING_FROZEN_PLAN';
      record.notes = 'Plano congelado ausente ou invalido; o auditor nao inventou stop/TP.';
      continue;
    }
    const candles = marketBySymbol[record.symbol]?.byTimeframe?.['5m']
      || marketBySymbol[record.symbol]?.['5m']
      || [];
    const startIndex = candles.findIndex(candle => num(candle.openTime ?? candle.time ?? candle.timestamp) >= record.timestampMs);
    if (startIndex < 0) {
      record.evaluationStatus = 'NOT_EVALUABLE_NO_FUTURE_DATA';
      record.notes = 'Sem candles futuros suficientes para auditoria posterior.';
      continue;
    }
    const future = candles.slice(startIndex, startIndex + horizonCandles);
    const observation = evaluateFrozenPlan({ side: record.sideCandidate, entry, stopLoss: stop,
      takeProfits: [target], futureCandles: future, maxCandles: horizonCandles, entryFillPolicy: 'limit_touch_strict' });
    const filled = observation.entryFilled;
    record.observation = observation;
    record.wouldHaveWon = observation.targetHit === true;
    record.wouldHaveLost = observation.stopHit === true;
    record.evaluationStatus = record.wouldHaveWon
      ? 'WIN'
      : record.wouldHaveLost
        ? 'LOSS'
        : ['ENTRY_AMBIGUOUS_SAME_CANDLE', 'INVALIDATED_BEFORE_FILL', 'INVALID_DATA'].includes(observation.result)
          ? observation.result
        : filled
          ? 'INCONCLUSIVE'
          : 'NOT_FILLED';
    record.wasCorrectBlock = record.wouldHaveWon ? false : record.wouldHaveLost ? true : null;
    record.notes = record.wouldHaveWon
      ? 'Bloqueio possivelmente perdeu o alvo congelado nos candles seguintes.'
      : record.wouldHaveLost
        ? 'Bloqueio evitou perda provavel.'
        : filled
          ? 'Plano preenchido, mas sem TP ou stop dentro da janela; resultado inconclusivo.'
          : 'Entrada congelada nao foi preenchida dentro da janela.';
  }
  return rejected;
}
