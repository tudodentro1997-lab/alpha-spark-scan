const WATCH_STATES = Object.freeze({
  PRE_IGNITION: 'PRE_IGNITION_WATCH',
  EARLY_EXPANSION: 'EARLY_EXPANSION_WATCH',
  CONTINUATION_HOT: 'CONTINUATION_WATCH',
  REVERSAL_FORMING: 'REVERSAL_FORMING_WATCH'
});

/** Classifies discovery phase only. It never changes signal, score or execution. */
export function classifyNexusAlphaRoute(analysis = {}) {
  const lifecycle = analysis.movementLifecycle || {};
  const early = analysis.earlyMove || {};
  const preMove = analysis.preMoveIntelligence || {};
  const regime = analysis.marketRegime || {};
  const change = Math.abs(Number(analysis.asset?.change24h ?? analysis.ticker?.priceChangePercent ?? 0));
  const compression = lifecycle.phase === 'COMPRESSION' || early.phase === 'PRE_EXPLOSION' || regime?.dominant?.key === 'squeeze';
  const reversal = lifecycle.phase === 'REVERSAL_WATCH' || preMove.phase === 'REVERSAL_FORMING' || regime?.dominant?.key === 'reversal';
  const continuation = ['CONTINUATION_ENTRY', 'EARLY_EXPANSION'].includes(lifecycle.phase) && lifecycle.blocksChase !== true;
  const awakening = ['IGNITION', 'EARLY_EXPANSION'].includes(lifecycle.phase) || ['PRE_EXPLOSION', 'EARLY_EXPANSION'].includes(early.phase);

  if (reversal) return route('REVERSAL_FORMING', WATCH_STATES.REVERSAL_FORMING, lifecycle.direction || preMove.directionBias, 'Reversao ainda exige sweep, reclaim e CHOCH alinhados.');
  if (compression && change < 1.2) return route('PRE_IGNITION', WATCH_STATES.PRE_IGNITION, early.direction || lifecycle.direction, 'Compressao observada antes de expansao; nao executavel.');
  if (awakening) return route('EARLY_EXPANSION', WATCH_STATES.EARLY_EXPANSION, early.direction || lifecycle.direction, 'Primeiro despertar detectado; aguardar confirmacao de fluxo.');
  if (continuation) return route('CONTINUATION_HOT', WATCH_STATES.CONTINUATION_HOT, lifecycle.direction, lifecycle.blocksChase ? 'Movimento avancado; aguardar pullback.' : 'Continuacao em observacao, sem liberar entrada por rota.');
  return route('UNCLASSIFIED', 'WATCHING', 'NEUTRAL', 'Sem rota nascente clara.');
}

function route(key, state, direction, reason) {
  return { key, state, direction: ['LONG', 'SHORT'].includes(String(direction).toUpperCase()) ? String(direction).toUpperCase() : 'NEUTRAL', reason, operational: false };
}

export { WATCH_STATES };
