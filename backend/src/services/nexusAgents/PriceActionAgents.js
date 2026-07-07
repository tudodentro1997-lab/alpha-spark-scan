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

function getMAContext(input) {
  return input.marketContext?.maContext || input.maContext || null;
}

function maDirection(maContext) {
  const direction = maContext?.state?.trendDirection;
  return direction === 'BULLISH' ? 'LONG' : direction === 'BEARISH' ? 'SHORT' : 'NEUTRAL';
}

function maEvidence(maContext) {
  if (!maContext) return {};
  return {
    profileName: maContext.profileName,
    available: maContext.available,
    values: maContext.values,
    stack: maContext.stack,
    distance: maContext.distance,
    state: maContext.state,
    warnings: maContext.warnings
  };
}

function maSupportConfirmations(maContext, direction) {
  if (!maContext?.available) return [];
  if (direction === 'LONG' && maContext.pricePosition?.aboveEma21 && maContext.pricePosition?.aboveEma50) return ['ma_value_support'];
  if (direction === 'SHORT' && maContext.pricePosition?.belowEma21 && maContext.pricePosition?.belowEma50) return ['ma_value_resistance'];
  return [];
}

function maWarnings(maContext, direction) {
  if (!maContext?.available) return [];
  const warnings = [];
  if (maContext.state?.isExtended) warnings.push('MA_CONTEXT_EXTENDED_FROM_VALUE');
  if (maContext.state?.isVeryExtended) warnings.push('MA_CONTEXT_VERY_EXTENDED_FROM_VALUE');
  if (direction === 'LONG' && maContext.pricePosition?.belowEma200) warnings.push('MA_CONTEXT_AGAINST_EMA200');
  if (direction === 'SHORT' && maContext.pricePosition?.aboveEma200) warnings.push('MA_CONTEXT_AGAINST_EMA200');
  if (Math.abs(Number(maContext.distance?.fromEma200Pct)) <= 1) warnings.push('MA_CONTEXT_NEAR_EMA200');
  return warnings;
}

function watchingOutput(agent, input, overrides = {}) {
  const currentPrice = last(input.candles)?.close ?? null;
  return agent.output(input, {
    radarMode: 'PRE_MOVEMENT',
    status: 'PRE_MOVEMENT',
    confirmed: false,
    currentPrice,
    confidence: 52,
    blockers: [],
    confirmations: [],
    warnings: ['WAIT_CONFIRMATION'],
    missingConfirmations: ['CONFIRMATION_CLOSE', 'VOLUME', 'RISK_PLAN'],
    confirmationPlan: {
      triggerPrice: overrides.triggerPrice ?? null,
      triggerType: 'WAIT_CONFIRMATION',
      confirmationText: 'Aguardar candle fechado confirmando a tese antes de tratar como sinal.',
      retestRequired: false,
      volumeRequired: true
    },
    earlyEntryPlan: {
      allowed: true,
      risk: 'HIGH',
      warning: 'Entrada antecipada antes da confirmacao principal.',
      suggestedBehavior: 'Preferir aguardar confirmacao; antecipar apenas pequeno e com invalidacao clara.'
    },
    invalidationPlan: {
      invalidationPrice: overrides.invalidationPrice ?? null,
      invalidationText: 'Invalida se perder a estrutura que sustenta a tese.'
    },
    sendToRadar: true,
    sendToAutoSignals: false,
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
    const confirmed = ['ENTRY', 'EXECUTABLE'].includes(status);
    return this.output(input, {
      radarMode: confirmed ? 'CONFIRMED' : status === 'WAIT_CONFIRMATION' ? 'CONFIRMATION_PENDING' : 'PRE_MOVEMENT',
      status: blockers.length ? 'BLOCKED' : status,
      direction,
      confirmed,
      pattern,
      phase,
      currentPrice: entry,
      confidence: extras.confidence || 62,
      confirmationPlan: extras.confirmationPlan || {
        triggerPrice: extras.triggerPrice ?? entry,
        triggerType: confirmed ? 'CONFIRMED_PRICE_ACTION' : 'WAIT_CONFIRMATION',
        confirmationText: extras.confirmationText || 'Aguardar candle fechado confirmando a tese antes de tratar como sinal.',
        retestRequired: Boolean(extras.retestRequired ?? false),
        volumeRequired: Boolean(extras.volumeRequired ?? true)
      },
      earlyEntryPlan: extras.earlyEntryPlan || {
        allowed: !confirmed,
        risk: confirmed ? 'LOW' : 'HIGH',
        warning: confirmed ? '' : 'Tese antecipada; ainda pode falhar antes da confirmacao.',
        suggestedBehavior: confirmed ? 'Plano confirmado; validar execucao.' : 'Monitorar no Radar ou antecipar pequeno somente aceitando risco maior.'
      },
      entryZone: ['ENTRY', 'EXECUTABLE'].includes(status) ? makeEntryZone(entry, atr) : null,
      triggerPrice: entry,
      stopLoss: Number.isFinite(stop) ? stop : null,
      takeProfit,
      invalidationPrice: Number.isFinite(stop) ? stop : null,
      invalidationPlan: extras.invalidationPlan || {
        invalidationPrice: Number.isFinite(stop) ? stop : null,
        invalidationText: Number.isFinite(stop) ? `Invalida se fechar contra a estrutura em ${stop}.` : 'Invalida se perder a estrutura que sustenta a tese.'
      },
      riskReward: rr,
      missingConfirmations: extras.missingConfirmations || (confirmed ? [] : ['CONFIRMATION_CLOSE', 'VOLUME', 'RISK_PLAN']),
      confirmations: extras.confirmations || [],
      blockers,
      warnings: extras.warnings || [],
      reason: extras.reason || `${pattern} detectado.`,
      sendToRadar: status !== 'NO_SIGNAL',
      sendToAutoSignals: confirmed && status === 'EXECUTABLE' && !blockers.length,
      sendToNexus: confirmed && !blockers.length,
      radarOnly: !confirmed,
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
    const entryTiming = input.marketContext?.entryTiming || {};
    const movementLifecycle = input.marketContext?.movementLifecycle || {};
    const trendModule = input.marketContext?.marketRegime?.modules?.trend || {};
    const maContext = getMAContext(input);
    const maChase = maContext?.state?.isVeryExtended || (maContext?.state?.isExtended && !maContext?.state?.isPullbackToValue);
    const timingText = `${entryTiming.state || ''} ${entryTiming.action || ''} ${entryTiming.label || ''} ${entryTiming.reason || ''}`.toUpperCase();
    const lifecycleText = `${movementLifecycle.state || ''} ${movementLifecycle.phase || ''} ${movementLifecycle.reason || ''}`.toUpperCase();
    if (movementLifecycle.blocksChase === true || maChase || /TOO_LATE|CHASE|LATE_ENTRY_BLOCKED|EXTENDED/.test(timingText + lifecycleText)) {
      return watchingOutput(this, input, {
        status: 'BLOCKED',
        direction: bias === 'BEARISH' ? 'SHORT' : bias === 'BULLISH' ? 'LONG' : maDirection(maContext),
        pattern: 'trend_pullback',
        phase: 'late_pullback',
        confidence: 42,
        warnings: ['PULLBACK_LATE_ENTRY_BLOCKED', ...(maChase ? ['MA_CONTEXT_CHASE_BLOCKED'] : [])],
        blockers: ['LATE_ENTRY_BLOCKED', ...(maChase ? ['MA_CONTEXT_CHASE_BLOCKED'] : [])],
        earlyEntryPlan: {
          allowed: false,
          risk: 'HIGH',
          warning: 'Pullback/retomada ja ficou atrasado; nao perseguir preco.',
          suggestedBehavior: 'Aguardar novo pullback ou nova compressao antes de operar.'
        },
        reason: maChase ? 'Media movel indica preco esticado fora da zona de valor; Radar bloqueia chase em pullback.' : 'Motor de timing/lifecycle indica entrada atrasada; Radar bloqueia chase em pullback.',
        rawEvidence: { maContext: maEvidence(maContext) }
      });
    }
    const volumeOk = candle.volume >= avgVolume(input.candles.slice(0, -1)) * 0.9;
    const idealPullback = /IDEAL_PULLBACK_ENTRY|PULLBACK_READY|SCOUT_ALLOWED/.test(timingText);
    const waitPullback = /WAIT_PULLBACK|WAIT_RETEST|WAIT_ENTRY_ZONE/.test(timingText);
    if (bias === 'BULLISH' && candle.close > prev.high) {
      return this.plan(input, 'LONG', 'trend_pullback', 'confirmation', Math.min(prev.low, candle.low) - atr * 0.2, candle.close + atr * 1.8, volumeOk && (idealPullback || !waitPullback) ? 'ENTRY' : 'WAIT_CONFIRMATION', {
        confirmations: ['trend_bullish', 'pullback_confirmation', ...(trendModule.direction ? ['higher_structure_checked'] : []), ...(maContext?.state?.isPullbackToValue ? ['ma_pullback_value_zone'] : [])],
        warnings: [...(volumeOk ? [] : ['LOW_RETAKE_VOLUME']), ...maWarnings(maContext, 'LONG')],
        confidence: 68,
        missingConfirmations: volumeOk && !waitPullback ? [] : ['VOLUME', ...(waitPullback ? ['ENTRY_TIMING'] : [])],
        confirmationText: volumeOk ? 'Pullback confirmou retomada.' : `Aguardar volume comprador e fechamento acima de ${prev.high}.`,
        rawEvidence: { maContext: maEvidence(maContext) }
      });
    }
    if (bias === 'BEARISH' && candle.close < prev.low) {
      return this.plan(input, 'SHORT', 'trend_pullback', 'confirmation', Math.max(prev.high, candle.high) + atr * 0.2, candle.close - atr * 1.8, volumeOk && (idealPullback || !waitPullback) ? 'ENTRY' : 'WAIT_CONFIRMATION', {
        confirmations: ['trend_bearish', 'pullback_confirmation', ...(trendModule.direction ? ['higher_structure_checked'] : []), ...(maContext?.state?.isPullbackToValue ? ['ma_pullback_value_zone'] : [])],
        warnings: [...(volumeOk ? [] : ['LOW_REJECTION_VOLUME']), ...maWarnings(maContext, 'SHORT')],
        confidence: 68,
        missingConfirmations: volumeOk && !waitPullback ? [] : ['VOLUME', ...(waitPullback ? ['ENTRY_TIMING'] : [])],
        confirmationText: volumeOk ? 'Pullback confirmou rejeicao.' : `Aguardar volume vendedor e fechamento abaixo de ${prev.low}.`,
        rawEvidence: { maContext: maEvidence(maContext) }
      });
    }
    if (bias === 'BULLISH' || bias === 'BEARISH') {
      return watchingOutput(this, input, {
        direction: bias === 'BULLISH' ? 'LONG' : 'SHORT',
        pattern: 'trend_pullback',
        phase: 'pullback',
        triggerPrice: bias === 'BULLISH' ? prev.high : prev.low,
        invalidationPrice: bias === 'BULLISH' ? prev.low : prev.high,
        confirmationPlan: {
          triggerPrice: bias === 'BULLISH' ? prev.high : prev.low,
          triggerType: 'PULLBACK_RESUME',
          confirmationText: bias === 'BULLISH'
            ? `Confirmar retomada se fechar acima de ${prev.high} apos respeitar a zona do pullback.`
            : `Confirmar retomada se fechar abaixo de ${prev.low} apos rejeitar a zona do pullback.`,
          retestRequired: false,
          volumeRequired: true
        },
        invalidationPlan: {
          invalidationPrice: bias === 'BULLISH' ? prev.low : prev.high,
          invalidationText: bias === 'BULLISH' ? `Invalida se perder ${prev.low}.` : `Invalida se recuperar acima de ${prev.high}.`
        },
        confirmations: [bias === 'BULLISH' ? 'trend_bullish' : 'trend_bearish', ...(maContext?.state?.isPullbackToValue ? ['ma_pullback_value_zone'] : [])],
        warnings: ['WAIT_PULLBACK_CONFIRMATION', ...maWarnings(maContext, bias === 'BULLISH' ? 'LONG' : 'SHORT')],
        rawEvidence: { maContext: maEvidence(maContext) },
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
    const movementLifecycle = input.marketContext?.movementLifecycle || {};
    const entryTiming = input.marketContext?.entryTiming || {};
    const earlyMove = input.marketContext?.earlyMove || {};
    const maContext = getMAContext(input);
    const maExtended = maContext?.state?.isVeryExtended || (maContext?.state?.isExtended && !maContext?.state?.isCompressionCandidate);
    const maCompression = maContext?.state?.isCompressionCandidate;
    const timingText = `${entryTiming.state || ''} ${entryTiming.action || ''} ${entryTiming.reason || ''} ${earlyMove.state || ''} ${earlyMove.phase || ''}`.toUpperCase();
    if (movementLifecycle.blocksChase === true || maExtended) {
      return watchingOutput(this, input, {
        status: 'BLOCKED',
        direction: bias === 'BEARISH' ? 'SHORT' : bias === 'BULLISH' ? 'LONG' : maDirection(maContext),
        pattern: 'trend_continuation',
        phase: 'extended_candle',
        confidence: 40,
        blockers: [movementLifecycle.blocksChase === true ? 'CHASE_BLOCKED_BY_LIFECYCLE' : 'MA_CONTEXT_CHASE_BLOCKED'],
        warnings: ['WAIT_PULLBACK', ...(maExtended ? ['MA_CONTEXT_WAIT_PULLBACK'] : [])],
        earlyEntryPlan: {
          allowed: false,
          risk: 'HIGH',
          warning: 'Movimento esticado; perseguir continuacao aumenta risco de pullback imediato.',
          suggestedBehavior: 'Esperar pullback/aceitacao antes de considerar entrada.'
        },
        reason: maExtended ? 'Preco esticado longe das medias de valor; continuacao deve aguardar pullback, nunca ENTRY por EMA.' : 'Lifecycle bloqueia chase; continuacao fica em observacao/bloqueio, nunca ENTRY.',
        rawEvidence: { maContext: maEvidence(maContext) }
      });
    }
    if (bias === 'BULLISH' && candle.close > range.high && candleBodyRatio(candle) >= 0.4) {
      const stretched = maExtended || /STRETCHED|EXTENDED|WAIT_PULLBACK|CHASE/.test(timingText);
      return this.plan(input, 'LONG', 'trend_continuation', stretched ? 'extended_breakout' : 'breakout', range.low - atr * 0.2, candle.close + (range.high - range.low), stretched ? 'WAIT_CONFIRMATION' : 'ENTRY', { confirmations: ['trend_bullish', 'compression_breakout', ...(maCompression ? ['ma_compression_context'] : []), ...maSupportConfirmations(maContext, 'LONG')], warnings: [...(stretched ? ['WAIT_PULLBACK'] : []), ...maWarnings(maContext, 'LONG')], confidence: stretched ? 58 : 70, rawEvidence: { maContext: maEvidence(maContext) } });
    }
    if (bias === 'BEARISH' && candle.close < range.low && candleBodyRatio(candle) >= 0.4) {
      const stretched = maExtended || /STRETCHED|EXTENDED|WAIT_PULLBACK|CHASE/.test(timingText);
      return this.plan(input, 'SHORT', 'trend_continuation', stretched ? 'extended_breakout' : 'breakout', range.high + atr * 0.2, candle.close - (range.high - range.low), stretched ? 'WAIT_CONFIRMATION' : 'ENTRY', { confirmations: ['trend_bearish', 'compression_breakdown', ...(maCompression ? ['ma_compression_context'] : []), ...maSupportConfirmations(maContext, 'SHORT')], warnings: [...(stretched ? ['WAIT_PULLBACK'] : []), ...maWarnings(maContext, 'SHORT')], confidence: stretched ? 58 : 70, rawEvidence: { maContext: maEvidence(maContext) } });
    }
    if (bias === 'BULLISH' || bias === 'BEARISH') {
      const rangeWidth = range.high - range.low;
      return watchingOutput(this, input, {
        direction: bias === 'BULLISH' ? 'LONG' : 'SHORT',
        pattern: 'trend_continuation',
        phase: 'compression',
        triggerPrice: bias === 'BULLISH' ? range.high : range.low,
        invalidationPrice: bias === 'BULLISH' ? range.low : range.high,
        confirmationPlan: {
          triggerPrice: bias === 'BULLISH' ? range.high : range.low,
          triggerType: 'CONSOLIDATION_BREAKOUT',
          confirmationText: bias === 'BULLISH'
            ? `Confirmar continuacao se fechar acima de ${range.high} com expansao de volume.`
            : `Confirmar continuacao se fechar abaixo de ${range.low} com expansao de volume.`,
          retestRequired: true,
          volumeRequired: true
        },
        invalidationPlan: {
          invalidationPrice: bias === 'BULLISH' ? range.low : range.high,
          invalidationText: bias === 'BULLISH' ? `Invalida se perder ${range.low}.` : `Invalida se recuperar acima de ${range.high}.`
        },
        confirmations: [bias === 'BULLISH' ? 'trend_bullish' : 'trend_bearish', 'trend_pause_detected', ...(maCompression ? ['ma_compression_context'] : [])],
        warnings: ['WAIT_COMPRESSION_BREAKOUT', ...maWarnings(maContext, bias === 'BULLISH' ? 'LONG' : 'SHORT')],
        rawEvidence: { maContext: maEvidence(maContext) },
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
    const reversalModule = input.marketContext?.marketRegime?.modules?.reversal || {};
    const stage1 = input.marketContext?.stage1 || {};
    const maContext = getMAContext(input);
    const maExhaustion = maContext?.state?.isExtended || maContext?.state?.isVeryExtended;
    const reversalText = `${reversalModule.phase || ''} ${reversalModule.signal || ''} ${stage1.choch || ''} ${stage1.structure || ''}`.toUpperCase();
    const hasChoch = /CHOCH|CHANGE_OF_CHARACTER/.test(reversalText) || stage1.choch === true || reversalModule.choch === true;
    if (candle.low < range.low && candle.close > range.low && wick.lower > 0.38) {
      return this.plan(input, 'LONG', 'reversal', hasChoch ? 'confirmation' : 'forming', candle.low - atr * 0.15, range.mid, hasChoch ? 'ENTRY' : 'WAIT_CONFIRMATION', { confirmations: ['sweep_recovery', 'bullish_rejection', ...(hasChoch ? ['choch_confirmed'] : []), ...(maExhaustion ? ['ma_extension_exhaustion_context'] : [])], warnings: maWarnings(maContext, 'LONG'), missingConfirmations: hasChoch ? [] : ['CHOCH'], confidence: hasChoch ? 72 : 62, rawEvidence: { maContext: maEvidence(maContext) } });
    }
    if (candle.high > range.high && candle.close < range.high && wick.upper > 0.38) {
      return this.plan(input, 'SHORT', 'reversal', hasChoch ? 'confirmation' : 'forming', candle.high + atr * 0.15, range.mid, hasChoch ? 'ENTRY' : 'WAIT_CONFIRMATION', { confirmations: ['sweep_rejection', 'bearish_rejection', ...(hasChoch ? ['choch_confirmed'] : []), ...(maExhaustion ? ['ma_extension_exhaustion_context'] : [])], warnings: maWarnings(maContext, 'SHORT'), missingConfirmations: hasChoch ? [] : ['CHOCH'], confidence: hasChoch ? 72 : 62, rawEvidence: { maContext: maEvidence(maContext) } });
    }
    const nearLow = candle.low <= range.low + Math.max(atr * 0.45, candle.close * 0.003);
    const nearHigh = candle.high >= range.high - Math.max(atr * 0.45, candle.close * 0.003);
    if (nearLow) {
      return watchingOutput(this, input, {
        direction: 'LONG',
        pattern: 'reversal',
        phase: 'exhaustion',
        triggerPrice: range.low,
        invalidationPrice: candle.low,
        confirmationPlan: {
          triggerPrice: range.low,
          triggerType: 'SWEEP_RECLAIM_CHOCH',
          confirmationText: `Confirmar reversao se houver sweep/reclaim de ${range.low} e CHOCH com candle fechado.`,
          retestRequired: false,
          volumeRequired: true
        },
        invalidationPlan: {
          invalidationPrice: candle.low,
          invalidationText: `Invalida se perder o extremo ${candle.low} sem reclaim.`
        },
        confirmations: ['near_support_liquidity_pool', ...(maExhaustion ? ['ma_extension_exhaustion_context'] : [])],
        warnings: ['WAIT_SWEEP_OR_CHOCH', ...maWarnings(maContext, 'LONG')],
        rawEvidence: { maContext: maEvidence(maContext) },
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
        invalidationPrice: candle.high,
        confirmationPlan: {
          triggerPrice: range.high,
          triggerType: 'SWEEP_RECLAIM_CHOCH',
          confirmationText: `Confirmar reversao se houver sweep/rejeicao de ${range.high} e CHOCH com candle fechado.`,
          retestRequired: false,
          volumeRequired: true
        },
        invalidationPlan: {
          invalidationPrice: candle.high,
          invalidationText: `Invalida se romper e sustentar acima do extremo ${candle.high}.`
        },
        confirmations: ['near_resistance_liquidity_pool', ...(maExhaustion ? ['ma_extension_exhaustion_context'] : [])],
        warnings: ['WAIT_SWEEP_OR_CHOCH', ...maWarnings(maContext, 'SHORT')],
        rawEvidence: { maContext: maEvidence(maContext) },
        confidence: 56,
        reason: 'Preco chegando em topo/resistencia relevante; Radar observa possivel sweep ou reversao antes da confirmacao.'
      });
    }
    return this.output(input, { status: 'NO_SIGNAL', direction: 'NEUTRAL', pattern: 'reversal', phase: 'exhaustion', reason: 'Sem regiao clara de exaustao/reversao no momento.' });
  }
}

export class LiquiditySweepAgent extends DirectionalPriceActionAgent {
  constructor(options = {}) { super('LiquiditySweepAgent', { minCandles: 35, ...options }); }
  evaluate(input) {
    const candles = input.candles;
    const candle = last(candles);
    const prevRange = buildRange(candles.slice(0, -1), 24);
    const atr = calcATR(candles);
    const wick = wickRatios(candle);
    const avgVol = avgVolume(candles.slice(0, -1), 20);
    const maContext = getMAContext(input);
    const volumeExpansion = avgVol > 0 && candle.volume >= avgVol * 1.08;
    const longSweep = candle.low < prevRange.low && candle.close > prevRange.low;
    const shortSweep = candle.high > prevRange.high && candle.close < prevRange.high;
    const longNear = candle.low <= prevRange.low + Math.max(atr * 0.35, candle.close * 0.0025);
    const shortNear = candle.high >= prevRange.high - Math.max(atr * 0.35, candle.close * 0.0025);

    if (longSweep) {
      const reclaimConfirmed = wick.lower > 0.34 && candle.close > candle.open;
      return this.plan(input, 'LONG', 'liquidity_sweep', reclaimConfirmed ? 'reclaim' : 'sweep', candle.low - atr * 0.18, prevRange.mid, reclaimConfirmed ? 'ENTRY' : 'WAIT_CONFIRMATION', {
        confirmations: ['swept_previous_low', 'closed_back_inside_structure', ...(volumeExpansion ? ['volume_expansion'] : []), ...(maContext?.state?.isPullbackToValue ? ['returned_to_ma_value_zone'] : [])],
        warnings: [...(volumeExpansion ? [] : ['SWEEP_WITHOUT_VOLUME_EXPANSION', 'TRAP_RISK']), ...(!maContext?.state?.isPullbackToValue ? ['SWEEP_NOT_BACK_TO_MA_VALUE'] : []), ...maWarnings(maContext, 'LONG')],
        missingConfirmations: reclaimConfirmed ? [] : ['RECLAIM_CLOSE', 'CHOCH_OR_ACCEPTANCE'],
        confidence: reclaimConfirmed ? 74 : 60,
        confirmationPlan: {
          triggerPrice: prevRange.low,
          triggerType: 'SWEEP_RECLAIM',
          confirmationText: `Confirmar LONG se sustentar reclaim acima de ${prevRange.low} e romper a maxima do candle de recuperacao.`,
          retestRequired: false,
          volumeRequired: true
        },
        reason: 'Varredura abaixo do fundo/suporte anterior com fechamento de volta para dentro da estrutura.',
        rawEvidence: { maContext: maEvidence(maContext) }
      });
    }
    if (shortSweep) {
      const reclaimConfirmed = wick.upper > 0.34 && candle.close < candle.open;
      return this.plan(input, 'SHORT', 'liquidity_sweep', reclaimConfirmed ? 'reclaim' : 'sweep', candle.high + atr * 0.18, prevRange.mid, reclaimConfirmed ? 'ENTRY' : 'WAIT_CONFIRMATION', {
        confirmations: ['swept_previous_high', 'closed_back_inside_structure', ...(volumeExpansion ? ['volume_expansion'] : []), ...(maContext?.state?.isPullbackToValue ? ['returned_to_ma_value_zone'] : [])],
        warnings: [...(volumeExpansion ? [] : ['SWEEP_WITHOUT_VOLUME_EXPANSION', 'TRAP_RISK']), ...(!maContext?.state?.isPullbackToValue ? ['SWEEP_NOT_BACK_TO_MA_VALUE'] : []), ...maWarnings(maContext, 'SHORT')],
        missingConfirmations: reclaimConfirmed ? [] : ['RECLAIM_CLOSE', 'CHOCH_OR_ACCEPTANCE'],
        confidence: reclaimConfirmed ? 74 : 60,
        confirmationPlan: {
          triggerPrice: prevRange.high,
          triggerType: 'SWEEP_RECLAIM',
          confirmationText: `Confirmar SHORT se sustentar rejeicao abaixo de ${prevRange.high} e perder a minima do candle de rejeicao.`,
          retestRequired: false,
          volumeRequired: true
        },
        reason: 'Varredura acima do topo/resistencia anterior com fechamento de rejeicao para dentro da estrutura.',
        rawEvidence: { maContext: maEvidence(maContext) }
      });
    }
    if (longNear || shortNear) {
      const direction = longNear ? 'LONG' : 'SHORT';
      const level = longNear ? prevRange.low : prevRange.high;
      return watchingOutput(this, input, {
        direction,
        pattern: 'liquidity_sweep',
        phase: 'liquidity_region',
        triggerPrice: level,
        invalidationPrice: direction === 'LONG' ? candle.low - atr * 0.2 : candle.high + atr * 0.2,
        confirmationPlan: {
          triggerPrice: level,
          triggerType: 'POTENTIAL_SWEEP',
          confirmationText: direction === 'LONG'
            ? `Observar possivel sweep abaixo de ${level}; confirmar apenas se fechar de volta acima do fundo.`
            : `Observar possivel sweep acima de ${level}; confirmar apenas se fechar de volta abaixo do topo.`,
          retestRequired: false,
          volumeRequired: true
        },
        warnings: ['TRAP_RISK', 'WAIT_RECLAIM', ...maWarnings(maContext, direction)],
        missingConfirmations: ['SWEEP', 'RECLAIM_CLOSE', 'VOLUME'],
        rawEvidence: { maContext: maEvidence(maContext) },
        reason: 'Preco chegou em regiao provavel de liquidez; ainda falta varredura/reclaim.'
      });
    }
    return this.output(input, { status: 'NO_SIGNAL', direction: 'NEUTRAL', pattern: 'liquidity_sweep', phase: 'scan', reason: 'Sem sweep ou regiao de liquidez acionada.' });
  }
}

export class FalseBreakoutAgent extends DirectionalPriceActionAgent {
  constructor(options = {}) { super('FalseBreakoutAgent', { minCandles: 35, ...options }); }
  evaluate(input) {
    const candles = input.candles;
    const candle = last(candles);
    const previous = last(candles, 1);
    const range = buildRange(candles.slice(0, -2), 24);
    const atr = calcATR(candles);
    const maContext = getMAContext(input);
    const margin = Math.max(atr * 0.08, candle.close * 0.001);
    const falseBreakUp = previous.close > range.high + margin && candle.close < range.high;
    const falseBreakDown = previous.close < range.low - margin && candle.close > range.low;
    const intrabarTrapUp = candle.high > range.high + margin && candle.close < range.high && previous.close <= range.high + margin;
    const intrabarTrapDown = candle.low < range.low - margin && candle.close > range.low && previous.close >= range.low - margin;

    if (falseBreakUp || intrabarTrapUp) {
      const alreadyMid = candle.close <= range.mid + margin;
      const status = alreadyMid ? 'WAIT_CONFIRMATION' : 'ENTRY';
      return this.plan(input, 'SHORT', 'false_breakout', falseBreakUp ? 'failed_breakout' : 'intrabar_trap', candle.high + atr * 0.2, range.mid, status, {
        confirmations: ['broke_above_range', 'returned_inside_range'],
        warnings: [alreadyMid ? 'LATE_FALSE_BREAKOUT_ENTRY' : 'TRAP_RISK', ...maWarnings(maContext, 'SHORT')],
        missingConfirmations: alreadyMid ? ['NEW_RETEST_OR_PULLBACK'] : [],
        confidence: alreadyMid ? 58 : 72,
        confirmationPlan: {
          triggerPrice: range.high,
          triggerType: 'RETURN_INSIDE_RANGE',
          confirmationText: `Confirmar falso rompimento se continuar aceitando abaixo de ${range.high} sem recuperar o topo.`,
          retestRequired: true,
          volumeRequired: true
        },
        earlyEntryPlan: {
          allowed: !alreadyMid,
          risk: alreadyMid ? 'HIGH' : 'MEDIUM',
          warning: alreadyMid ? 'Preco ja andou ate o miolo/objetivo da range.' : 'Falso rompimento ainda pode recuperar o topo.',
          suggestedBehavior: alreadyMid ? 'Nao perseguir; aguardar novo pullback/reteste.' : 'Entrada antecipada somente com stop acima da rejeicao.'
        },
        rawEvidence: { maContext: maEvidence(maContext) },
        reason: alreadyMid
          ? 'Falso rompimento detectado, mas preco ja voltou para o meio da range.'
          : 'Rompimento acima da range falhou e fechou de volta dentro da estrutura.'
      });
    }
    if (falseBreakDown || intrabarTrapDown) {
      const alreadyMid = candle.close >= range.mid - margin;
      const status = alreadyMid ? 'WAIT_CONFIRMATION' : 'ENTRY';
      return this.plan(input, 'LONG', 'false_breakout', falseBreakDown ? 'failed_breakdown' : 'intrabar_trap', candle.low - atr * 0.2, range.mid, status, {
        confirmations: ['broke_below_range', 'returned_inside_range'],
        warnings: [alreadyMid ? 'LATE_FALSE_BREAKOUT_ENTRY' : 'TRAP_RISK', ...maWarnings(maContext, 'LONG')],
        missingConfirmations: alreadyMid ? ['NEW_RETEST_OR_PULLBACK'] : [],
        confidence: alreadyMid ? 58 : 72,
        confirmationPlan: {
          triggerPrice: range.low,
          triggerType: 'RETURN_INSIDE_RANGE',
          confirmationText: `Confirmar falso rompimento se continuar aceitando acima de ${range.low} sem perder o fundo.`,
          retestRequired: true,
          volumeRequired: true
        },
        earlyEntryPlan: {
          allowed: !alreadyMid,
          risk: alreadyMid ? 'HIGH' : 'MEDIUM',
          warning: alreadyMid ? 'Preco ja andou ate o miolo/objetivo da range.' : 'Falso rompimento ainda pode perder novamente o fundo.',
          suggestedBehavior: alreadyMid ? 'Nao perseguir; aguardar novo pullback/reteste.' : 'Entrada antecipada somente com stop abaixo da rejeicao.'
        },
        rawEvidence: { maContext: maEvidence(maContext) },
        reason: alreadyMid
          ? 'Falso rompimento detectado, mas preco ja voltou para o meio da range.'
          : 'Rompimento abaixo da range falhou e fechou de volta dentro da estrutura.'
      });
    }
    return this.output(input, { status: 'NO_SIGNAL', direction: 'NEUTRAL', pattern: 'false_breakout', phase: 'scan', reason: 'Sem retorno claro para dentro da range/estrutura.' });
  }
}
