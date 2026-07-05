import { BaseAgent } from './BaseAgent.js';
import { avgVolume, calcATR, candleBodyRatio, classifyBias, last, makeEntryZone, riskReward, wickRatios } from './agentUtils.js';

function buildRange(candles, lookback = 24) {
  const slice = candles.slice(-lookback);
  return {
    high: Math.max(...slice.map(c => c.high)),
    low: Math.min(...slice.map(c => c.low)),
    mid: (Math.max(...slice.map(c => c.high)) + Math.min(...slice.map(c => c.low))) / 2
  };
}

function watchingOutput(agent, input, overrides = {}) {
  return agent.output(input, {
    status: 'WATCHING',
    confidence: 52,
    blockers: [],
    confirmations: [],
    warnings: ['WAIT_CONFIRMATION'],
    sendToNexus: false,
    radarOnly: true,
    executionCandidate: false,
    ...overrides
  });
}

class DirectionalPriceActionAgent extends BaseAgent {
  plan(input, direction, pattern, phase, stop, target, status, extras = {}) {
    const candle = last(input.candles);
    const atr = calcATR(input.candles);
    const entry = candle.close;
    const takeProfit = Number.isFinite(target) ? [target] : [];
    const rr = riskReward(direction, entry, stop, takeProfit);
    const blockers = [...(extras.blockers || [])];
    if (['ENTRY', 'EXECUTABLE'].includes(status) && rr === null) blockers.push('INCOMPLETE_PLAN');
    return this.output(input, {
      status: blockers.length ? 'BLOCKED' : status,
      direction,
      pattern,
      phase,
      confidence: extras.confidence || 62,
      entryZone: ['ENTRY', 'EXECUTABLE'].includes(status) ? makeEntryZone(entry, atr) : null,
      triggerPrice: entry,
      stopLoss: Number.isFinite(stop) ? stop : null,
      takeProfit,
      invalidationPrice: Number.isFinite(stop) ? stop : null,
      riskReward: rr,
      confirmations: extras.confirmations || [],
      blockers,
      warnings: extras.warnings || [],
      reason: extras.reason || `${pattern} detectado.`,
      sendToNexus: ['ENTRY', 'EXECUTABLE'].includes(status) && !blockers.length,
      radarOnly: ['WATCHING', 'SETUP'].includes(status),
      executionCandidate: status === 'EXECUTABLE' && !blockers.length,
      rawEvidence: extras.rawEvidence || {}
    });
  }
}

export class PullbackAgent extends DirectionalPriceActionAgent {
  constructor(options = {}) { super('PullbackAgent', { minCandles: 35, ...options }); }
  evaluate(input) {
    const bias = classifyBias(input.candles);
    const candle = last(input.candles);
    const prev = last(input.candles, 1);
    const atr = calcATR(input.candles);
    const volumeOk = candle.volume >= avgVolume(input.candles.slice(0, -1)) * 0.9;
    if (bias === 'BULLISH' && candle.close > prev.high) {
      return this.plan(input, 'LONG', 'trend_pullback', 'confirmation', Math.min(prev.low, candle.low) - atr * 0.2, candle.close + atr * 1.8, volumeOk ? 'ENTRY' : 'WATCHING', { confirmations: ['trend_bullish', 'pullback_confirmation'], warnings: volumeOk ? [] : ['LOW_RETAKE_VOLUME'], confidence: 68 });
    }
    if (bias === 'BEARISH' && candle.close < prev.low) {
      return this.plan(input, 'SHORT', 'trend_pullback', 'confirmation', Math.max(prev.high, candle.high) + atr * 0.2, candle.close - atr * 1.8, volumeOk ? 'ENTRY' : 'WATCHING', { confirmations: ['trend_bearish', 'pullback_confirmation'], warnings: volumeOk ? [] : ['LOW_REJECTION_VOLUME'], confidence: 68 });
    }
    if (bias === 'BULLISH' || bias === 'BEARISH') {
      return watchingOutput(this, input, {
        direction: bias === 'BULLISH' ? 'LONG' : 'SHORT',
        pattern: 'trend_pullback',
        phase: 'pullback',
        confirmations: [bias === 'BULLISH' ? 'trend_bullish' : 'trend_bearish'],
        warnings: ['WAIT_PULLBACK_CONFIRMATION'],
        reason: 'Tendencia clara detectada; Radar observa pullback saudavel antes da retomada.'
      });
    }
    return this.output(input, { status: 'NO_SIGNAL', direction: 'NEUTRAL', pattern: 'trend_pullback', phase: 'pullback', reason: 'Sem tendencia clara para procurar pullback.' });
  }
}

export class ContinuationAgent extends DirectionalPriceActionAgent {
  constructor(options = {}) { super('ContinuationAgent', { minCandles: 35, ...options }); }
  evaluate(input) {
    const bias = classifyBias(input.candles);
    const candle = last(input.candles);
    const range = buildRange(input.candles.slice(0, -1), 18);
    const atr = calcATR(input.candles);
    if (bias === 'BULLISH' && candle.close > range.high && candleBodyRatio(candle) >= 0.4) {
      return this.plan(input, 'LONG', 'trend_continuation', 'breakout', range.low - atr * 0.2, candle.close + (range.high - range.low), 'ENTRY', { confirmations: ['trend_bullish', 'compression_breakout'], confidence: 70 });
    }
    if (bias === 'BEARISH' && candle.close < range.low && candleBodyRatio(candle) >= 0.4) {
      return this.plan(input, 'SHORT', 'trend_continuation', 'breakout', range.high + atr * 0.2, candle.close - (range.high - range.low), 'ENTRY', { confirmations: ['trend_bearish', 'compression_breakdown'], confidence: 70 });
    }
    if (bias === 'BULLISH' || bias === 'BEARISH') {
      const rangeWidth = range.high - range.low;
      return watchingOutput(this, input, {
        direction: bias === 'BULLISH' ? 'LONG' : 'SHORT',
        pattern: 'trend_continuation',
        phase: 'compression',
        triggerPrice: bias === 'BULLISH' ? range.high : range.low,
        confirmations: [bias === 'BULLISH' ? 'trend_bullish' : 'trend_bearish', 'trend_pause_detected'],
        warnings: ['WAIT_COMPRESSION_BREAKOUT'],
        confidence: rangeWidth <= atr * 4 ? 62 : 54,
        reason: 'Tendencia em pausa/compressao; Radar observa possivel continuacao antes do rompimento.'
      });
    }
    return this.output(input, { status: 'NO_SIGNAL', direction: 'NEUTRAL', pattern: 'trend_continuation', phase: 'compression', reason: 'Lateralizacao sem tendencia previa clara nao e continuacao.' });
  }
}

export class ReversalAgent extends DirectionalPriceActionAgent {
  constructor(options = {}) { super('ReversalAgent', { minCandles: 35, ...options }); }
  evaluate(input) {
    const candle = last(input.candles);
    const range = buildRange(input.candles.slice(0, -1), 24);
    const atr = calcATR(input.candles);
    const wick = wickRatios(candle);
    if (candle.low < range.low && candle.close > range.low && wick.lower > 0.38) {
      return this.plan(input, 'LONG', 'reversal', 'confirmation', candle.low - atr * 0.15, range.mid, 'ENTRY', { confirmations: ['sweep_recovery', 'bullish_rejection'], confidence: 72 });
    }
    if (candle.high > range.high && candle.close < range.high && wick.upper > 0.38) {
      return this.plan(input, 'SHORT', 'reversal', 'confirmation', candle.high + atr * 0.15, range.mid, 'ENTRY', { confirmations: ['sweep_rejection', 'bearish_rejection'], confidence: 72 });
    }
    const nearLow = candle.low <= range.low + Math.max(atr * 0.45, candle.close * 0.003);
    const nearHigh = candle.high >= range.high - Math.max(atr * 0.45, candle.close * 0.003);
    if (nearLow) {
      return watchingOutput(this, input, {
        direction: 'LONG',
        pattern: 'reversal',
        phase: 'exhaustion',
        triggerPrice: range.low,
        confirmations: ['near_support_liquidity_pool'],
        warnings: ['WAIT_SWEEP_OR_CHOCH'],
        confidence: 56,
        reason: 'Preco chegando em fundo/suporte relevante; Radar observa possivel sweep ou reversao antes da confirmacao.'
      });
    }
    if (nearHigh) {
      return watchingOutput(this, input, {
        direction: 'SHORT',
        pattern: 'reversal',
        phase: 'exhaustion',
        triggerPrice: range.high,
        confirmations: ['near_resistance_liquidity_pool'],
        warnings: ['WAIT_SWEEP_OR_CHOCH'],
        confidence: 56,
        reason: 'Preco chegando em topo/resistencia relevante; Radar observa possivel sweep ou reversao antes da confirmacao.'
      });
    }
    return this.output(input, { status: 'NO_SIGNAL', direction: 'NEUTRAL', pattern: 'reversal', phase: 'exhaustion', reason: 'Sem regiao clara de exaustao/reversao no momento.' });
  }
}

export class LiquiditySweepAgent extends ReversalAgent {
  constructor(options = {}) { super(options); this.name = 'LiquiditySweepAgent'; }
  evaluate(input) {
    const result = super.evaluate(input);
    return { ...result, agent: this.name, pattern: 'liquidity_sweep', phase: result.status === 'ENTRY' ? 'confirmation' : 'sweep' };
  }
}

export class FalseBreakoutAgent extends ReversalAgent {
  constructor(options = {}) { super(options); this.name = 'FalseBreakoutAgent'; }
  evaluate(input) {
    const result = super.evaluate(input);
    return { ...result, agent: this.name, pattern: 'false_breakout', phase: result.status === 'ENTRY' ? 'reclaim' : 'trap' };
  }
}
