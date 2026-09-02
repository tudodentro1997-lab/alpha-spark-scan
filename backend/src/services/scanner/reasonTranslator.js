const REASON_LABELS = {
  BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED: 'Rompimento ainda precisa confirmar. O Nexus quer reteste ou outro candle fechando fora do nivel.',
  BREAKOUT_RETEST_REQUIRED_FOR_FULL: 'Rompimento forte, mas ainda sem reteste. Pode ser scout; entrada cheia espera confirmacao.',
  BREAKOUT_MOMENTUM_CONFIRMATION_REQUIRED: 'Rompimento sem forca suficiente. Falta volume, impulso ou OI.',
  BREAKOUT_SCOUT_NEEDS_MOMENTUM_AND_STRUCTURE: 'Para scout de rompimento, falta estrutura rompida com forca.',
  BREAKOUT_TIMING_CONTEXT_REQUIRED: 'Rompimento bom, mas o timing ainda nao esta limpo.',
  FAST_TIMEFRAME_OPPOSES_BREAKOUT: 'O timeframe rapido esta contra o rompimento.',

  REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION: 'Reversao sem varredura de liquidez. O Nexus espera uma captura de liquidez antes.',
  REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION: 'Reversao sem mudanca clara de estrutura. Falta CHOCH.',
  REVERSAL_SWEEP_RECLAIM_REQUIRED: 'Reversao ainda sem varredura e retomada do nivel.',
  REVERSAL_TIMING_NOT_CLEAN_ENOUGH: 'Reversao com timing fraco. Melhor esperar.',
  REVERSAL_SCOUT_NEEDS_SWEEP_OR_STRONG_FAST_CONFIRMATION: 'Para scout de reversao, falta sweep ou confirmacao rapida forte.',
  REVERSAL_FORMING_WAIT_FIRST_REACTION: 'Possivel virada se formando. A tendencia cansou, mas ainda falta a primeira confirmacao real para entrar.',
  REVERSAL_FORMING_WATCH: 'Possivel virada se formando. O Nexus vai monitorar o inicio da reversao antes de liberar entrada.',
  PREFILTER_REVERSAL_FORMING_WATCH: 'Preco esticado perdendo forca. Radar vai vigiar uma possivel virada, ainda sem entrada.',
  WATCH_REVERSAL_FORMING: 'Possivel reversao em formacao. Ainda sem entrada; aguardando confirmacao da virada.',
  possible_turning_point_forming: 'A tendencia mostra sinais consistentes de cansaco.',
  trend_losing_force: 'O movimento atual esta perdendo forca.',
  first_counter_reaction: 'Apareceu a primeira reacao na direcao da possivel virada.',
  trend_strength_fading: 'A forca da tendencia esta diminuindo.',
  reversal_pattern_forming_with_context: 'Padrao de reversao em formacao junto com sinais de cansaco.',

  TREND_PULLBACK_OR_BOS_REQUIRED: 'Tendencia existe, mas falta pullback saudavel ou BOS claro.',
  TREND_PULLBACK_OR_IMPULSE_CONTEXT_REQUIRED: 'Tendencia sem ponto de entrada claro. Esperando pullback ou impulso melhor.',
  TREND_NOT_VALIDATED: 'Tendencia em observacao, mas ainda sem validacao suficiente para entrada.',
  TREND_VOLUME_CONFIRMATION_WEAK: 'Tendencia boa, mas volume ainda fraco.',
  TREND_NEEDS_FLOW_OR_STRONG_STRUCTURE: 'Tendencia precisa de fluxo ou estrutura mais forte.',
  TREND_TIMING_CONTEXT_REQUIRED: 'Tendencia boa, mas timing ainda nao esta ideal.',
  TREND_SCOUT_NEEDS_PULLBACK_TIMING_OR_FLOW: 'Para scout de tendencia, falta pullback, timing ou fluxo.',
  TREND_SCOUT_NEEDS_STRUCTURE_OR_EARLY_MOVE: 'Para scout de continuacao, falta estrutura ou movimento nascendo claro.',
  MANIPULATION_RISK_SCOUT_BLOCKED: 'Risco alto de manipulacao/fakeout. Scout bloqueado.',
  FAST_TIMEFRAME_OPPOSES_TREND: 'O timeframe rapido esta contra a tendencia.',

  SQUEEZE_IS_WATCHLIST_ONLY: 'Mercado comprimido. Ainda e observacao; entrada so depois da expansao.',
  SQUEEZE_WAIT_EXPANSION: 'Compressao detectada. Falta a explosao/rompimento para entrar.',
  MOMENTUM_CONTINUATION_WATCH: 'Movimento forte em andamento. Monitorar pullback, aceitacao ou scout pequeno.',
  MOMENTUM_CONTINUATION_WATCH_LONG: 'Alta forte em andamento. Monitorar pullback, aceitacao ou scout pequeno.',
  MOMENTUM_CONTINUATION_WATCH_SHORT: 'Queda forte em andamento. Monitorar pullback, aceitacao ou scout pequeno.',
  MOMENTUM_EXTENDED_REDUCED_SCOUT_ONLY: 'Movimento ja esticado, mas tendencia segue viva. Se entrar, apenas scout pequeno.',
  FAST_MOMENTUM_LANE_SCOUT_ONLY: 'Movimento nascendo no 15m. O Nexus so permite entrada pequena primeiro.',
  EARLY_MOVE_RADAR_PROMOTION: 'Movimento nascendo. Radar vai observar e so permite scout pequeno se aparecer gatilho real.',
  early_move_context: 'Movimento nascendo a favor da tese.',
  early_move_scout_context: 'Movimento nascendo. Pode permitir scout pequeno se o risco compensar.',
  early_move_watch_candidate: 'Movimento nascendo. Radar vai monitorar antes de entrar.',
  LATE_ENTRY_SEVERE: 'Entrada muito atrasada. Preco ja escapou da zona ideal.',
  LATE_ENTRY_WARNING_RISK_USED: 'Preco ja andou um pouco desde o ponto ideal. Se entrar, precisa ser menor.',
  LATE_ENTRY_WARNING_ATR_USED: 'Preco ja afastou um pouco pelo ATR. Se entrar, precisa ser menor.',
  LATE_ENTRY_SEVERE_RISK_EXCEEDED: 'Entrada muito atrasada pelo risco. Melhor esperar pullback.',
  LATE_ENTRY_SEVERE_ATR_EXCEEDED: 'Entrada muito atrasada pelo ATR. Melhor esperar pullback.',
  ENTRY_TOO_LATE_WAIT_PULLBACK: 'Preco ja andou demais. O Nexus deve esperar pullback em vez de perseguir.',
  ENTRY_SLIGHTLY_LATE_REDUCED_SIZE: 'Entrada um pouco atrasada. O Nexus reduz para scout pequeno.',
  EARLY_CONTINUATION_SCOUT_ONLY: 'Movimento nascendo a favor da tendencia. Primeiro entra pequeno.',
  REVERSAL_WAIT_CONFIRMATION: 'Reversao ainda precisa confirmar. Nao afrouxar entrada contra tendencia.',
  early_continuation_scout_timing: 'Timing cedo de continuacao. Pode liberar entrada pequena.',
  small_profit_micro_scout_context: 'Movimento com lucro curto possivel. Nexus pode entrar bem pequeno, sem esperar perfeicao.',
  ROUTE_SCORE_PRESERVED_FOR_RADAR: 'A leitura especifica desta oportunidade segue valida. O score geral nao vai apagar o acompanhamento.',
  entry_slightly_late_reduced_size: 'Timing um pouco atrasado. Usar tamanho menor.',
  ENTRY_AWAY_FROM_OPERATIONAL_ZONE: 'Preco longe da zona operacional.',
  EXTENDED_FROM_OPERATIONAL_ZONE: 'Preco esticado em relacao a zona operacional.',
  EXTENDED_FROM_ORDER_BLOCK: 'Preco esticado em relacao ao order block.',

  SCORE_BELOW_DIRECTIONAL_MINIMUM: 'Score direcional abaixo do minimo.',
  SCORE_BELOW_THRESHOLD: 'Score abaixo do minimo exigido.',
  DIRECTIONAL_SCORE_TOO_LOW: 'Forca direcional baixa.',
  DIRECTIONAL_EDGE_TOO_SMALL: 'Vantagem direcional pequena demais.',
  NO_DIRECTIONAL_CANDIDATE: 'Nenhum lado ficou forte o bastante.',
  NO_DIRECTIONAL_THESIS: 'Sem tese direcional clara.',
  NOT_EXECUTABLE_STAGE: 'Ainda nao chegou na etapa de entrada.',
  NO_DIRECTION: 'Sem direcao clara.',
  NO_TRADE: 'Sem operacao agora.',

  RANGE_OR_LOW_EDGE_NO_TRADE: 'Mercado lateral sem vantagem clara. Melhor nao operar agora.',
  RANGE_SCOUT_NEEDS_EDGE_OR_RECLAIM: 'Range so permite scout perto da borda, com rejeicao ou retomada.',
  RANGE_PREMOVEMENT_NO_EXECUTION: 'Lateralizacao em pre-movimento. Monitorar, sem entrada automatica.',
  RANGE_STRUCTURE: 'Estrutura lateral.',
  RANGING_STRUCTURE: 'Estrutura lateral.',
  RANGE_LOW_STRUCTURE_DATA: 'Dados de estrutura insuficientes para confirmar o range.',
  RANGE_COMPRESSION_NO_STRUCTURAL_ADVANCE: 'Compressao sem avanco estrutural claro.',
  RANGE_NO_DIRECTIONAL_STRUCTURE: 'Lateralizacao sem estrutura direcional.',
  NO_CLOSE_OUTSIDE_RANGE: 'Preco ainda nao fechou fora do range.',
  HARD_RANGE_NO_EDGE: 'Range no meio do caminho. Sem borda boa para operar.',
  HARD_CHOP_REGIME: 'Mercado muito baguncado. O Nexus evitou operar.',
  HARD_CHOP_BLOCKED_FOR_SCOUT: 'Chop forte. Nem scout vale o risco agora.',
  CHOP_BLOCKED_FOR_SCOUT: 'Mercado confuso demais para scout.',

  SCORE_BELOW_ALPHA_ENTRY_85: 'Score abaixo do minimo para entrada cheia.',
  SCORE_BELOW_SCOUT_65: 'Score abaixo do minimo para scout.',
  SCOUT_PLAN_NOT_READY: 'Scout ainda nao esta pronto.',
  SCOUT_NEEDS_TRIGGER_CONTEXT: 'Scout precisa de um gatilho minimo antes da entrada.',
  SCOUT_NEEDS_MICRO_TIMING_OR_FLOW: 'Scout precisa de microestrutura, timing ou fluxo melhor.',
  MICRO_TRIGGER_NOISY_WAIT_5M_CLOSE: 'O 1m esta ruidoso. O Nexus espera um candle 5m/15m confirmar antes de entrar.',
  ENTRY_TRIGGER_CRITICAL_BLOCKER: 'O gatilho encontrou um bloqueio critico de risco. Nao executar.',
  TREND_TRIGGER_CONTEXT_REQUIRED: 'Continuacao sem contexto operacional suficiente. Falta pullback, fluxo ou estrutura clara.',
  entry_trigger_regime_gate: 'Gatilho por regime confirmou que o tipo de entrada combina com o contexto.',
  entry_trigger_micro_confirmed: 'Micro gatilho confirmado com candle fechado.',
  entry_trigger_context_confirmed: 'Contexto maior confirmou a tese do gatilho.',
  entry_trigger_lifecycle_expansion: 'Movimento saiu da compressao e iniciou expansao.',
  entry_trigger_early_continuation: 'Continuidade cedo detectada; entrada deve ser pequena e controlada.',
  PREFILTER_SCOUT_CANDIDATE: 'Pre-filtro marcou como oportunidade pequena para monitorar.',
  PREFILTER_MARKED_WATCH_CANDIDATE: 'Pre-filtro marcou para monitoramento.',
  SCOUT_TRIGGER_CONFIRMED: 'Scout confirmado com risco reduzido.',
  MICRO_SCOUT_SMALL_SIZE: 'Micro scout: entrada bem pequena para testar movimento nascendo.',
  SOFT_BLOCKERS_REDUCED_TO_MICRO_SCOUT: 'Havia bloqueio leve, entao o Nexus reduziu para micro scout em vez de entrada cheia.',
  micro_continuation_confirmed: 'Continuidade confirmada no 1m com candle fechado, fluxo e VWAP/EMA segurando.',
  micro_breakout_acceptance_confirmed: 'Rompimento confirmou no 1m com fechamento fora, corpo forte e volume.',
  micro_squeeze_expansion_confirmed: 'Compressao comecou a expandir no 1m; ainda depende do contexto maior.',
  MICRO_CONTINUATION_NOT_CONFIRMED: 'O 1m ainda esta ruidoso para continuidade. Falta deslocamento, fluxo ou VWAP/EMA segurando.',
  MICRO_BREAKOUT_NOT_CONFIRMED: 'O 1m ainda nao confirmou rompimento limpo.',
  MICRO_SQUEEZE_NOT_CONFIRMED: 'O 1m ainda nao confirmou expansao real da compressao.',
  HYBRID_TRIGGER_CONFIRMED: 'Gatilho confirmado.',
  SCOUT_TRIGGER_SCORE_BELOW_55: 'Scout quase pronto, mas o gatilho ainda ficou fraco.',
  SCOUT_RR_TOO_LOW: 'Risco/retorno baixo para scout.',
  SCOUT_DAILY_LIMIT_REACHED: 'Limite diario de scouts atingido.',
  SCOUT_PAUSED_AFTER_TWO_LOSSES: 'Scout pausado temporariamente apos dois scouts seguidos no prejuizo.',
  SCREENSHOT_VISUAL_ONLY_API_REQUIRED: 'Print analisado apenas como apoio visual. Precisa confirmar com candles reais antes de operar.',
  SCREENSHOT_API_VALIDATION: 'Print comparado com candles reais.',
  SCREENSHOT_VISUAL_ONLY: 'Analise por print, sem execucao automatica.',
  VALIDACAO_API_FALHOU: 'Nao foi possivel validar o print com a API agora.',

  ONE_MINUTE_SWEEP_RECLAIM_REQUIRED: 'Falta confirmacao no 1m: varrer liquidez e retomar o nivel.',
  TIMING_SCORE_REQUIRED_FOR_STRICT_REVERSAL: 'Falta nota de timing para reversao.',
  TIMING_NOT_CLEAN_ENOUGH_FOR_REVERSAL: 'Timing fraco para reversao.',
  EXECUTION_ENGINE_NOT_READY: 'Motor de execucao ainda nao liberou entrada.',
  SIGNAL_NOT_EXECUTABLE: 'Sinal tecnico existe, mas ainda nao esta executavel.',
  EXECUTION_BLOCKED: 'Execucao bloqueada por filtro de seguranca.',
  EXECUTOR_REJECTED: 'Executor recusou a ordem.',
  EXECUTION_DISABLED_FOR_CALL: 'Execucao desabilitada nesta chamada.',
  SPOT_EXECUTION_NOT_ENABLED: 'Spot publico: sinal pronto, mas compra/venda real ainda esta bloqueada por seguranca.',
  PUBLIC_SPOT_EXECUTION_NOT_ENABLED: 'Spot publico: falta executor spot isolado por usuario antes de operar real.',
  SPOT_READY_NOT_EXECUTED: 'Spot pronto para acompanhar. Ainda sem ordem real automatica.',
  EXECUTABLE_SUPPRESSED_BY_COOLDOWN: 'Entrada pronta repetida. O painel segurou para evitar sinal duplicado.',
  EXECUTABLE_SUPPRESSED_BY_COOLDWON: 'Entrada pronta repetida. O painel segurou para evitar sinal duplicado.',
  REGIME_POLICY_HARD_BLOCKER: 'Regime de mercado bloqueou a entrada.',
  REGIME_EXECUTION_SCORE_LOW: 'Regime ainda com nota baixa para execucao.',
  NO_DIRECTIONAL_SIGNAL: 'Sem direcao clara.',
  NO_QUALIFIED_TARGET: 'Falta alvo estrutural confiavel.',
  LOW_TIMING_SCORE: 'Timing ainda fraco.',
  LOW_RISK_REWARD_QUALITY: 'Risco/retorno fraco.',
  FLOW_ABSENT_OR_WEAK: 'Falta volume/fluxo confirmando.',
  FLOW_NOT_CONFIRMED: 'Fluxo ainda nao confirmou.',
  FLOW_WEAK_EARLY_BREAKOUT_CAP: 'Rompimento cedo com fluxo parcial. Melhor reduzir risco.',
  FLOW_WEAK_REVERSAL_CONTEXT_CAP: 'Reversao com fluxo fraco. Melhor reduzir risco.',

  MTF_CONFLICT_BLOCKED_STRICT_REVERSAL: 'Timeframes brigando entre si. Entrada bloqueada.',
  MTF_CONFLICT_EXECUTION_CAP: 'Timeframes mistos. Score limitado por seguranca.',
  AGAINST_ASSET_4H_TREND: 'Ativo contra a tendencia do 4H.',
  HTF_AGAINST_REDUCED_SCOUT_ONLY: 'Contra o 4H, mas com sinais de reversao. Apenas scout pequeno.',
  BTC_MIXED_AGAINST_REDUCE_SIZE: 'BTC parcialmente contra. Se entrar, precisa ser com tamanho reduzido.',
  BTC_STRONG_AGAINST_BLOCK: 'BTC totalmente contra. Entrada bloqueada.',
  RISK_GUARD_BLOCKED: 'Gestao de risco bloqueou a entrada.',
  NEWS_GUARD_BLOCKED: 'Noticia importante perto do horario. Melhor esperar.',
  BAD_SESSION: 'Horario ruim para operar.',
  MAX_CONCURRENT_TRADES_REACHED: 'Limite de trades simultaneos atingido.',
  MAX_POSITIONS_REACHED: 'Limite de posicoes atingido.',
  DIRECTIONAL_LIMIT_REACHED: 'Ja existem muitas posicoes na mesma direcao.',
  CORRELATION_GUARD_ACTIVE: 'Risco de correlacao alto. Muitas moedas parecidas no mesmo lado.',
  STRUCTURAL_STOP_TOO_WIDE: 'Stop ficou longe demais.',
  TARGET_ZONE_RR_TOO_LOW: 'Alvo perto demais para compensar o risco.',
  TP1_MATHEMATICAL_NOT_EXECUTABLE: 'TP1 matematico sem alvo estrutural. Nao executa automaticamente.',
  AUTOSCAN_5M_FEED_ONLY: 'Sinal 5m em validacao. Visivel no feed, sem execucao automatica.',
  AUTOSCAN_5M_15M_DIRECTION_CONFLICT: 'O 5m esta contra a tese estrutural de 15m. Aguardar alinhamento.',
  MATHEMATICAL_TP_NOT_EXECUTABLE: 'Alvo matematico sem alvo estrutural. Nao executa automaticamente.',
  FULL_ENTRY_SCORE_RANGE: 'Score ja esta alto; se for entrada cheia, precisa confirmacao completa.',
  RANGE_NEEDS_EXTREME_OR_SWEEP: 'Range precisa estar perto da borda ou ter varredura de liquidez.',
  WEAK_SMC_LIFECYCLE: 'SMC fraco ou ja mitigado.',
  LATE_EXECUTION: 'Entrada atrasada. Preco ja andou demais.',
  INSUFFICIENT_CLOSED_CANDLES: 'Candles fechados insuficientes para analisar com seguranca.',
  INSUFFICIENT_STRUCTURE_DATA: 'Dados de estrutura insuficientes.',
  INSUFFICIENT_MARGIN: 'Margem insuficiente.',
  DB_TRADE_ALREADY_ACTIVE: 'Ja existe trade ativo nessa moeda.',
  ALREADY_OPEN: 'Ja existe posicao aberta nessa moeda.',
  TRADE_MONITOR_REENTRY_BLOCKED: 'Reentrada bloqueada apos alerta do monitor.',
  TILT_GUARD_ACTIVE: 'Pausa por sequencia ruim recente.',
  EXECUTION_LOCK_ACTIVE: 'Execucao duplicada bloqueada.',
  BOT_INACTIVE: 'Nexus desligado. O sinal nao foi executado.',
  SCORE_BELOW_RADAR_MINIMUM_GRACE: 'Score caiu abaixo do minimo. O Radar esta dando mais uma chance.',
  SCORE_BELOW_RADAR_MINIMUM_GRACE_EXPIRED: 'Score ficou fraco por tempo demais. O Radar tirou da lista.',
  BLOQUEIO_NAO_MAPEADO: 'Bloqueio sem categoria clara.',
  MOTIVO_NAO_MAPEADO: 'Motivo ainda nao mapeado.',
  BLOCKED_OR_REJECTED: 'Bloqueado ou rejeitado antes da entrada.',
  CONFLUENCIA_INSUFICIENTE: 'Faltou confluencia para entrada.',

  READY_TO_EXECUTE: 'Entrada cheia pronta.',
  SCOUT_READY: 'Scout pronto com risco reduzido.',
  SCOUT_CANDIDATE: 'Oportunidade nascendo. Ainda sem entrada.',
  WATCHING: 'Monitorando.',
  WAIT_BREAK: 'Aguardando rompimento do nivel.',
  WAIT_PATTERN_CONFIRMATION: 'Padrao ainda em formacao.',
  WAIT_RETEST: 'Aguardando reteste.',
  WAIT_ACCEPTANCE: 'Aguardando candle aceitar o movimento.',
  WAIT_VOLUME: 'Falta volume/fluxo.',
  WAIT_RR: 'Risco/retorno ainda nao compensa.',
  WAIT_SCORE_RECOVERY: 'Score caiu. Aguardando recuperar.',
  CONTEXT_BLOCKED: 'Contexto bloqueou a entrada.',
  INVALIDATED: 'Tese invalidada.',

  EXECUTED: 'Ordem executada.',
  EXECUTABLE: 'Entrada pronta.',
  ENTRY: 'Ponto de entrada.',
  SETUP: 'Setup em formacao.',
  BLOCKED: 'Bloqueado.',
  NEUTRAL: 'Neutro.',
  VALID: 'Valido.',
  WATCH: 'Monitorar.',
  INVALID: 'Invalido.',
  TREND: 'Tendencia.',
  REVERSAL: 'Reversao.',
  BREAKOUT: 'Rompimento.',
  SQUEEZE: 'Compressao.',
  RANGE: 'Lateralizacao.',
  LONG_CONTINUATION: 'Compra a favor da tendencia.',
  SHORT_CONTINUATION: 'Venda a favor da tendencia.',
  PULLBACK_LONG: 'Compra no pullback da alta.',
  PULLBACK_SHORT: 'Venda no pullback da queda.',
  REJECTION_IN_UPTREND: 'Rejeicao em tendencia de alta.',
  REJECTION_IN_DOWNTREND: 'Rejeicao em tendencia de baixa.',
  LONG_REVERSAL: 'Compra de reversao.',
  SHORT_REVERSAL: 'Venda de reversao.',
  LONG_BREAKOUT: 'Compra no rompimento.',
  SHORT_BREAKOUT: 'Venda no rompimento.',
  BREAKOUT_LONG: 'Rompimento para cima.',
  BREAKDOWN_SHORT: 'Rompimento para baixo.',
  WATCHLIST_PRE_BREAKOUT: 'Monitorar pre-rompimento.',
  WAIT_CONFIRMATION: 'Aguardar confirmacao.',
  PUBLISHED: 'Publicado no painel.',
  REJECTED: 'Rejeitado.',
  BLOCKED_MAX_CONCURRENT_TRADES: 'Bloqueado por limite de trades.',
  BLOCKED_CORRELATION_GUARD: 'Bloqueado por correlacao.',
  NOT_ELITE: 'Bom, mas abaixo do nivel elite.',
};

const REGIME_LABELS = {
  TREND: 'Tendencia',
  REVERSAL: 'Reversao',
  BREAKOUT: 'Rompimento',
  SQUEEZE: 'Compressao',
  RANGE: 'Lateralizacao',
  UNKNOWN: 'Nao mapeado',
  UNMAPPED: 'Nao mapeado',
};

export function translateDecisionReason(reason) {
  const raw = String(reason || '').trim();
  if (!raw) return '';
  if (REASON_LABELS[raw]) return REASON_LABELS[raw];

  const scoreBelowAlpha = raw.match(/^SCORE_BELOW_ALPHA_ENTRY_(\d+)$/);
  if (scoreBelowAlpha) return `Score abaixo do minimo para entrada cheia (${scoreBelowAlpha[1]}).`;

  const scoreBelowMicroScout = raw.match(/^SCORE_BELOW_MICRO_SCOUT_(\d+)$/);
  if (scoreBelowMicroScout) return `Score abaixo do minimo ate para micro scout (${scoreBelowMicroScout[1]}).`;

  const scoreBelowScout = raw.match(/^SCORE_BELOW_SCOUT_(\d+)$/);
  if (scoreBelowScout) return `Score abaixo do minimo para scout (${scoreBelowScout[1]}).`;

  const scoreBelowCandidate = raw.match(/^SCORE_BELOW_SCOUT_CANDIDATE_(\d+)$/);
  if (scoreBelowCandidate) return `Score abaixo do minimo para virar candidato (${scoreBelowCandidate[1]}).`;

  const scoutTrigger = raw.match(/^SCOUT_TRIGGER_SCORE_BELOW_(\d+)$/);
  if (scoutTrigger) return `Scout quase pronto, mas o gatilho ficou abaixo de ${scoutTrigger[1]}.`;

  const hybridTrigger = raw.match(/^HYBRID_TRIGGER_SCORE_BELOW_([A-Z_]+)_(\d+)$/);
  if (hybridTrigger) {
    return `Gatilho ainda fraco para ${translateRegime(hybridTrigger[1])}. Minimo esperado: ${hybridTrigger[2]}.`;
  }

  const watchableRegime = raw.match(/^regime_(trend|breakout|reversal|squeeze|range)_watchable$/i);
  if (watchableRegime) {
    return `${translateRegime(watchableRegime[1])} pode ser monitorado, mas ainda nao e entrada.`;
  }

  const lowerReasonLabels = {
    range_extreme_or_sweep_context: 'Range em borda ou com varredura. Pode virar scout.',
    scout_candidate: 'Candidato a scout.',
    prefilter_scout_candidate: 'Pre-filtro encontrou oportunidade pequena para monitorar.',
    prefilter_marked_watch_candidate: 'Pre-filtro marcou para monitoramento.',
    partial_flow_context: 'Fluxo parcial apareceu.',
    timing_watchable: 'Timing ja pode ser observado.',
    structural_target_visible: 'Alvo estrutural visivel.',
    score_near_scout_but_waiting_trigger: 'Score perto de scout, mas ainda falta gatilho.',
  };
  const lowerKey = raw.toLowerCase();
  if (lowerReasonLabels[lowerKey]) return lowerReasonLabels[lowerKey];

  if (/BTC Risk-Off/i.test(raw)) return 'BTC esta contra o long em altcoin. Melhor reduzir risco ou esperar.';
  if (/BTC Risk-On/i.test(raw)) return 'BTC esta contra o short em altcoin. Melhor reduzir risco ou esperar.';
  if (/News Guard/i.test(raw)) return raw.replace(/^.*News Guard:\s*/i, 'Noticia importante: ');
  if (/Trend continuation and reversal/i.test(raw)) return 'Tendencia e reversao apareceram juntas. O Nexus precisa escolher o contexto dominante.';
  if (/Compression is transitioning into breakout/i.test(raw)) return 'Compressao esta virando rompimento. Precisa confirmar fechamento ou reteste.';
  if (/Sideways regime is strong/i.test(raw)) return 'Lateralizacao forte reduziu a confianca direcional.';
  if (/Timeframe stack is not clean/i.test(raw)) return 'Timeframes nao estao alinhados para entrada direcional.';

  const normalizedRaw = raw.toUpperCase().replace(/[_-]+/g, ' ');
  const combinedParts = [];
  if (/EXECUTABLE\s+SUPPRESSED\s+BY\s+(COOLDOWN|COOLDWON)/.test(normalizedRaw)) {
    combinedParts.push('entrada pronta repetida');
  }
  if (/SCORE\s+BELOW\s+DIRECTIONAL\s+MINIMUM/.test(normalizedRaw)) {
    combinedParts.push('score direcional abaixo do minimo');
  }
  if (/RANG(ING|IN)\s+STRUCTURE/.test(normalizedRaw)) {
    combinedParts.push('estrutura lateral');
  }
  if (combinedParts.length > 0) {
    return combinedParts.map((part, index) => (
      index === 0 ? part.replace(/^\w/, letter => letter.toUpperCase()) : part
    )).join('; ') + '.';
  }

  const wordLabels = {
    executable: 'entrada pronta',
    suppressed: 'segurada',
    by: 'por',
    cooldown: 'pausa anti-repeticao',
    cooldwon: 'pausa anti-repeticao',
    score: 'score',
    below: 'abaixo',
    directional: 'direcional',
    minimum: 'minimo',
    ranging: 'lateralizacao',
    rangin: 'lateralizacao',
    range: 'lateralizacao',
    structure: 'estrutura',
    no: 'sem',
    trade: 'operacao',
    not: 'nao',
    ready: 'pronto',
    weak: 'fraco',
    flow: 'fluxo',
    target: 'alvo',
    stop: 'stop',
    risk: 'risco',
    reward: 'retorno',
  };
  const tokens = raw.split(/[_\s-]+/).filter(Boolean);
  if (tokens.length > 1) {
    const translated = tokens.map(token => wordLabels[token.toLowerCase()] || token.toLowerCase());
    return translated.join(' ').replace(/^\w/, letter => letter.toUpperCase()) + '.';
  }

  return raw
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^\w/, letter => letter.toUpperCase());
}

export function translateRegime(regime) {
  const key = String(regime || '').toUpperCase();
  return REGIME_LABELS[key] || translateDecisionReason(key);
}

export function translateReasonList(reasons = []) {
  return (Array.isArray(reasons) ? reasons : [reasons])
    .filter(Boolean)
    .map(reason => ({
      code: String(reason),
      label: translateDecisionReason(reason)
    }));
}
