import { BaseAgent } from './BaseAgent.js';
import { avgVolume, calcATR, candleBodyRatio, isFiniteNumber, last, makeEntryZone, nearestLevel, riskReward, validDirectionalPlan } from './agentUtils.js';

function getMAContext(input) {
  return input.marketContext?.maContext || input.maContext || null;
}

function maEvidence(maContext) {
  if (!maContext) return {};
  return {
    available: maContext.available,
    values: maContext.values,
    stack: maContext.stack,
    distance: maContext.distance,
    state: maContext.state,
    warnings: maContext.warnings
  };
}

function maBreakoutContext(maContext, direction) {
  if (!maContext?.available) return { confirmations: [], warnings: [] };
  const confirmations = [];
  const warnings = [];
  if (direction === 'LONG' && maContext.pricePosition?.aboveEma21 && maContext.pricePosition?.aboveEma50) confirmations.push('ma_support_context');
  if (direction === 'SHORT' && maContext.pricePosition?.belowEma21 && maContext.pricePosition?.belowEma50) confirmations.push('ma_resistance_context');
  if (direction === 'LONG' && maContext.pricePosition?.belowEma200) warnings.push('BREAKOUT_AGAINST_EMA200');
  if (direction === 'SHORT' && maContext.pricePosition?.aboveEma200) warnings.push('BREAKOUT_AGAINST_EMA200');
  if (Math.abs(Number(maContext.distance?.fromEma200Pct)) <= 1) warnings.push('BREAKOUT_NEAR_EMA200_REJECTION_ZONE');
  return { confirmations, warnings };
}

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
    const maContext = getMAContext(input);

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
    const falseBreakout = detectFalseBreakout({ recent, resistance, support, margin });
    if (falseBreakout) return this.buildFalseBreakoutWatch(input, { ...falseBreakout, atr, margin, maContext });

    if (direction === 'NEUTRAL') {
      const preBreakout = detectPreBreakout({ input, current, resistance, support, atr, margin });
      if (preBreakout) return preBreakout;
      return this.output(input, {
        radarMode: 'PRE_MOVEMENT',
        status: 'NO_SIGNAL',
        confirmed: false,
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
    const maOverlay = maBreakoutContext(maContext, direction);
    if (retestConfirmed) confirmations.push('retest_confirmed');
    confirmations.push(...maOverlay.confirmations);
    warnings.push(...maOverlay.warnings);
    if (volumeOk) confirmations.push('volume_above_average');
    else warnings.push('BREAKOUT_WITHOUT_VOLUME');
    if (!strongBody) warnings.push('WEAK_BREAKOUT_CANDLE');

    const entry = current.close;
    const stopLoss = direction === 'LONG' ? level - Math.max(atr * 0.55, margin) : level + Math.max(atr * 0.55, margin);
    const directionalTarget = direction === 'LONG'
      ? nextLevel(input.levels, 'resistance', entry, 1)
      : nextLevel(input.levels, 'support', entry, -1);
    const hasStructuralTarget = isFiniteNumber(directionalTarget);
    const tp1 = directionalTarget ?? (
      direction === 'LONG'
        ? entry + Math.abs(entry - stopLoss) * 1.5
        : entry - Math.abs(entry - stopLoss) * 1.5
    );
    const takeProfit = [tp1];
    const rr = riskReward(direction, entry, stopLoss, takeProfit);
    if (!hasStructuralTarget) warnings.push('MATHEMATICAL_TARGET_ONLY');
    if (retestConfirmed && !validDirectionalPlan(direction, entry, stopLoss, takeProfit)) blockers.push('INVALID_DIRECTIONAL_PLAN');
    if (retestConfirmed && rr !== null && rr < this.options.minRiskReward) blockers.push('RR_BELOW_MINIMUM');

    const status = blockers.length
      ? 'BLOCKED'
      : !retestConfirmed
        ? 'SETUP'
        : volumeOk && strongBody && rr >= 1.4 && hasStructuralTarget
          ? 'EXECUTABLE'
          : 'ENTRY';

    return this.output(input, {
      radarMode: retestConfirmed ? 'CONFIRMED' : 'CONFIRMATION_PENDING',
      status: !retestConfirmed ? 'SETUP' : status,
      direction,
      confirmed: retestConfirmed,
      confidence: Math.min(92, 48 + (retestConfirmed ? 20 : 0) + (volumeOk ? 14 : 0) + (strongBody ? 8 : 0) + Math.min(10, Math.round((rr || 0) * 4))),
      phase: retestConfirmed ? 'retest' : 'breakout',
      pattern: 'breakout_retest',
      currentPrice: entry,
      triggerPrice: level,
      confirmationPlan: {
        triggerPrice: level,
        triggerType: retestConfirmed ? 'RETEST_CONFIRMED' : 'WAIT_RETEST',
        confirmationText: retestConfirmed
          ? 'Rompimento e reteste confirmados por candles fechados.'
          : direction === 'LONG'
            ? `Aguardar reteste da resistencia rompida em ${level} virando suporte, com candle fechado e volume.`
            : `Aguardar reteste do suporte perdido em ${level} virando resistencia, com candle fechado e volume.`,
        retestRequired: !retestConfirmed,
        volumeRequired: true
      },
      earlyEntryPlan: {
        allowed: !retestConfirmed,
        risk: !retestConfirmed ? 'HIGH' : 'LOW',
        warning: !retestConfirmed ? 'Rompimento sem reteste pode virar falso rompimento.' : '',
        suggestedBehavior: !retestConfirmed ? 'Preferir aguardar reteste; antecipar apenas com tamanho reduzido.' : 'Usar apenas se o plano de risco continuar valido.'
      },
      entryZone: makeEntryZone(entry, atr),
      stopLoss,
      takeProfit,
      invalidationPrice: stopLoss,
      invalidationPlan: {
        invalidationPrice: stopLoss,
        invalidationText: direction === 'LONG'
          ? `Invalida se perder e fechar abaixo de ${stopLoss}.`
          : `Invalida se recuperar e fechar acima de ${stopLoss}.`
      },
      riskReward: rr,
      missingConfirmations: retestConfirmed ? [] : ['RETEST', ...(volumeOk ? [] : ['VOLUME'])],
      confirmations,
      blockers,
      warnings,
      reason: !retestConfirmed
        ? 'Rompimento confirmado por candle fechado; aguardando reteste antes de liberar entrada operacional.'
        : blockers.length
          ? `Rompimento bloqueado: ${blockers.join(', ')}.`
          : 'Rompimento com reteste e plano tecnico validos.',
      sendToRadar: true,
      sendToAutoSignals: retestConfirmed && status === 'EXECUTABLE' && blockers.length === 0 && hasStructuralTarget,
      sendToNexus: retestConfirmed && ['ENTRY', 'EXECUTABLE'].includes(status),
      radarOnly: !retestConfirmed,
      executionCandidate: status === 'EXECUTABLE' && hasStructuralTarget,
      rawEvidence: { level, margin, atr, avgVolume: avgVol, lastVolume: current.volume, retestConfirmed, hasStructuralTarget, maContext: maEvidence(maContext) }
    });
  }

  buildPreBreakoutWatch(input, { direction, level, atr, distancePct }) {
    return this.output(input, {
      radarMode: 'PRE_MOVEMENT',
      status: 'PRE_MOVEMENT',
      direction,
      confirmed: false,
      confidence: Math.max(48, Math.min(68, Math.round(68 - distancePct * 1800))),
      phase: 'pre_breakout',
      pattern: 'breakout_retest',
      currentPrice: input.candles[input.candles.length - 1]?.close ?? null,
      triggerPrice: level,
      confirmationPlan: {
        triggerPrice: level,
        triggerType: 'CLOSED_BREAKOUT',
        confirmationText: direction === 'LONG'
          ? `Confirmar se fechar acima de ${level}, depois respeitar reteste como suporte.`
          : `Confirmar se fechar abaixo de ${level}, depois respeitar reteste como resistencia.`,
        retestRequired: true,
        volumeRequired: true
      },
      earlyEntryPlan: {
        allowed: true,
        risk: 'HIGH',
        warning: 'Ainda e pre-rompimento; entrada antecipada pode pegar falso rompimento.',
        suggestedBehavior: 'Acompanhar no Radar; se antecipar, usar tamanho reduzido e aceitar invalidacao rapida.'
      },
      entryZone: null,
      stopLoss: null,
      takeProfit: [],
      invalidationPrice: direction === 'LONG' ? level - Math.max(atr, level * 0.006) : level + Math.max(atr, level * 0.006),
      invalidationPlan: {
        invalidationPrice: direction === 'LONG' ? level - Math.max(atr, level * 0.006) : level + Math.max(atr, level * 0.006),
        invalidationText: direction === 'LONG'
          ? 'Falha se rejeitar a resistencia e perder a base curta antes do rompimento.'
          : 'Falha se recuperar acima do suporte monitorado antes da perda.'
      },
      riskReward: null,
      missingConfirmations: ['CLOSED_BREAKOUT', 'RETEST', 'VOLUME', 'RISK_PLAN'],
      confirmations: direction === 'LONG' ? ['price_compressing_below_resistance'] : ['price_compressing_above_support'],
      blockers: [],
      warnings: ['WAIT_CLOSED_BREAKOUT', 'WAIT_RETEST_BEFORE_ENTRY'],
      reason: direction === 'LONG'
        ? 'Preco aproximando resistencia relevante; Radar observa possivel rompimento antes da confirmacao.'
        : 'Preco aproximando suporte relevante; Radar observa possivel perda antes da confirmacao.',
      sendToRadar: true,
      sendToAutoSignals: false,
      sendToNexus: false,
      radarOnly: true,
      executionCandidate: false,
      rawEvidence: { level, atr, distancePct, maContext: maEvidence(getMAContext(input)) }
    });
  }

  buildFalseBreakoutWatch(input, { direction, level, atr, margin, maContext = getMAContext(input) }) {
    const candle = last(input.candles);
    return this.output(input, {
      radarMode: 'CONFIRMATION_PENDING',
      status: 'WAIT_CONFIRMATION',
      direction,
      confirmed: false,
      confidence: 62,
      phase: 'false_breakout',
      pattern: 'breakout_retest',
      currentPrice: candle?.close ?? null,
      triggerPrice: level,
      confirmationPlan: {
        triggerPrice: level,
        triggerType: 'FALSE_BREAKOUT_RECLAIM',
        confirmationText: direction === 'SHORT'
          ? `Rompimento acima de ${level} falhou; confirmar short apenas se rejeitar novo teste e perder a minima da rejeicao.`
          : `Perda abaixo de ${level} falhou; confirmar long apenas se defender novo teste e romper a maxima da recuperacao.`,
        retestRequired: true,
        volumeRequired: true
      },
      earlyEntryPlan: {
        allowed: false,
        risk: 'HIGH',
        warning: 'Rompimento falso detectado, mas ainda precisa reclaim/reteste claro.',
        suggestedBehavior: 'Mostrar no Radar como alerta; nao enviar para sinais automaticos.'
      },
      invalidationPlan: {
        invalidationPrice: direction === 'SHORT' ? level + Math.max(atr * 0.5, margin) : level - Math.max(atr * 0.5, margin),
        invalidationText: direction === 'SHORT'
          ? 'Invalida se recuperar e sustentar acima do topo rompido.'
          : 'Invalida se perder e sustentar abaixo do fundo rompido.'
      },
      missingConfirmations: ['RECLAIM_RETEST', 'VOLUME', 'RISK_PLAN'],
      confirmations: ['breakout_failed_returned_inside'],
      blockers: [],
      warnings: ['FALSE_BREAKOUT_RISK', ...maBreakoutContext(maContext, direction).warnings],
      reason: 'Rompimento voltou para dentro da estrutura; tratar como alerta de falso rompimento, nao entrada confirmada.',
      sendToRadar: true,
      sendToAutoSignals: false,
      executionCandidate: false,
      rawEvidence: { level, atr, margin, maContext: maEvidence(maContext) }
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

function detectFalseBreakout({ recent, resistance, support, margin }) {
  const prev = recent[recent.length - 2];
  const current = recent[recent.length - 1];
  const resistanceLevel = Number(resistance);
  const supportLevel = Number(support);
  if (prev && current && isFiniteNumber(resistanceLevel) && prev.close > resistanceLevel + margin && current.close < resistanceLevel) {
    return { direction: 'SHORT', level: resistanceLevel };
  }
  if (prev && current && isFiniteNumber(supportLevel) && prev.close < supportLevel - margin && current.close > supportLevel) {
    return { direction: 'LONG', level: supportLevel };
  }
  return null;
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
