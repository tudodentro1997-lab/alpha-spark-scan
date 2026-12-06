/**
 * Directional Decision Engine
 *
 * Converts the SMC/indicator stages into explicit LONG, SHORT or NO_TRADE
 * decisions. The goal is to avoid a single generic score deciding direction.
 */

import { distanceToZonePct } from './zoneEngine.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round = (value, digits = 1) => Number(Number(value || 0).toFixed(digits));

// ── Family caps para evitar inflação de score por colinearidade ──
const FAMILY_CAPS = {
  structure: 30,    // structure_bullish + choch + bos + pullback
  location: 16,     // discount/premium + OB + FVG + VWAP
  flow: 18,         // institutional flow + volume spike + order flow
  momentum: 18,     // ADX + pattern + divergence + MTF
  htf: 18,          // 4h + 1d alignment
};

function addScore(state, side, points, reason) {
  if (!Number.isFinite(points) || points === 0) return;
  const key = side === 'SHORT' ? 'shortScore' : 'longScore';
  state[key] += points;
  state.reasons.push({ side, points: round(points, 2), reason });
}

function nearestDistancePct(levels, price, selector) {
  if (!Array.isArray(levels) || !Number.isFinite(price) || price <= 0) return null;
  const filtered = levels.filter(selector);
  if (!filtered.length) return null;
  return Math.min(...filtered.map(level => Math.abs(level - price) / price));
}

function getBestPattern(patterns = []) {
  return Array.isArray(patterns) && patterns.length ? patterns[0] : null;
}

function getDirectionalPatternSide(pattern) {
  if (!pattern || (pattern.direction !== 'LONG' && pattern.direction !== 'SHORT')) return null;
  return pattern.direction;
}

function inferSetupType({ candidate, stages, scoreObj, state }) {
  const stage1 = stages?.stage1 || {};
  const phase = stage1.phase || null;
  const adx = stages?.adx?.value ?? stages?.adx?.adx ?? 0;
  const bestPattern = getBestPattern(stages?.stage5?.tradablePatterns || []);
  const patternSide = getDirectionalPatternSide(bestPattern);
  const divergenceType = stages?.stage6?.divergenceType || 'none';
  const htf4h = stages?.stage1_4h?.trend || stages?.htfBias?.trend4h || null;
  const htfAligned = candidate === 'LONG'
    ? htf4h === 'bullish'
    : candidate === 'SHORT'
      ? htf4h === 'bearish'
      : false;

  if (scoreObj?.hardBlockers?.includes('HARD_CHOP_REGIME')) return 'CHOP';
  if (state.liveMomentumSide === candidate) return 'CONTINUATION';
  if (stage1.regime === 'range' || stage1.isRange || stage1.trend === 'ranging') return adx > 0 && adx < 20 ? 'CHOP' : 'RANGE';
  if (stage1.bos && adx > 0 && adx < 20) return 'FAKEOUT_RISK';
  if (phase === 'reversal_warning' || stage1.isReversalWarning) return 'REVERSAL';
  if (phase === 'pullback' || stage1.isPullback) return 'PULLBACK';

  const patternIsReversal = bestPattern?.type === 'reversal' && patternSide === candidate;
  const divergenceAligned = (candidate === 'LONG' && divergenceType === 'bullish')
    || (candidate === 'SHORT' && divergenceType === 'bearish');
  if (stage1.choch || patternIsReversal || divergenceAligned) return 'REVERSAL';

  const zonePullback = candidate === 'LONG'
    ? state.nearBullishOB || state.positionInDiscount
    : state.nearBearishOB || state.positionInPremium;
  if (htfAligned && zonePullback && !stage1.bos) return 'PULLBACK';

  if (stage1.bos) return 'CONTINUATION';
  if (state.squeeze) return 'COMPRESSION';
  return candidate ? 'CONTINUATION' : 'NO_TRADE';
}

function hasLiveDirectionalMomentum(klines = [], candidate = null) {
  if (candidate !== 'LONG' && candidate !== 'SHORT') return false;
  if (!Array.isArray(klines) || klines.length < 30) return false;
  const candles = klines.filter(k => [k.open, k.high, k.low, k.close].every(value => Number.isFinite(Number(value))));
  if (candles.length < 30) return false;
  const last = candles[candles.length - 1];
  const last24 = candles.slice(-24);
  const last12 = candles.slice(-12);
  const last6 = candles.slice(-6);
  const current = Number(last.close);
  const close24 = Number(last24[0]?.close || 0);
  const close12 = Number(last12[0]?.close || 0);
  const close6 = Number(last6[0]?.close || 0);
  if (!(current > 0) || !(close24 > 0) || !(close12 > 0) || !(close6 > 0)) return false;

  const change24 = ((current - close24) / close24) * 100;
  const change12 = ((current - close12) / close12) * 100;
  const change6 = ((current - close6) / close6) * 100;
  const directionOk = candidate === 'LONG'
    ? change24 >= 8 && change12 >= 2.5 && change6 >= -1.2
    : change24 <= -8 && change12 <= -2.5 && change6 <= 1.2;
  if (!directionOk) return false;

  const recent20 = candles.slice(-20);
  const avgVol20 = recent20.reduce((sum, k) => sum + Number(k.volume || 0), 0) / recent20.length;
  const avgVol6 = last6.reduce((sum, k) => sum + Number(k.volume || 0), 0) / last6.length;
  const oppositeCandles = last6.filter(k => candidate === 'LONG'
    ? Number(k.close) < Number(k.open)
    : Number(k.close) > Number(k.open)
  ).length;
  const oneCandleChase = Math.abs(change6) > Math.max(9, Math.abs(change24) * 0.72);

  return avgVol20 > 0 && avgVol6 >= avgVol20 * 0.7 && oppositeCandles <= 3 && !oneCandleChase;
}

function addDirectionalStructureScores(state, stages, scoreObj, caps = FAMILY_CAPS, multipliers = null) {
  const stage1 = stages?.stage1 || {};
  const raw = Number(scoreObj?.rawScore || 0);
  const trend = stage1.trend || 'ranging';
  let familyLong = 0, familyShort = 0;
  const cap = caps?.structure ?? FAMILY_CAPS.structure;

  if (trend === 'bullish') {
    familyLong += 18; // structure base
    familyLong += Math.min(raw * 1.5, 12); // base score support (was raw * 4, now capped)
  } else if (trend === 'bearish') {
    familyShort += 18;
    familyShort += Math.min(raw * 1.5, 12);
  }

  if (stage1.choch && trend === 'bullish') familyLong += 12;
  if (stage1.choch && trend === 'bearish') familyShort += 12;
  if (stage1.bos && trend === 'bullish') familyLong += 8;
  if (stage1.bos && trend === 'bearish') familyShort += 8;
  if (stage1.phase === 'pullback' && trend === 'bullish') familyLong += 5;
  if (stage1.phase === 'pullback' && trend === 'bearish') familyShort += 5;

  if (multipliers && typeof multipliers.structure === 'number') {
    familyLong *= multipliers.structure;
    familyShort *= multipliers.structure;
  }

  // Apply family cap to prevent structure from dominating the score
  if (familyLong > 0) addScore(state, 'LONG', Math.min(familyLong, cap), 'structure_family');
  if (familyShort > 0) addScore(state, 'SHORT', Math.min(familyShort, cap), 'structure_family');
}

function addLocationScores(state, stages, klines, vwapAnalysis = null, caps = FAMILY_CAPS, multipliers = null) {
  const stage1 = stages?.stage1 || {};
  const price = klines?.[klines.length - 1]?.close || 0;
  const atr = Number(stages?.atr || 0);
  const position = Number(stage1.positionInZone);
  state.positionInDiscount = Number.isFinite(position) && position < 0.4;
  state.positionInPremium = Number.isFinite(position) && position > 0.6;
  let familyLong = 0, familyShort = 0;
  const cap = caps?.location ?? FAMILY_CAPS.location;

  if (state.positionInDiscount) familyLong += 6;
  if (state.positionInPremium) familyShort += 6;

  const zoneMap = stages?.zoneMap || null;
  if (zoneMap && price > 0) {
    const zoneBufferPct = Math.max(0.004, Math.min(0.018, ((atr || price * 0.01) * 0.75) / price));
    const nearSupport = (zoneMap.supports || []).some(zone => (distanceToZonePct(price, zone) ?? Infinity) <= zoneBufferPct);
    const nearResistance = (zoneMap.resistances || []).some(zone => (distanceToZonePct(price, zone) ?? Infinity) <= zoneBufferPct);
    if (nearSupport) {
      state.nearBullishOB = true;
      familyLong += 7;
    }
    if (nearResistance) {
      state.nearBearishOB = true;
      familyShort += 7;
    }
  }

  const orderBlocks = stages?.stage3?.orderBlocks || [];
  const zoneBuffer = Math.max((atr || 0) * 0.75, price * 0.004);
  for (const ob of orderBlocks) {
    if (!Number.isFinite(ob?.midpoint) || !Number.isFinite(price) || price <= 0) continue;
    const near = Math.abs(price - ob.midpoint) <= zoneBuffer;
    if (near && ob.type === 'bullish') {
      state.nearBullishOB = true;
      familyLong += 7;
    }
    if (near && ob.type === 'bearish') {
      state.nearBearishOB = true;
      familyShort += 7;
    }
  }

  const fvgs = stages?.stage3?.fairValueGaps || [];
  if (fvgs.some(fvg => fvg.type === 'bullish')) familyLong += 3;
  if (fvgs.some(fvg => fvg.type === 'bearish')) familyShort += 3;

  if (vwapAnalysis?.scoreBonus > 0 && vwapAnalysis.bias === 'bullish') familyLong += 4;
  if (vwapAnalysis?.scoreBonus > 0 && vwapAnalysis.bias === 'bearish') familyShort += 4;
  if (vwapAnalysis?.scoreBonus < 0 && vwapAnalysis.bias === 'bullish') familyLong += Math.max(vwapAnalysis.scoreBonus * 2, -4);
  if (vwapAnalysis?.scoreBonus < 0 && vwapAnalysis.bias === 'bearish') familyShort += Math.max(vwapAnalysis.scoreBonus * 2, -4);

  if (multipliers && typeof multipliers.location === 'number') {
    familyLong *= multipliers.location;
    familyShort *= multipliers.location;
  }

  // Apply family cap
  if (familyLong > 0) addScore(state, 'LONG', Math.min(familyLong, cap), 'location_family');
  if (familyShort > 0) addScore(state, 'SHORT', Math.min(familyShort, cap), 'location_family');
  if (familyLong < 0) addScore(state, 'LONG', familyLong, 'location_penalty');
  if (familyShort < 0) addScore(state, 'SHORT', familyShort, 'location_penalty');
}

function addFlowScores(state, stages, caps = FAMILY_CAPS, multipliers = null) {
  let familyLong = 0, familyShort = 0;
  const cap = caps?.flow ?? FAMILY_CAPS.flow;

  const longFlow = Number(stages?.institutionalFlow?.score || 0);
  const shortFlow = Number(stages?.institutionalFlowShort?.score || 0);
  if (longFlow > 0) familyLong += clamp(longFlow, 0, 10) * 1.0;
  if (shortFlow > 0) familyShort += clamp(shortFlow, 0, 10) * 1.0;

  const stage4 = stages?.stage4 || {};
  const trend = stages?.stage1?.trend;
  if (stage4.volumeSpike || stage4.oiConfirmation === 'OI_EXPANDING') {
    if (trend === 'bullish') familyLong += 5;
    if (trend === 'bearish') familyShort += 5;
  }

  const orderFlow = stages?.institutionalFlow?.orderFlow || stages?.orderFlow;
  if (orderFlow?.available) {
    if (orderFlow.deltaRatio > 0.12) familyLong += 4;
    if (orderFlow.deltaRatio < -0.12) familyShort += 4;
  }

  if (multipliers && typeof multipliers.flow === 'number') {
    familyLong *= multipliers.flow;
    familyShort *= multipliers.flow;
  }

  if (familyLong > 0) addScore(state, 'LONG', Math.min(familyLong, cap), 'flow_family');
  if (familyShort > 0) addScore(state, 'SHORT', Math.min(familyShort, cap), 'flow_family');
}

function addMomentumScores(state, stages, mtf = null, klines = [], caps = FAMILY_CAPS, multipliers = null) {
  const stage1 = stages?.stage1 || {};
  const earlyMove = stages?.earlyMove || null;
  const movementLifecycle = stages?.movementLifecycle || null;
  let familyLong = 0, familyShort = 0;
  const cap = caps?.momentum ?? FAMILY_CAPS.momentum;

  const adx = stages?.adx?.value ?? stages?.adx?.adx ?? 0;
  if (adx >= 25 && stage1.trend === 'bullish') familyLong += 5;
  if (adx >= 25 && stage1.trend === 'bearish') familyShort += 5;

  const bestPattern = getBestPattern(stages?.stage5?.tradablePatterns || []);
  const patternSide = getDirectionalPatternSide(bestPattern);
  if (patternSide === 'LONG') familyLong += 8;
  if (patternSide === 'SHORT') familyShort += 8;

  // RSI divergence — NÃO contar aqui se já contado no institutional flow
  // Isso resolve a colinearidade: divergência só soma no momentum, RSI expansion só no flow
  const divergenceType = stages?.stage6?.divergenceType || 'none';
  if (divergenceType === 'bullish') familyLong += 6;
  if (divergenceType === 'bearish') familyShort += 6;

  if (Number.isFinite(Number(mtf?.longScore)) || Number.isFinite(Number(mtf?.shortScore))) {
    if (Number(mtf?.longScore || 0) >= 60) familyLong += 5;
    if (Number(mtf?.shortScore || 0) >= 60) familyShort += 5;
  } else if (mtf?.score >= 60) {
    if (stage1.trend === 'bullish') familyLong += 5;
    if (stage1.trend === 'bearish') familyShort += 5;
  }

  if (hasLiveDirectionalMomentum(klines, 'LONG')) {
    familyLong += 10;
    state.liveMomentumSide = 'LONG';
  }
  if (hasLiveDirectionalMomentum(klines, 'SHORT')) {
    familyShort += 10;
    state.liveMomentumSide = 'SHORT';
  }

  if (earlyMove?.available === true && earlyMove.score >= 55) {
    const earlyMovePoints = earlyMove.score >= 75 ? 10 : earlyMove.score >= 65 ? 8 : 5;
    if (earlyMove.direction === 'LONG') {
      familyLong += earlyMovePoints;
      state.earlyMoveSide = 'LONG';
      if (!state.liveMomentumSide && earlyMove.score >= 65) state.liveMomentumSide = 'LONG';
    }
    if (earlyMove.direction === 'SHORT') {
      familyShort += earlyMovePoints;
      state.earlyMoveSide = 'SHORT';
      if (!state.liveMomentumSide && earlyMove.score >= 65) state.liveMomentumSide = 'SHORT';
    }
  }

  if (movementLifecycle?.available === true) {
    const lifecycleSide = movementLifecycle.direction;
    const scores = movementLifecycle.scores || {};
    const lifecycleScore = Math.max(
      Number(scores.ignitionScore || 0),
      Number(scores.continuationEntryScore || 0),
      Number(scores.reversalFormationScore || 0)
    );
    const lifecyclePoints = lifecycleScore >= 78 ? 10 : lifecycleScore >= 66 ? 8 : lifecycleScore >= 55 ? 5 : 0;
    if (lifecyclePoints > 0 && lifecycleSide === 'LONG') {
      familyLong += lifecyclePoints;
      state.movementLifecycleSide = 'LONG';
      if (!state.liveMomentumSide && movementLifecycle.allowsScout === true) state.liveMomentumSide = 'LONG';
    }
    if (lifecyclePoints > 0 && lifecycleSide === 'SHORT') {
      familyShort += lifecyclePoints;
      state.movementLifecycleSide = 'SHORT';
      if (!state.liveMomentumSide && movementLifecycle.allowsScout === true) state.liveMomentumSide = 'SHORT';
    }
    state.movementLifecyclePhase = movementLifecycle.phase || null;
    state.movementLifecycleAllowsScout = movementLifecycle.allowsScout === true;
    state.movementLifecycleBlocksChase = movementLifecycle.blocksChase === true;
    state.movementLifecycleLateEntryRisk = Number(scores.lateEntryRisk || 0);
    state.movementLifecycleScore = lifecycleScore;
  }

  if (multipliers && typeof multipliers.momentum === 'number') {
    familyLong *= multipliers.momentum;
    familyShort *= multipliers.momentum;
  }

  if (familyLong > 0) addScore(state, 'LONG', Math.min(familyLong, cap), 'momentum_family');
  if (familyShort > 0) addScore(state, 'SHORT', Math.min(familyShort, cap), 'momentum_family');

  state.squeeze = stages?.squeeze?.isSqueeze === true || Boolean(stages?.scoreBreakdown?.some?.(item => item.reason === 'volatility_squeeze'));
}

function addHtfScores(state, stages, htfBias, caps = FAMILY_CAPS, multipliers = null) {
  const trend4h = stages?.stage1_4h?.trend || stages?.htfBias?.trend4h || htfBias?.stage1_4h?.trend;
  const trend1d = stages?.stage1_1d?.trend || stages?.htfBias?.trend1d || htfBias?.stage1_1d?.trend;
  let familyLong = 0, familyShort = 0;
  const cap = caps?.htf ?? FAMILY_CAPS.htf;

  if (trend4h === 'bullish') familyLong += 12;
  if (trend4h === 'bearish') familyShort += 12;
  if (trend1d === 'bullish') familyLong += 6;
  if (trend1d === 'bearish') familyShort += 6;

  if (multipliers && typeof multipliers.htf === 'number') {
    familyLong *= multipliers.htf;
    familyShort *= multipliers.htf;
  }

  if (familyLong > 0) addScore(state, 'LONG', Math.min(familyLong, cap), 'htf_family');
  if (familyShort > 0) addScore(state, 'SHORT', Math.min(familyShort, cap), 'htf_family');
}

function hasScoutableDirectionalContext({ candidate, stages, state, setupType, selectedScore, edgeDelta, liveMomentum }) {
  if (candidate !== 'LONG' && candidate !== 'SHORT') return false;
  if (!['CONTINUATION', 'PULLBACK', 'COMPRESSION'].includes(String(setupType || '').toUpperCase())) return false;

  const stage1 = stages?.stage1 || {};
  const trendAligned = candidate === 'LONG'
    ? stage1.trend === 'bullish'
    : stage1.trend === 'bearish';
  const earlyMoveAligned = state?.earlyMoveSide === candidate;
  const lifecycleAligned = state?.movementLifecycleSide === candidate;
  const hasContinuationStructure = Boolean(
    stage1.bos ||
    stage1.phase === 'pullback' ||
    stage1.isPullback ||
    liveMomentum ||
    earlyMoveAligned ||
    lifecycleAligned ||
    trendAligned
  );

  return hasContinuationStructure && selectedScore >= 38 && edgeDelta >= 5;
}

function buildBlockers({ candidate, stages, scoreObj, edgeDelta, selectedScore, klines = [], setupType, state }) {
  const blockers = [];
  const rawScore = Number(scoreObj?.rawScore || 0);
  const stage1 = stages?.stage1 || {};
  const adx = stages?.adx?.value ?? stages?.adx?.adx ?? 0;
  const liveMomentum = hasLiveDirectionalMomentum(klines, candidate);
  const movementLifecycle = stages?.movementLifecycle || {};
  const preMoveIntelligence = stages?.preMoveIntelligence || {};
  const lifecycleAligned = movementLifecycle?.direction === candidate;
  const lifecyclePhase = String(movementLifecycle?.phase || '').toUpperCase();
  const lifecycleLateRisk = Number(movementLifecycle?.scores?.lateEntryRisk || 0);
  const preMovePhase = String(preMoveIntelligence?.phase || '').toUpperCase();
  const preMoveAligned = !preMoveIntelligence?.directionBias ||
    preMoveIntelligence.directionBias === 'NEUTRAL' ||
    preMoveIntelligence.directionBias === candidate;
  const scoutableDirectionalContext = hasScoutableDirectionalContext({
    candidate,
    stages,
    state,
    setupType,
    selectedScore,
    edgeDelta,
    liveMomentum
  });

  const strongDirectionalScore = selectedScore >= 70 && edgeDelta >= 8;
  if (scoreObj?.hardBlockers?.includes('HARD_CHOP_REGIME')) blockers.push('HARD_CHOP_REGIME');
  if (rawScore < 5.0 && !scoutableDirectionalContext && !strongDirectionalScore) blockers.push('SCORE_BELOW_DIRECTIONAL_MINIMUM');
  if ((stage1.regime === 'range' || stage1.isRange || stage1.trend === 'ranging') && !liveMomentum) {
    blockers.push(rawScore >= 7.5 ? 'RANGE_PREMOVEMENT_NO_EXECUTION' : 'RANGING_STRUCTURE');
  }
  if (
    lifecycleAligned &&
    movementLifecycle?.blocksChase === true &&
    ['CONTINUATION', 'PULLBACK', 'COMPRESSION', 'BREAKOUT'].includes(String(setupType || '').toUpperCase()) &&
    (lifecycleLateRisk >= 76 || /EXTENDED|EXHAUSTION/.test(lifecyclePhase))
  ) {
    blockers.push('MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK');
  }
  if (preMoveAligned && preMovePhase === 'PRE_EXPLOSION') blockers.push('PRE_EXPLOSION_WAIT_TRIGGER');
  if (preMoveAligned && preMovePhase === 'IGNITION' && lifecycleLateRisk >= 56) blockers.push('IGNITION_LATE_RISK_WAIT_PULLBACK');
  if (preMoveAligned && preMovePhase === 'EXHAUSTION') blockers.push('BLOCK_CHASE_EXHAUSTION');
  if (preMoveAligned && preMovePhase === 'REVERSAL_FORMING') blockers.push('REVERSAL_FORMING_WAIT_CONFIRMATION');
  if (preMovePhase === 'DEAD_RANGE') blockers.push('DEAD_RANGE_NO_EDGE');
  if (stage1.bos && adx > 0 && adx < 18) blockers.push('BOS_IN_LOW_ADX_FAKEOUT_RISK');
  if (!candidate) blockers.push('NO_DIRECTIONAL_CANDIDATE');
  const minDirectionalScore = scoutableDirectionalContext ? 38 : 45;
  const minEdgeDelta = scoutableDirectionalContext ? 5 : 8;
  if (selectedScore < minDirectionalScore) blockers.push('DIRECTIONAL_SCORE_TOO_LOW');
  if (edgeDelta < minEdgeDelta) blockers.push('DIRECTIONAL_EDGE_TOO_SMALL');

  return [...new Set(blockers)];
}

export function buildDirectionalDecision({
  stages = {},
  klines = [],
  scoreObj = {},
  htfBias = null,
  mtf = null,
  vwapAnalysis = null,
  adaptiveWeights = null
} = {}) {
  const state = {
    longScore: 0,
    shortScore: 0,
    reasons: [],
    nearBullishOB: false,
    nearBearishOB: false,
    positionInDiscount: false,
    positionInPremium: false,
    squeeze: false,
    liveMomentumSide: null,
    earlyMoveSide: null,
    movementLifecycleSide: null,
    movementLifecyclePhase: null,
    movementLifecycleAllowsScout: false,
    movementLifecycleBlocksChase: false,
    movementLifecycleLateEntryRisk: 0,
    movementLifecycleScore: 0
  };

  const caps = {
    structure: adaptiveWeights?.familyCaps?.structure ?? FAMILY_CAPS.structure,
    location: adaptiveWeights?.familyCaps?.location ?? FAMILY_CAPS.location,
    flow: adaptiveWeights?.familyCaps?.flow ?? FAMILY_CAPS.flow,
    momentum: adaptiveWeights?.familyCaps?.momentum ?? FAMILY_CAPS.momentum,
    htf: adaptiveWeights?.familyCaps?.htf ?? FAMILY_CAPS.htf,
  };

  const multipliers = {
    structure: adaptiveWeights?.familyMultipliers?.structure ?? 1.0,
    location: adaptiveWeights?.familyMultipliers?.location ?? 1.0,
    flow: adaptiveWeights?.familyMultipliers?.flow ?? 1.0,
    momentum: adaptiveWeights?.familyMultipliers?.momentum ?? 1.0,
    htf: adaptiveWeights?.familyMultipliers?.htf ?? 1.0,
  };

  addDirectionalStructureScores(state, stages, scoreObj, caps, multipliers);
  addHtfScores(state, stages, htfBias, caps, multipliers);
  addLocationScores(state, stages, klines, vwapAnalysis, caps, multipliers);
  addFlowScores(state, stages, caps, multipliers);
  addMomentumScores(state, stages, mtf, klines, caps, multipliers);

  state.longScore = clamp(state.longScore, 0, 100);
  state.shortScore = clamp(state.shortScore, 0, 100);

  const candidate = state.longScore > state.shortScore
    ? 'LONG'
    : state.shortScore > state.longScore
      ? 'SHORT'
      : null;
  const selectedScore = candidate === 'LONG' ? state.longScore : candidate === 'SHORT' ? state.shortScore : 0;
  const opposingScore = candidate === 'LONG' ? state.shortScore : candidate === 'SHORT' ? state.longScore : 0;
  const edgeDelta = Math.abs(state.longScore - state.shortScore);
  const setupType = inferSetupType({ candidate, stages, scoreObj, state });
  const blockers = buildBlockers({ candidate, stages, scoreObj, edgeDelta, selectedScore, klines, setupType, state });
  const signal = blockers.length ? 'NO_TRADE' : candidate;
  const primaryReason = blockers[0] || `${setupType}_${candidate}`;

  return {
    version: 'decision-v1',
    signal,
    preferredDirection: candidate,
    longScore: round(state.longScore),
    shortScore: round(state.shortScore),
    selectedScore: round(selectedScore),
    opposingScore: round(opposingScore),
    edgeDelta: round(edgeDelta),
    setupType,
    blockers,
    primaryReason,
    reasons: state.reasons
      .sort((a, b) => Math.abs(b.points) - Math.abs(a.points))
      .slice(0, 16),
    diagnostics: {
      trend: stages?.stage1?.trend || 'ranging',
      phase: stages?.stage1?.phase || null,
      protectedHigh: stages?.stage1?.protectedHigh ?? null,
      protectedLow: stages?.stage1?.protectedLow ?? null,
      adx: stages?.adx?.value ?? stages?.adx?.adx ?? 0,
      nearBullishOB: state.nearBullishOB,
      nearBearishOB: state.nearBearishOB,
      primarySupport: stages?.zoneMap?.primarySupport?.midpoint ?? null,
      primaryResistance: stages?.zoneMap?.primaryResistance?.midpoint ?? null,
      positionInDiscount: state.positionInDiscount,
      positionInPremium: state.positionInPremium,
      lowRawScoreScoutable: Number(scoreObj?.rawScore || 0) < 5.0 && blockers.length === 0 && ['CONTINUATION', 'PULLBACK', 'COMPRESSION'].includes(setupType),
      nearestLongLiquidityPct: nearestDistancePct(stages?.stage2?.internal?.highs, klines?.at?.(-1)?.close, p => p > klines?.at?.(-1)?.close),
      nearestShortLiquidityPct: nearestDistancePct(stages?.stage2?.internal?.lows, klines?.at?.(-1)?.close, p => p < klines?.at?.(-1)?.close),
      earlyMove: stages?.earlyMove ? {
        available: stages.earlyMove.available === true,
        direction: stages.earlyMove.direction,
        score: stages.earlyMove.score,
        phase: stages.earlyMove.phase
      } : null,
      movementLifecycle: stages?.movementLifecycle ? {
        available: stages.movementLifecycle.available === true,
        direction: stages.movementLifecycle.direction,
        phase: stages.movementLifecycle.phase,
        scores: stages.movementLifecycle.scores,
        allowsScout: stages.movementLifecycle.allowsScout === true,
        blocksChase: stages.movementLifecycle.blocksChase === true,
        nextTrigger: stages.movementLifecycle.nextTrigger || null
      } : null
    }
  };
}
