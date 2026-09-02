/**
 * Nexus vs Manual Auditor
 *
 * Compares two analysis results (nexus 'multi' mode vs manual '1h' mode)
 * run on the same data at the same point in time to detect divergences
 * and evaluate which one would have been correct.
 */

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function getSide(analysis = {}) {
  const raw = String(analysis.rawSignal || analysis.signal || '').toUpperCase();
  if (raw.includes('LONG')) return 'LONG';
  if (raw.includes('SHORT')) return 'SHORT';
  return 'NO_TRADE';
}

function getTrend(analysis = {}) {
  return String(
    analysis.smartMoneyData?.trend ||
    analysis.directionalDecision?.diagnostics?.trend ||
    analysis.multiTimeframeComposite?.consensus?.composite ||
    ''
  ).toLowerCase() || 'unknown';
}

function getScore(analysis = {}) {
  return num(analysis.confidenceScore, num(analysis.score100, 0));
}

function getEntry(analysis = {}) {
  return num(analysis.entryPrice, num(analysis.tradeStrategy?.plannedEntry, num(analysis.analysisPrice, 0)));
}

function getSL(analysis = {}) {
  return num(analysis.tradeStrategy?.stopLoss, 0);
}

function getTP(analysis = {}) {
  return num(analysis.tradeStrategy?.takeProfit, 0);
}

function getRegime(analysis = {}) {
  return String(analysis.marketRegime?.dominantRegime || '').toUpperCase() || 'UNKNOWN';
}

function getSetupType(analysis = {}) {
  return String(analysis.setupType || analysis.tradeContext?.tradeType || '').toUpperCase() || 'UNKNOWN';
}

function hasBOS(analysis = {}) {
  return !!(analysis.smartMoneyData?.bosDetected || analysis.directionalDecision?.diagnostics?.phase === 'impulse');
}

function hasCHOCH(analysis = {}) {
  return !!(analysis.smartMoneyData?.chochDetected);
}

function getLiquidityContext(analysis = {}) {
  const sweeps = analysis.smartMoneyData?.liquiditySweeps || [];
  return sweeps.length > 0 ? 'SWEEP_DETECTED' : 'NO_SWEEP';
}

function getBlockers(analysis = {}) {
  return [
    ...(analysis.executionBlockers || []),
    ...(analysis.executionWarnings || [])
  ].slice(0, 5);
}

function slTpQuality(analysis = {}) {
  const hasStructuralTP = analysis.hasStructuralTP === true || analysis.tradeStrategy?.hasStructuralTP === true;
  const hasStructuralTP1 = analysis.hasStructuralTP1 === true || analysis.tradeStrategy?.hasStructuralTP1 === true;
  const slSource = analysis.tradeStrategy?.stopZone ? 'STRUCTURAL' : 'MATHEMATICAL';
  const tpSource = hasStructuralTP1 ? 'STRUCTURAL' : 'MATHEMATICAL';
  return { slSource, tpSource, hasStructuralTP, hasStructuralTP1 };
}

/**
 * Compare two analysis results from different modes.
 */
export function compareAnalyses(nexusAnalysis, manualAnalysis, { symbol, timestamp } = {}) {
  const nexusSide = getSide(nexusAnalysis);
  const manualSide = getSide(manualAnalysis);
  const nexusScore = getScore(nexusAnalysis);
  const manualScore = getScore(manualAnalysis);
  const nexusTrend = getTrend(nexusAnalysis);
  const manualTrend = getTrend(manualAnalysis);
  const nexusEntry = getEntry(nexusAnalysis);
  const manualEntry = getEntry(manualAnalysis);
  const nexusSL = getSL(nexusAnalysis);
  const manualSL = getSL(manualAnalysis);
  const nexusTP = getTP(nexusAnalysis);
  const manualTP = getTP(manualAnalysis);
  const nexusRegime = getRegime(nexusAnalysis);
  const manualRegime = getRegime(manualAnalysis);
  const nexusSetup = getSetupType(nexusAnalysis);
  const manualSetup = getSetupType(manualAnalysis);
  const nexusBOS = hasBOS(nexusAnalysis);
  const manualBOS = hasBOS(manualAnalysis);
  const nexusCHOCH = hasCHOCH(nexusAnalysis);
  const manualCHOCH = hasCHOCH(manualAnalysis);
  const nexusLiquidity = getLiquidityContext(nexusAnalysis);
  const manualLiquidity = getLiquidityContext(manualAnalysis);
  const nexusSlTp = slTpQuality(nexusAnalysis);
  const manualSlTp = slTpQuality(manualAnalysis);

  const divergences = [];

  // Direction divergence (most critical)
  if (nexusSide !== manualSide) {
    const severity = (nexusSide === 'NO_TRADE' || manualSide === 'NO_TRADE') ? 'MEDIUM' : 'CRITICAL';
    divergences.push({
      type: 'DIRECTION',
      severity,
      nexus: nexusSide,
      manual: manualSide,
      detail: severity === 'CRITICAL'
        ? `Nexus diz ${nexusSide} enquanto Manual diz ${manualSide} — direcoes opostas.`
        : `Um diz ${nexusSide} e outro diz ${manualSide} — um quer operar e o outro nao.`
    });
  }

  // Trend divergence
  if (nexusTrend !== manualTrend && nexusTrend !== 'unknown' && manualTrend !== 'unknown') {
    divergences.push({
      type: 'TREND',
      severity: 'MEDIUM',
      nexus: nexusTrend,
      manual: manualTrend,
      detail: `Nexus ve tendencia ${nexusTrend} enquanto Manual ve ${manualTrend}.`
    });
  }

  // Score divergence (>15 points)
  const scoreDiff = Math.abs(nexusScore - manualScore);
  if (scoreDiff > 15) {
    divergences.push({
      type: 'SCORE',
      severity: scoreDiff > 25 ? 'HIGH' : 'MEDIUM',
      nexus: nexusScore,
      manual: manualScore,
      detail: `Diferenca de score: ${scoreDiff} pontos (Nexus ${nexusScore} vs Manual ${manualScore}).`
    });
  }

  // Regime divergence
  if (nexusRegime !== manualRegime && nexusRegime !== 'UNKNOWN' && manualRegime !== 'UNKNOWN') {
    divergences.push({
      type: 'REGIME',
      severity: 'MEDIUM',
      nexus: nexusRegime,
      manual: manualRegime,
      detail: `Regime diferente: Nexus ve ${nexusRegime}, Manual ve ${manualRegime}.`
    });
  }

  // SL/TP quality divergence
  if (nexusSlTp.slSource !== manualSlTp.slSource) {
    divergences.push({
      type: 'SL_QUALITY',
      severity: 'LOW',
      nexus: nexusSlTp.slSource,
      manual: manualSlTp.slSource,
      detail: `SL source diferente: Nexus ${nexusSlTp.slSource}, Manual ${manualSlTp.slSource}.`
    });
  }

  if (nexusSlTp.tpSource !== manualSlTp.tpSource) {
    divergences.push({
      type: 'TP_QUALITY',
      severity: 'LOW',
      nexus: nexusSlTp.tpSource,
      manual: manualSlTp.tpSource,
      detail: `TP source diferente: Nexus ${nexusSlTp.tpSource}, Manual ${manualSlTp.tpSource}.`
    });
  }

  // BOS/CHOCH divergence
  if (nexusBOS !== manualBOS || nexusCHOCH !== manualCHOCH) {
    divergences.push({
      type: 'STRUCTURE',
      severity: 'LOW',
      nexus: `BOS=${nexusBOS} CHOCH=${nexusCHOCH}`,
      manual: `BOS=${manualBOS} CHOCH=${manualCHOCH}`,
      detail: `Deteccao estrutural difere entre modos.`
    });
  }

  return {
    timestamp,
    symbol,
    nexus: {
      side: nexusSide,
      score: nexusScore,
      trend: nexusTrend,
      entry: nexusEntry,
      stopLoss: nexusSL,
      takeProfit: nexusTP,
      regime: nexusRegime,
      setup: nexusSetup,
      bos: nexusBOS,
      choch: nexusCHOCH,
      liquidity: nexusLiquidity,
      slTp: nexusSlTp,
      blockers: getBlockers(nexusAnalysis)
    },
    manual: {
      side: manualSide,
      score: manualScore,
      trend: manualTrend,
      entry: manualEntry,
      stopLoss: manualSL,
      takeProfit: manualTP,
      regime: manualRegime,
      setup: manualSetup,
      bos: manualBOS,
      choch: manualCHOCH,
      liquidity: manualLiquidity,
      slTp: manualSlTp,
      blockers: getBlockers(manualAnalysis)
    },
    agree: nexusSide === manualSide,
    divergences,
    hasCriticalDivergence: divergences.some(d => d.severity === 'CRITICAL'),
    divergenceCount: divergences.length
  };
}

/**
 * Evaluate which analysis mode was correct by checking future candles.
 */
export function evaluateComparisonOutcome(comparison, futureCandles = [], { horizonCandles = 48 } = {}) {
  const nexusSide = comparison.nexus.side;
  const manualSide = comparison.manual.side;
  const entryPrice = Math.max(comparison.nexus.entry, comparison.manual.entry) || (futureCandles[0]?.close || 0);

  if (!entryPrice || futureCandles.length === 0) {
    return { ...comparison, outcome: 'INSUFFICIENT_DATA', nexusCorrect: null, manualCorrect: null };
  }

  const horizon = futureCandles.slice(0, horizonCandles);
  const maxPrice = Math.max(...horizon.map(c => num(c.high)));
  const minPrice = Math.min(...horizon.map(c => num(c.low)));
  const atr = horizon.length >= 14
    ? horizon.slice(0, 14).reduce((s, c) => s + (num(c.high) - num(c.low)), 0) / 14
    : (maxPrice - minPrice) / 10 || entryPrice * 0.01;
  const targetMove = atr; // 1 ATR move = "correct"

  function sideCorrect(side) {
    if (side === 'LONG') return maxPrice >= entryPrice + targetMove;
    if (side === 'SHORT') return minPrice <= entryPrice - targetMove;
    // NO_TRADE is correct if price stayed flat (no 1 ATR move in either direction)
    return maxPrice < entryPrice + targetMove && minPrice > entryPrice - targetMove;
  }

  const nexusCorrect = sideCorrect(nexusSide);
  const manualCorrect = sideCorrect(manualSide);

  return {
    ...comparison,
    outcome: 'EVALUATED',
    nexusCorrect,
    manualCorrect,
    futureMaxPrice: maxPrice,
    futureMinPrice: minPrice,
    targetMove,
    horizonUsed: horizon.length
  };
}

/**
 * Classify error type for a wrong analysis.
 */
export function classifyError(comparison, wasCorrectSide) {
  const errors = [];
  const nexusSide = comparison.nexus.side;
  const manualSide = comparison.manual.side;

  for (const [label, side, data] of [['nexus', nexusSide, comparison.nexus], ['manual', manualSide, comparison.manual]]) {
    if (side === wasCorrectSide) continue;
    if (side === 'NO_TRADE' && wasCorrectSide !== 'NO_TRADE') {
      // Missed opportunity
      const blockers = data.blockers || [];
      if (blockers.length > 0) {
        errors.push({ system: label, type: 'FILTER_ERROR', detail: `Bloqueou trade bom. Blockers: ${blockers.join(', ')}` });
      } else {
        errors.push({ system: label, type: 'TIMING_ERROR', detail: `Score ${data.score} insuficiente para detectar oportunidade.` });
      }
    } else if (side !== 'NO_TRADE' && wasCorrectSide === 'NO_TRADE') {
      // False positive
      errors.push({ system: label, type: 'DIRECTION_ERROR', detail: `Entrou ${side} quando deveria ter ficado fora.` });
    } else if (side !== wasCorrectSide && side !== 'NO_TRADE' && wasCorrectSide !== 'NO_TRADE') {
      // Wrong direction
      errors.push({ system: label, type: 'DIRECTION_ERROR', detail: `Entrou ${side} quando o correto era ${wasCorrectSide}.` });
    }
  }

  return errors;
}

/**
 * Aggregate all comparisons into summary statistics.
 */
export function aggregateComparisons(comparisons = []) {
  const total = comparisons.length;
  const agreements = comparisons.filter(c => c.agree).length;
  const criticalDivergences = comparisons.filter(c => c.hasCriticalDivergence).length;
  const evaluated = comparisons.filter(c => c.outcome === 'EVALUATED');

  // Directional accuracy and NO_TRADE classification are separate measurements.
  const nexusDirectional = evaluated.filter(c => c.nexus.side !== 'NO_TRADE');
  const manualDirectional = evaluated.filter(c => c.manual.side !== 'NO_TRADE');
  const nexusNoTrade = evaluated.filter(c => c.nexus.side === 'NO_TRADE');
  const manualNoTrade = evaluated.filter(c => c.manual.side === 'NO_TRADE');
  const bothDirectional = evaluated.filter(c => c.nexus.side !== 'NO_TRADE' && c.manual.side !== 'NO_TRADE');

  const nexusCorrectCount = evaluated.filter(c => c.nexusCorrect).length;
  const manualCorrectCount = evaluated.filter(c => c.manualCorrect).length;
  const nexusDirectionalCorrectCount = nexusDirectional.filter(c => c.nexusCorrect).length;
  const manualDirectionalCorrectCount = manualDirectional.filter(c => c.manualCorrect).length;
  const nexusNoTradeCorrectCount = nexusNoTrade.filter(c => c.nexusCorrect).length;
  const manualNoTradeCorrectCount = manualNoTrade.filter(c => c.manualCorrect).length;
  const bothCorrect = bothDirectional.filter(c => c.nexusCorrect && c.manualCorrect).length;
  const bothWrong = bothDirectional.filter(c => !c.nexusCorrect && !c.manualCorrect).length;
  const nexusBetterCount = bothDirectional.filter(c => c.nexusCorrect && !c.manualCorrect).length;
  const manualBetterCount = bothDirectional.filter(c => !c.nexusCorrect && c.manualCorrect).length;

  // Divergence type breakdown
  const divergenceTypes = {};
  for (const c of comparisons) {
    for (const d of c.divergences || []) {
      divergenceTypes[d.type] = (divergenceTypes[d.type] || 0) + 1;
    }
  }

  // Score correlation: do higher scores predict correctness?
  const nexusScoreVsCorrect = nexusDirectional.map(c => ({ score: c.nexus.score, correct: c.nexusCorrect }));
  const manualScoreVsCorrect = manualDirectional.map(c => ({ score: c.manual.score, correct: c.manualCorrect }));

  function scoreCorrelation(items) {
    const high = items.filter(i => i.score >= 75);
    const low = items.filter(i => i.score < 75 && i.score >= 50);
    return {
      highScoreWinRate: high.length ? (high.filter(i => i.correct).length / high.length * 100) : null,
      lowScoreWinRate: low.length ? (low.filter(i => i.correct).length / low.length * 100) : null,
      highScoreCount: high.length,
      lowScoreCount: low.length
    };
  }

  // Setup accuracy
  const setupAccuracy = {};
  for (const c of evaluated) {
    for (const [label, data, correct] of [['nexus', c.nexus, c.nexusCorrect], ['manual', c.manual, c.manualCorrect]]) {
      if (data.side === 'NO_TRADE') continue;
      const setup = data.setup || 'UNKNOWN';
      const key = `${label}:${setup}`;
      if (!setupAccuracy[key]) setupAccuracy[key] = { system: label, setup, total: 0, correct: 0 };
      setupAccuracy[key].total++;
      if (correct) setupAccuracy[key].correct++;
    }
  }

  return {
    total,
    evaluated: evaluated.length,
    agreements,
    agreementPct: total ? (agreements / total * 100).toFixed(1) : '0.0',
    criticalDivergences,
    divergenceTypes,
    nexusAccuracy: evaluated.length ? (nexusCorrectCount / evaluated.length * 100).toFixed(1) : '0.0',
    manualAccuracy: evaluated.length ? (manualCorrectCount / evaluated.length * 100).toFixed(1) : '0.0',
    nexusCorrectCount,
    manualCorrectCount,
    nexusDirectionalCount: nexusDirectional.length,
    manualDirectionalCount: manualDirectional.length,
    nexusDirectionalCorrectCount,
    manualDirectionalCorrectCount,
    nexusDirectionalAccuracy: nexusDirectional.length ? (nexusDirectionalCorrectCount / nexusDirectional.length * 100).toFixed(1) : null,
    manualDirectionalAccuracy: manualDirectional.length ? (manualDirectionalCorrectCount / manualDirectional.length * 100).toFixed(1) : null,
    nexusNoTradeCount: nexusNoTrade.length,
    manualNoTradeCount: manualNoTrade.length,
    nexusNoTradeCorrectCount,
    manualNoTradeCorrectCount,
    nexusNoTradeQuietRate: nexusNoTrade.length ? (nexusNoTradeCorrectCount / nexusNoTrade.length * 100).toFixed(1) : null,
    manualNoTradeQuietRate: manualNoTrade.length ? (manualNoTradeCorrectCount / manualNoTrade.length * 100).toFixed(1) : null,
    directionalComparisonCount: bothDirectional.length,
    bothCorrect,
    bothWrong,
    nexusBetterCount,
    manualBetterCount,
    nexusScoreCorrelation: scoreCorrelation(nexusScoreVsCorrect),
    manualScoreCorrelation: scoreCorrelation(manualScoreVsCorrect),
    setupAccuracy: Object.values(setupAccuracy)
      .map(s => ({ ...s, winRate: s.total ? (s.correct / s.total * 100).toFixed(1) : '0.0' }))
      .sort((a, b) => b.total - a.total),
    winner: nexusDirectional.length !== manualDirectional.length
      ? 'NAO_COMPARAVEL'
      : nexusDirectionalCorrectCount > manualDirectionalCorrectCount ? 'NEXUS' : manualDirectionalCorrectCount > nexusDirectionalCorrectCount ? 'MANUAL' : 'EMPATE'
  };
}
