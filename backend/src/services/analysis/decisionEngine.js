/**
 * Directional Decision Engine
 *
 * Converts the SMC/indicator stages into explicit LONG, SHORT or NO_TRADE
 * decisions. The goal is to avoid a single generic score deciding direction.
 */

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round = (value, digits = 1) => Number(Number(value || 0).toFixed(digits));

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
  const bestPattern = getBestPattern(stages?.stage5?.patterns || []);
  const patternSide = getDirectionalPatternSide(bestPattern);
  const divergenceType = stages?.stage6?.divergenceType || 'none';
  const htf4h = stages?.stage1_4h?.trend || stages?.htfBias?.trend4h || null;
  const htfAligned = candidate === 'LONG'
    ? htf4h === 'bullish'
    : candidate === 'SHORT'
      ? htf4h === 'bearish'
      : false;

  if (scoreObj?.hardBlockers?.includes('HARD_CHOP_REGIME')) return 'CHOP';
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

function addDirectionalStructureScores(state, stages, scoreObj) {
  const stage1 = stages?.stage1 || {};
  const raw = Number(scoreObj?.rawScore || 0);
  const trend = stage1.trend || 'ranging';

  if (trend === 'bullish') {
    addScore(state, 'LONG', 22, 'structure_bullish');
    addScore(state, 'LONG', raw * 4, 'base_score_supports_bullish_structure');
  } else if (trend === 'bearish') {
    addScore(state, 'SHORT', 22, 'structure_bearish');
    addScore(state, 'SHORT', raw * 4, 'base_score_supports_bearish_structure');
  }

  if (stage1.choch && trend === 'bullish') addScore(state, 'LONG', 18, 'bullish_choch');
  if (stage1.choch && trend === 'bearish') addScore(state, 'SHORT', 18, 'bearish_choch');
  if (stage1.bos && trend === 'bullish') addScore(state, 'LONG', 10, 'bullish_bos_continuation');
  if (stage1.bos && trend === 'bearish') addScore(state, 'SHORT', 10, 'bearish_bos_continuation');
  if (stage1.phase === 'pullback' && trend === 'bullish') addScore(state, 'LONG', 6, 'bullish_pullback_protected_low_intact');
  if (stage1.phase === 'pullback' && trend === 'bearish') addScore(state, 'SHORT', 6, 'bearish_pullback_protected_high_intact');
}

function addLocationScores(state, stages, klines, vwapAnalysis = null) {
  const stage1 = stages?.stage1 || {};
  const price = klines?.[klines.length - 1]?.close || 0;
  const atr = Number(stages?.atr || 0);
  const position = Number(stage1.positionInZone);
  state.positionInDiscount = Number.isFinite(position) && position < 0.4;
  state.positionInPremium = Number.isFinite(position) && position > 0.6;

  if (state.positionInDiscount) addScore(state, 'LONG', 8, 'discount_location');
  if (state.positionInPremium) addScore(state, 'SHORT', 8, 'premium_location');

  const orderBlocks = stages?.stage3?.orderBlocks || [];
  const zoneBuffer = Math.max((atr || 0) * 0.75, price * 0.004);
  for (const ob of orderBlocks) {
    if (!Number.isFinite(ob?.midpoint) || !Number.isFinite(price) || price <= 0) continue;
    const near = Math.abs(price - ob.midpoint) <= zoneBuffer;
    if (near && ob.type === 'bullish') {
      state.nearBullishOB = true;
      addScore(state, 'LONG', 8, 'near_bullish_order_block');
    }
    if (near && ob.type === 'bearish') {
      state.nearBearishOB = true;
      addScore(state, 'SHORT', 8, 'near_bearish_order_block');
    }
  }

  const fvgs = stages?.stage3?.fairValueGaps || [];
  if (fvgs.some(fvg => fvg.type === 'bullish')) addScore(state, 'LONG', 3, 'bullish_fvg_context');
  if (fvgs.some(fvg => fvg.type === 'bearish')) addScore(state, 'SHORT', 3, 'bearish_fvg_context');

  if (vwapAnalysis?.scoreBonus > 0 && vwapAnalysis.bias === 'bullish') addScore(state, 'LONG', 5, 'vwap_bullish_support');
  if (vwapAnalysis?.scoreBonus > 0 && vwapAnalysis.bias === 'bearish') addScore(state, 'SHORT', 5, 'vwap_bearish_resistance');
  if (vwapAnalysis?.scoreBonus < 0 && vwapAnalysis.bias === 'bullish') addScore(state, 'LONG', vwapAnalysis.scoreBonus * 2, 'vwap_long_overextension_penalty');
  if (vwapAnalysis?.scoreBonus < 0 && vwapAnalysis.bias === 'bearish') addScore(state, 'SHORT', vwapAnalysis.scoreBonus * 2, 'vwap_short_overextension_penalty');
}

function addFlowScores(state, stages) {
  const longFlow = Number(stages?.institutionalFlow?.score || 0);
  const shortFlow = Number(stages?.institutionalFlowShort?.score || 0);
  if (longFlow > 0) addScore(state, 'LONG', clamp(longFlow, 0, 10) * 1.4, 'long_institutional_flow');
  if (shortFlow > 0) addScore(state, 'SHORT', clamp(shortFlow, 0, 10) * 1.4, 'short_institutional_flow');

  const stage4 = stages?.stage4 || {};
  const trend = stages?.stage1?.trend;
  if (stage4.volumeSpike || stage4.oiConfirmation === 'OI_EXPANDING') {
    if (trend === 'bullish') addScore(state, 'LONG', 6, 'flow_confirms_bullish_structure');
    if (trend === 'bearish') addScore(state, 'SHORT', 6, 'flow_confirms_bearish_structure');
  }

  const orderFlow = stages?.institutionalFlow?.orderFlow || stages?.orderFlow;
  if (orderFlow?.available) {
    if (orderFlow.deltaRatio > 0.12) addScore(state, 'LONG', 5, 'real_aggressor_flow_buying');
    if (orderFlow.deltaRatio < -0.12) addScore(state, 'SHORT', 5, 'real_aggressor_flow_selling');
  }
}

function addMomentumScores(state, stages, mtf = null) {
  const stage1 = stages?.stage1 || {};
  const adx = stages?.adx?.value ?? stages?.adx?.adx ?? 0;
  if (adx >= 25 && stage1.trend === 'bullish') addScore(state, 'LONG', 6, 'strong_adx_bullish');
  if (adx >= 25 && stage1.trend === 'bearish') addScore(state, 'SHORT', 6, 'strong_adx_bearish');

  const bestPattern = getBestPattern(stages?.stage5?.patterns || []);
  const patternSide = getDirectionalPatternSide(bestPattern);
  if (patternSide) {
    addScore(state, patternSide, bestPattern.confirmed ? 10 : 5, `pattern_${bestPattern.name || patternSide}`);
  }

  const divergenceType = stages?.stage6?.divergenceType || 'none';
  if (divergenceType === 'bullish') addScore(state, 'LONG', 8, 'bullish_divergence');
  if (divergenceType === 'bearish') addScore(state, 'SHORT', 8, 'bearish_divergence');

  if (mtf?.score >= 60) {
    if (stage1.trend === 'bullish') addScore(state, 'LONG', 6, 'mtf_reversal_confluence_bullish');
    if (stage1.trend === 'bearish') addScore(state, 'SHORT', 6, 'mtf_reversal_confluence_bearish');
  }

  state.squeeze = stages?.squeeze?.isSqueeze === true || Boolean(stages?.scoreBreakdown?.some?.(item => item.reason === 'volatility_squeeze'));
}

function addHtfScores(state, stages, htfBias) {
  const trend4h = stages?.stage1_4h?.trend || stages?.htfBias?.trend4h || htfBias?.stage1_4h?.trend;
  const trend1d = stages?.stage1_1d?.trend || stages?.htfBias?.trend1d || htfBias?.stage1_1d?.trend;

  if (trend4h === 'bullish') addScore(state, 'LONG', 14, 'htf_4h_bullish');
  if (trend4h === 'bearish') addScore(state, 'SHORT', 14, 'htf_4h_bearish');
  if (trend1d === 'bullish') addScore(state, 'LONG', 6, 'htf_1d_bullish');
  if (trend1d === 'bearish') addScore(state, 'SHORT', 6, 'htf_1d_bearish');
}

function buildBlockers({ candidate, stages, scoreObj, edgeDelta, selectedScore }) {
  const blockers = [];
  const rawScore = Number(scoreObj?.rawScore || 0);
  const stage1 = stages?.stage1 || {};
  const adx = stages?.adx?.value ?? stages?.adx?.adx ?? 0;

  if (scoreObj?.hardBlockers?.includes('HARD_CHOP_REGIME')) blockers.push('HARD_CHOP_REGIME');
  if (rawScore < 5.0) blockers.push('SCORE_BELOW_DIRECTIONAL_MINIMUM');
  if (stage1.regime === 'range' || stage1.isRange || stage1.trend === 'ranging') {
    blockers.push(rawScore >= 7.5 ? 'RANGE_PREMOVEMENT_NO_EXECUTION' : 'RANGING_STRUCTURE');
  }
  if (stage1.bos && adx > 0 && adx < 18) blockers.push('BOS_IN_LOW_ADX_FAKEOUT_RISK');
  if (!candidate) blockers.push('NO_DIRECTIONAL_CANDIDATE');
  if (selectedScore < 45) blockers.push('DIRECTIONAL_SCORE_TOO_LOW');
  if (edgeDelta < 8) blockers.push('DIRECTIONAL_EDGE_TOO_SMALL');

  return [...new Set(blockers)];
}

export function buildDirectionalDecision({
  stages = {},
  klines = [],
  scoreObj = {},
  htfBias = null,
  mtf = null,
  vwapAnalysis = null
} = {}) {
  const state = {
    longScore: 0,
    shortScore: 0,
    reasons: [],
    nearBullishOB: false,
    nearBearishOB: false,
    positionInDiscount: false,
    positionInPremium: false,
    squeeze: false
  };

  addDirectionalStructureScores(state, stages, scoreObj);
  addHtfScores(state, stages, htfBias);
  addLocationScores(state, stages, klines, vwapAnalysis);
  addFlowScores(state, stages);
  addMomentumScores(state, stages, mtf);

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
  const blockers = buildBlockers({ candidate, stages, scoreObj, edgeDelta, selectedScore });
  const setupType = inferSetupType({ candidate, stages, scoreObj, state });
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
      positionInDiscount: state.positionInDiscount,
      positionInPremium: state.positionInPremium,
      nearestLongLiquidityPct: nearestDistancePct(stages?.stage2?.internal?.highs, klines?.at?.(-1)?.close, p => p > klines?.at?.(-1)?.close),
      nearestShortLiquidityPct: nearestDistancePct(stages?.stage2?.internal?.lows, klines?.at?.(-1)?.close, p => p < klines?.at?.(-1)?.close)
    }
  };
}
