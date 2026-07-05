import { BaseAgent } from './BaseAgent.js';
import { avgVolume, calcATR, candleBodyRatio, isFiniteNumber, last, makeEntryZone, nearestLevel, riskReward, validDirectionalPlan } from './agentUtils.js';

export class BreakoutRetestAgent extends BaseAgent {
  constructor(options = {}) {
    super('BreakoutRetestAgent', { minCandles: 30, minRiskReward: 1.15, ...options });
  }

  evaluate(input) {
    const candles = input.candles;
    const current = last(candles);
    const atr = Number(input.indicators?.atr ?? calcATR(candles));
    const margin = Math.max(atr * 0.12, current.close * 0.0015);
    const resistance = nearestLevel(input.levels, 'resistance', current.close) ?? input.levels.resistance;
    const support = nearestLevel(input.levels, 'support', current.close) ?? input.levels.support;
    const avgVol = avgVolume(candles.slice(0, -1), 20);
    const volumeOk = avgVol > 0 && current.volume >= avgVol * 1.12;
    const strongBody = candleBodyRatio(current) >= 0.45;

    const recent = candles.slice(-8);
    const longBreakIndex = isFiniteNumber(Number(resistance))
      ? findBreakoutIndex(recent, Number(resistance), margin, 'LONG')
      : -1;
    const shortBreakIndex = isFiniteNumber(Number(support))
      ? findBreakoutIndex(recent, Number(support), margin, 'SHORT')
      : -1;
    const longBreak = longBreakIndex >= 0;
    const shortBreak = shortBreakIndex >= 0;
    const direction = longBreak ? 'LONG' : shortBreak ? 'SHORT' : 'NEUTRAL';
    const level = longBreak ? Number(resistance) : shortBreak ? Number(support) : null;

    if (direction === 'NEUTRAL') {
      const preBreakout = detectPreBreakout({ input, current, resistance, support, atr, margin });
      if (preBreakout) return preBreakout;
      return this.output(input, {
        status: 'NO_SIGNAL',
        phase: 'pre_breakout',
        pattern: 'breakout_retest',
        reason: 'Nenhum fechamento confirmou rompimento de suporte ou resistencia relevante.',
        rawEvidence: { support, resistance, margin, atr }
      });
    }

    const breakIndex = longBreak ? longBreakIndex : shortBreakIndex;
    const retestLookback = recent.slice(breakIndex + 1, -1);
    const retestConfirmed = direction === 'LONG'
      ? retestLookback.some(c => c.low <= level + margin && c.close >= level)
      : retestLookback.some(c => c.high >= level - margin && c.close <= level);
    const confirmations = ['closed_candle_breakout'];
    const blockers = [];
    const warnings = [];
    if (retestConfirmed) confirmations.push('retest_confirmed');
    if (volumeOk) confirmations.push('volume_above_average');
    else warnings.push('BREAKOUT_WITHOUT_VOLUME');
    if (!strongBody) warnings.push('WEAK_BREAKOUT_CANDLE');

    const entry = current.close;
    const stopLoss = direction === 'LONG' ? level - Math.max(atr * 0.55, margin) : level + Math.max(atr * 0.55, margin);
    const directionalTarget = direction === 'LONG'
      ? nextLevel(input.levels, 'resistance', entry, 1)
      : nextLevel(input.levels, 'support', entry, -1);
    const tp1 = directionalTarget ?? (
      direction === 'LONG'
        ? entry + Math.abs(entry - stopLoss) * 1.5
        : entry - Math.abs(entry - stopLoss) * 1.5
    );
    const takeProfit = [tp1];
    const rr = riskReward(direction, entry, stopLoss, takeProfit);
    if (retestConfirmed && !validDirectionalPlan(direction, entry, stopLoss, takeProfit)) blockers.push('INVALID_DIRECTIONAL_PLAN');
    if (retestConfirmed && rr !== null && rr < this.options.minRiskReward) blockers.push('RR_BELOW_MINIMUM');

    const status = blockers.length
      ? 'BLOCKED'
      : !retestConfirmed
        ? 'SETUP'
        : volumeOk && strongBody && rr >= 1.4
          ? 'EXECUTABLE'
          : 'ENTRY';

    return this.output(input, {
      status,
      direction,
      confidence: Math.min(92, 48 + (retestConfirmed ? 20 : 0) + (volumeOk ? 14 : 0) + (strongBody ? 8 : 0) + Math.min(10, Math.round((rr || 0) * 4))),
      phase: retestConfirmed ? 'retest' : 'breakout',
      pattern: 'breakout_retest',
      triggerPrice: level,
      entryZone: makeEntryZone(entry, atr),
      stopLoss,
      takeProfit,
      invalidationPrice: stopLoss,
      riskReward: rr,
      confirmations,
      blockers,
      warnings,
      reason: status === 'SETUP'
        ? 'Rompimento confirmado por candle fechado; aguardando reteste antes de liberar entrada operacional.'
        : blockers.length
          ? `Rompimento bloqueado: ${blockers.join(', ')}.`
          : 'Rompimento com reteste e plano tecnico validos.',
      sendToNexus: ['ENTRY', 'EXECUTABLE'].includes(status),
      radarOnly: status === 'SETUP',
      executionCandidate: status === 'EXECUTABLE',
      rawEvidence: { level, margin, atr, avgVolume: avgVol, lastVolume: current.volume, retestConfirmed }
    });
  }

  buildPreBreakoutWatch(input, { direction, level, atr, distancePct }) {
    return this.output(input, {
      status: 'WATCHING',
      direction,
      confidence: Math.max(48, Math.min(68, Math.round(68 - distancePct * 1800))),
      phase: 'pre_breakout',
      pattern: 'breakout_retest',
      triggerPrice: level,
      entryZone: null,
      stopLoss: null,
      takeProfit: [],
      riskReward: null,
      confirmations: direction === 'LONG' ? ['price_compressing_below_resistance'] : ['price_compressing_above_support'],
      blockers: [],
      warnings: ['WAIT_CLOSED_BREAKOUT', 'WAIT_RETEST_BEFORE_ENTRY'],
      reason: direction === 'LONG'
        ? 'Preco aproximando resistencia relevante; Radar observa possivel rompimento antes da confirmacao.'
        : 'Preco aproximando suporte relevante; Radar observa possivel perda antes da confirmacao.',
      sendToNexus: false,
      radarOnly: true,
      executionCandidate: false,
      rawEvidence: { level, atr, distancePct }
    });
  }
}

function detectPreBreakout({ input, current, resistance, support, atr, margin }) {
  const close = Number(current?.close || 0);
  const longLevel = Number(resistance);
  const shortLevel = Number(support);
  const maxDistance = Math.max(Number(atr || 0) * 1.2, close * 0.008, margin);
  const longDistance = Number.isFinite(longLevel) ? longLevel - close : Infinity;
  const shortDistance = Number.isFinite(shortLevel) ? close - shortLevel : Infinity;
  const agent = new BreakoutRetestAgent();
  if (longDistance > 0 && longDistance <= maxDistance && longDistance <= shortDistance) {
    return agent.buildPreBreakoutWatch(input, {
      direction: 'LONG',
      level: longLevel,
      atr,
      distancePct: close > 0 ? longDistance / close : 1
    });
  }
  if (shortDistance > 0 && shortDistance <= maxDistance) {
    return agent.buildPreBreakoutWatch(input, {
      direction: 'SHORT',
      level: shortLevel,
      atr,
      distancePct: close > 0 ? shortDistance / close : 1
    });
  }
  return null;
}

function findBreakoutIndex(candles, level, margin, direction) {
  for (let i = 1; i < candles.length; i++) {
    const prev = candles[i - 1];
    const current = candles[i];
    if (direction === 'LONG' && prev.close <= level && current.close > level + margin) return i;
    if (direction === 'SHORT' && prev.close >= level && current.close < level - margin) return i;
  }
  return -1;
}

function nextLevel(levels = {}, side, entry, direction) {
  const values = [
    ...(Array.isArray(levels[side]) ? levels[side] : []),
    ...(Array.isArray(levels.keyLevels) ? levels.keyLevels.filter(level => level?.type === side).map(level => level.price) : [])
  ].map(Number).filter(Number.isFinite);
  const candidates = direction > 0
    ? values.filter(value => value > entry)
    : values.filter(value => value < entry);
  if (!candidates.length) return null;
  return candidates.sort((a, b) => Math.abs(a - entry) - Math.abs(b - entry))[0];
}
