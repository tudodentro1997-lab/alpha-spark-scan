const REASON_LABELS: Record<string, string> = {
  BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED: "Rompimento ainda precisa confirmar. Aguardando reteste ou mais um candle fechando fora do nivel.",
  BREAKOUT_RETEST_REQUIRED_FOR_FULL: "Rompimento forte, mas sem reteste. Entrada cheia espera confirmacao.",
  BREAKOUT_MOMENTUM_CONFIRMATION_REQUIRED: "Rompimento sem forca suficiente. Falta volume ou impulso.",
  BREAKOUT_SCOUT_NEEDS_MOMENTUM_AND_STRUCTURE: "Para scout de rompimento, falta rompimento com forca.",
  REVERSAL_SWEEP_RECLAIM_REQUIRED: "Reversao ainda sem varredura e retomada do nivel.",
  REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION: "Reversao sem varredura de liquidez.",
  REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION: "Reversao sem mudanca clara de estrutura.",
  TREND_PULLBACK_OR_BOS_REQUIRED: "Tendencia existe, mas falta pullback saudavel ou BOS claro.",
  TREND_NOT_VALIDATED: "Tendencia em observacao, mas ainda sem validacao suficiente para entrada.",
  TREND_VOLUME_CONFIRMATION_WEAK: "Tendencia boa, mas volume ainda fraco.",
  TREND_TIMING_CONTEXT_REQUIRED: "Tendencia boa, mas timing ainda nao esta ideal.",
  TREND_SCOUT_NEEDS_STRUCTURE_OR_EARLY_MOVE: "Para scout de continuacao, falta estrutura ou movimento nascendo claro.",
  MANIPULATION_RISK_SCOUT_BLOCKED: "Risco alto de manipulacao/fakeout. Scout bloqueado.",
  SQUEEZE_IS_WATCHLIST_ONLY: "Mercado comprimido. Entrada so depois da expansao.",
  SQUEEZE_WAIT_EXPANSION: "Compressao detectada. Falta romper para entrar.",
  MOMENTUM_CONTINUATION_WATCH: "Movimento forte em andamento. Monitorar pullback, aceitacao ou scout pequeno.",
  MOMENTUM_CONTINUATION_WATCH_LONG: "Alta forte em andamento. Monitorar pullback, aceitacao ou scout pequeno.",
  MOMENTUM_CONTINUATION_WATCH_SHORT: "Queda forte em andamento. Monitorar pullback, aceitacao ou scout pequeno.",
  MOMENTUM_EXTENDED_REDUCED_SCOUT_ONLY: "Movimento ja esticado, mas tendencia segue viva. Se entrar, apenas scout pequeno.",
  FAST_MOMENTUM_LANE_SCOUT_ONLY: "Movimento nascendo no 15m. Primeiro so entrada pequena.",
  EARLY_MOVE_RADAR_PROMOTION: "Movimento nascendo. Radar vai observar e so permite scout pequeno se aparecer gatilho real.",
  early_move_context: "Movimento nascendo a favor da tese.",
  early_move_scout_context: "Movimento nascendo. Pode permitir scout pequeno se o risco compensar.",
  early_move_watch_candidate: "Movimento nascendo. Radar vai monitorar antes de entrar.",
  LATE_ENTRY_SEVERE: "Entrada muito atrasada. Preco ja escapou da zona ideal.",
  LATE_ENTRY_WARNING_RISK_USED: "Preco ja andou um pouco desde o ponto ideal. Se entrar, precisa ser menor.",
  LATE_ENTRY_WARNING_ATR_USED: "Preco ja afastou um pouco pelo ATR. Se entrar, precisa ser menor.",
  LATE_ENTRY_SEVERE_RISK_EXCEEDED: "Entrada muito atrasada pelo risco. Melhor esperar pullback.",
  LATE_ENTRY_SEVERE_ATR_EXCEEDED: "Entrada muito atrasada pelo ATR. Melhor esperar pullback.",
  ENTRY_TOO_LATE_WAIT_PULLBACK: "Preco ja andou demais. O Nexus deve esperar pullback em vez de perseguir.",
  ENTRY_SLIGHTLY_LATE_REDUCED_SIZE: "Entrada um pouco atrasada. O Nexus reduz para scout pequeno.",
  EARLY_CONTINUATION_SCOUT_ONLY: "Movimento nascendo a favor da tendencia. Primeiro entra pequeno.",
  REVERSAL_WAIT_CONFIRMATION: "Reversao ainda precisa confirmar. Nao afrouxar entrada contra tendencia.",
  PREFILTER_REVERSAL_FORMING_WATCH: "Preco esticado perdendo forca. Radar vai vigiar uma possivel virada, ainda sem entrada.",
  early_continuation_scout_timing: "Timing cedo de continuacao. Pode liberar entrada pequena.",
  ROUTE_SCORE_PRESERVED_FOR_RADAR: "A leitura especifica desta oportunidade segue valida. O score geral nao vai apagar o acompanhamento.",
  entry_slightly_late_reduced_size: "Timing um pouco atrasado. Usar tamanho menor.",
  ENTRY_AWAY_FROM_OPERATIONAL_ZONE: "Preco longe da zona operacional.",
  EXTENDED_FROM_OPERATIONAL_ZONE: "Preco esticado em relacao a zona operacional.",
  EXTENDED_FROM_ORDER_BLOCK: "Preco esticado em relacao ao order block.",
  RANGE_OR_LOW_EDGE_NO_TRADE: "Mercado lateral sem vantagem clara. Melhor nao operar agora.",
  RANGE_SCOUT_NEEDS_EDGE_OR_RECLAIM: "Range so permite scout perto da borda ou com retomada.",
  HARD_CHOP_REGIME: "Mercado muito baguncado. Melhor ficar fora.",
  ONE_MINUTE_SWEEP_RECLAIM_REQUIRED: "Falta confirmacao no 1m: varrer liquidez e retomar o nivel.",
  SCOUT_PLAN_NOT_READY: "Scout ainda nao esta pronto.",
  SCOUT_NEEDS_TRIGGER_CONTEXT: "Scout precisa de um gatilho minimo.",
  PREFILTER_SCOUT_CANDIDATE: "Pre-filtro marcou como oportunidade pequena para monitorar.",
  PREFILTER_MARKED_WATCH_CANDIDATE: "Pre-filtro marcou para monitoramento.",
  SCOUT_TRIGGER_CONFIRMED: "Scout confirmado com risco reduzido.",
  SCOUT_CANDIDATE_WATCH: "Oportunidade em formação. O Nexus está aguardando um gatilho para entrada pequena.",
  SCOUT_READY_WITH_SOFT_BLOCKERS: "Entrada pequena liberada, pois os bloqueios restantes são leves.",
  SCOUT_READY_BEFORE_FULL_VOLUME: "Entrada pequena liberada antes da confirmação completa de volume.",
  SCOUT_READY_WITH_REDUCED_RR: "Entrada pequena liberada; o retorno ainda não justifica tamanho cheio.",
  SCOUT_ENTRY_READY: "Entrada pequena pronta com risco reduzido.",
  EXECUTION_PLAN_READY: "Entrada cheia pronta conforme o plano.",
  KEY_LEVEL_NOT_BROKEN: "O preço ainda não rompeu o nível que ativa a tese.",
  PATTERN_STILL_FORMING: "O padrão ainda está se formando; falta confirmação.",
  PATTERN_NEEDS_RETEST_OR_ACCEPTANCE: "O rompimento precisa de reteste ou aceitação antes da entrada.",
  THESIS_INVALIDATED: "A tese foi invalidada pelo preço.",
  MICRO_SCOUT_SMALL_SIZE: "Micro scout: entrada bem pequena para testar movimento nascendo.",
  SOFT_BLOCKERS_REDUCED_TO_MICRO_SCOUT: "Havia bloqueio leve, então o Nexus reduziu para micro scout.",
  HYBRID_TRIGGER_CONFIRMED: "Gatilho confirmado.",
  SCOUT_DAILY_LIMIT_REACHED: "Limite diário de scouts atingido.",
  SCOUT_PAUSED_AFTER_TWO_LOSSES: "Scout pausado temporariamente após dois scouts seguidos no prejuízo.",
  SCREENSHOT_VISUAL_ONLY_API_REQUIRED: "Print analisado apenas como apoio visual. Precisa confirmar com candles reais antes de operar.",
  SCREENSHOT_API_VALIDATION: "Print comparado com candles reais.",
  SCREENSHOT_VISUAL_ONLY: "Análise por print, sem execução automática.",
  VALIDACAO_API_FALHOU: "Não foi possível validar o print com a API agora.",
  HTF_AGAINST_REDUCED_SCOUT_ONLY: "Contra o 4H, mas com sinais de reversão. Apenas scout pequeno.",
  BTC_MIXED_AGAINST_REDUCE_SIZE: "BTC parcialmente contra. Se entrar, precisa ser pequeno.",
  BTC_STRONG_AGAINST_BLOCK: "BTC totalmente contra. Entrada bloqueada.",
  SCORE_BELOW_DIRECTIONAL_MINIMUM: "Score direcional abaixo do mínimo.",
  SCORE_BELOW_THRESHOLD: "Score abaixo do mínimo exigido.",
  DIRECTIONAL_SCORE_TOO_LOW: "Forca direcional baixa.",
  DIRECTIONAL_EDGE_TOO_SMALL: "Vantagem direcional pequena demais.",
  NO_DIRECTIONAL_CANDIDATE: "Nenhum lado ficou forte o bastante.",
  NO_DIRECTIONAL_THESIS: "Sem tese direcional clara.",
  NOT_EXECUTABLE_STAGE: "Ainda não chegou na etapa de entrada.",
  NO_DIRECTION: "Sem direção clara.",
  NO_TRADE: "Sem operação agora.",
  RANGE_PREMOVEMENT_NO_EXECUTION: "Lateralização em pré-movimento. Monitorar, sem entrada automática.",
  RANGE_STRUCTURE: "Estrutura lateral.",
  RANGING_STRUCTURE: "Estrutura lateral.",
  RANGE_LOW_STRUCTURE_DATA: "Dados de estrutura insuficientes para confirmar o range.",
  RANGE_COMPRESSION_NO_STRUCTURAL_ADVANCE: "Compressão sem avanço estrutural claro.",
  RANGE_NO_DIRECTIONAL_STRUCTURE: "Lateralização sem estrutura direcional.",
  NO_CLOSE_OUTSIDE_RANGE: "Preço ainda não fechou fora do range.",
  AGAINST_ASSET_4H_TREND: "Ativo contra a tendência do 4H.",
  MTF_CONFLICT_BLOCKED_STRICT_REVERSAL: "Timeframes brigando entre si. Entrada bloqueada.",
  NEWS_GUARD_BLOCKED: "Notícia importante perto do horário. Melhor esperar.",
  RISK_GUARD_BLOCKED: "Gestão de risco bloqueou a entrada.",
  REGIME_EXECUTION_SCORE_LOW: "Regime ainda com nota baixa para execução.",
  MAX_CONCURRENT_TRADES_REACHED: "Limite de trades simultâneos atingido.",
  CORRELATION_GUARD_ACTIVE: "Risco de correlação alto. Muitas moedas parecidas no mesmo lado.",
  STRUCTURAL_STOP_TOO_WIDE: "Stop ficou longe demais.",
  TARGET_ZONE_RR_TOO_LOW: "Alvo perto demais para compensar o risco.",
  TP1_MATHEMATICAL_NOT_EXECUTABLE: "TP1 matemático sem alvo estrutural. Não executa automaticamente.",
  MATHEMATICAL_TP_NOT_EXECUTABLE: "Alvo matemático sem alvo estrutural. Não executa automaticamente.",
  FULL_ENTRY_SCORE_RANGE: "Score já está alto; entrada cheia precisa confirmação completa.",
  RANGE_NEEDS_EXTREME_OR_SWEEP: "Range precisa estar perto da borda ou ter varredura de liquidez.",
  WEAK_SMC_LIFECYCLE: "SMC fraco ou já mitigado.",
  INSUFFICIENT_CLOSED_CANDLES: "Candles fechados insuficientes para analisar com segurança.",
  INSUFFICIENT_STRUCTURE_DATA: "Dados de estrutura insuficientes.",
  EXECUTION_ENGINE_NOT_READY: "Motor de execução ainda não liberou entrada.",
  SIGNAL_NOT_EXECUTABLE: "Sinal técnico existe, mas ainda não está executável.",
  EXECUTION_BLOCKED: "Execução bloqueada por filtro de segurança.",
  EXECUTOR_REJECTED: "Executor recusou a ordem.",
  EXECUTION_DISABLED_FOR_CALL: "Execução desabilitada nesta chamada.",
  EXECUTABLE_SUPPRESSED_BY_COOLDOWN: "Entrada pronta repetida. O painel segurou para evitar sinal duplicado.",
  EXECUTABLE_SUPPRESSED_BY_COOLDWON: "Entrada pronta repetida. O painel segurou para evitar sinal duplicado.",
  BOT_INACTIVE: "Nexus desligado. O sinal não foi executado.",
  SCORE_BELOW_RADAR_MINIMUM_GRACE: "Score caiu abaixo do mínimo. O Radar está dando mais uma chance.",
  SCORE_BELOW_RADAR_MINIMUM_GRACE_EXPIRED: "Score ficou fraco por tempo demais. O Radar tirou da lista.",
  BLOQUEIO_NAO_MAPEADO: "Bloqueio sem categoria clara.",
  MOTIVO_NAO_MAPEADO: "Motivo ainda não mapeado.",
  BLOCKED_OR_REJECTED: "Bloqueado ou rejeitado antes da entrada.",
  CONFLUENCIA_INSUFICIENTE: "Faltou confluência para entrada.",
  WAITING_ACCEPTANCE_OR_MICROSTRUCTURE: "Aguardando aceitação del movimento ou microestrutura melhor.",
  VOLUME_OR_FLOW_NOT_CONFIRMED: "Falta volume ou fluxo confirmando.",
  RISK_REWARD_TOO_LOW: "Risco/retorno ainda fraco.",
  STRUCTURAL_TARGET_REQUIRED: "Falta alvo estrutural confiável.",
};

const STATE_LABELS: Record<string, string> = {
  WATCHING: "Monitorando",
  WAIT_BREAK: "Aguardando rompimento",
  WAIT_PATTERN_CONFIRMATION: "Padrão em formação",
  WAIT_RETEST: "Aguardando reteste",
  WAIT_ACCEPTANCE: "Aguardando aceitação",
  WAIT_VOLUME: "Falta volume",
  WAIT_RR: "Falta RR",
  WAIT_SCORE_RECOVERY: "Aguardando score",
  SCOUT_CANDIDATE: "Candidato a scout",
  SCOUT_READY: "Scout pronto",
  READY_TO_EXECUTE: "Entrada cheia pronta",
  EXECUTABLE: "Entrada pronta",
  ENTRY: "Ponto de entrada",
  SETUP: "Setup em formacao",
  BLOCKED: "Bloqueado",
  NEUTRAL: "Neutro",
  VALID: "Valido",
  WATCH: "Monitorar",
  INVALID: "Invalido",
  TREND: "Tendencia",
  REVERSAL: "Reversao",
  BREAKOUT: "Rompimento",
  SQUEEZE: "Compressao",
  RANGE: "Lateralizacao",
  LONG_CONTINUATION: "Compra a favor da tendencia",
  SHORT_CONTINUATION: "Venda a favor da tendencia",
  LONG_REVERSAL: "Compra de reversao",
  SHORT_REVERSAL: "Venda de reversao",
  LONG_BREAKOUT: "Compra no rompimento",
  SHORT_BREAKOUT: "Venda no rompimento",
  WATCHLIST_PRE_BREAKOUT: "Monitorar pre-rompimento",
  WAIT_CONFIRMATION: "Aguardar confirmacao",
  CONTEXT_BLOCKED: "Bloqueado pelo contexto",
  INVALIDATED: "Tese invalidada",
};

export function humanizeDecisionReason(reason?: string | null): string {
  const raw = String(reason || "").trim();
  if (!raw) return "";
  if (REASON_LABELS[raw]) return REASON_LABELS[raw];

  const scoreAlpha = raw.match(/^SCORE_BELOW_ALPHA_ENTRY_(\d+)$/);
  if (scoreAlpha) return `Score abaixo do minimo para entrada cheia (${scoreAlpha[1]}).`;

  const scoreMicroScout = raw.match(/^SCORE_BELOW_MICRO_SCOUT_(\d+)$/);
  if (scoreMicroScout) return `Score abaixo do minimo ate para micro scout (${scoreMicroScout[1]}).`;

  const scoreScout = raw.match(/^SCORE_BELOW_SCOUT_(\d+)$/);
  if (scoreScout) return `Score abaixo do minimo para scout (${scoreScout[1]}).`;

  const scoutTrigger = raw.match(/^SCOUT_TRIGGER_SCORE_BELOW_(\d+)$/);
  if (scoutTrigger) return `Scout quase pronto, mas gatilho abaixo de ${scoutTrigger[1]}.`;

  const hybridTrigger = raw.match(/^HYBRID_TRIGGER_SCORE_BELOW_([A-Z_]+)_(\d+)$/);
  if (hybridTrigger) return `Gatilho ainda fraco para este regime. Minimo esperado: ${hybridTrigger[2]}.`;

  const watchableRegime = raw.match(/^regime_(trend|breakout|reversal|squeeze|range)_watchable$/i);
  if (watchableRegime) return "Regime pode ser monitorado, mas ainda nao e entrada.";

  const lowerReasonLabels: Record<string, string> = {
    range_extreme_or_sweep_context: "Range em borda ou com varredura. Pode virar scout.",
    scout_candidate: "Candidato a scout.",
    prefilter_scout_candidate: "Pre-filtro encontrou oportunidade pequena para monitorar.",
    prefilter_marked_watch_candidate: "Pre-filtro marcou para monitoramento.",
    partial_flow_context: "Fluxo parcial apareceu.",
    timing_watchable: "Timing já pode ser observado.",
    structural_target_visible: "Alvo estrutural visível.",
    score_near_scout_but_waiting_trigger: "Score perto de scout, mas ainda falta gatilho.",
  };
  const lowerKey = raw.toLowerCase();
  if (lowerReasonLabels[lowerKey]) return lowerReasonLabels[lowerKey];

  if (/BTC Risk-Off/i.test(raw)) return "BTC está contra o long em altcoin. Melhor reduzir risco ou esperar.";
  if (/BTC Risk-On/i.test(raw)) return "BTC está contra o short em altcoin. Melhor reduzir risco ou esperar.";
  if (/Trend continuation and reversal/i.test(raw)) return "Tendência e reversão apareceram juntas. O Nexus precisa escolher o contexto dominante.";
  if (/Compression is transitioning into breakout/i.test(raw)) return "Compressão está virando rompimento. Precisa confirmar fechamento ou reteste.";
  if (/Sideways regime is strong/i.test(raw)) return "Lateralização forte reduziu a confiança direcional.";
  if (/Timeframe stack is not clean/i.test(raw)) return "Timeframes não estão alinhados para entrada direcional.";

  const normalizedRaw = raw.toUpperCase().replace(/[_-]+/g, " ");
  const combinedParts: string[] = [];
  if (/EXECUTABLE\s+SUPPRESSED\s+BY\s+(COOLDOWN|COOLDWON)/.test(normalizedRaw)) {
    combinedParts.push("entrada pronta repetida");
  }
  if (/SCORE\s+BELOW\s+DIRECTIONAL\s+MINIMUM/.test(normalizedRaw)) {
    combinedParts.push("score direcional abaixo do minimo");
  }
  if (/RANG(ING|IN)\s+STRUCTURE/.test(normalizedRaw)) {
    combinedParts.push("estrutura lateral");
  }
  if (combinedParts.length > 0) {
    const phrase = combinedParts.join("; ");
    return `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)}.`;
  }

  const wordLabels: Record<string, string> = {
    executable: "entrada pronta",
    suppressed: "segurada",
    by: "por",
    cooldown: "pausa anti-repetição",
    cooldwon: "pausa anti-repetição",
    score: "score",
    below: "abaixo",
    directional: "direcional",
    minimum: "mínimo",
    ranging: "lateralização",
    rangin: "lateralização",
    range: "lateralização",
    structure: "estrutura",
    no: "sem",
    trade: "operação",
    not: "não",
    ready: "pronto",
    weak: "fraco",
    flow: "fluxo",
    target: "alvo",
    stop: "stop",
    risk: "risco",
    reward: "retorno",
  };
  const tokens = raw.split(/[_\s-]+/).filter(Boolean);
  if (tokens.length > 1 && tokens.some((token) => wordLabels[token.toLowerCase()])) {
    const phrase = tokens.map((token) => wordLabels[token.toLowerCase()] || token.toLowerCase()).join(" ");
    return `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)}.`;
  }

  return raw.split("_").join(" ").toLowerCase().replace(/^\w/, (letter) => letter.toUpperCase());
}

export function humanizePublicDecisionReason(reason?: string | null, fallback = "Aguardando confirmação do mercado."): string {
  const raw = String(reason || "").trim();
  if (!raw) return fallback;

  const isKnownCode = Boolean(REASON_LABELS[raw])
    || /^SCORE_BELOW_(?:ALPHA_ENTRY|MICRO_SCOUT|SCOUT)_\d+$/.test(raw)
    || /^SCOUT_TRIGGER_SCORE_BELOW_\d+$/.test(raw)
    || /^HYBRID_TRIGGER_SCORE_BELOW_[A-Z_]+_\d+$/.test(raw)
    || /^regime_(?:trend|breakout|reversal|squeeze|range)_watchable$/i.test(raw)
    || ["range_extreme_or_sweep_context", "scout_candidate", "prefilter_scout_candidate", "prefilter_marked_watch_candidate", "partial_flow_context", "timing_watchable", "structural_target_visible", "score_near_scout_but_waiting_trigger"].includes(raw.toLowerCase());
  const looksLikeCode = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(raw)
    || /\b(?:HTTP\s*\d{3}|TypeError|ReferenceError|SyntaxError|undefined|null|NaN|Failed to fetch|ECONN[A-Z]+|internal server error|invalid json|request failed|unauthorized|forbidden)\b/i.test(raw)
    || /https?:\/\/|\/(?:api|v\d+)\//i.test(raw);
  if (looksLikeCode && !isKnownCode) return fallback;

  const translated = humanizeDecisionReason(raw);
  if (/\b(?:HTTP\s*\d{3}|TypeError|ReferenceError|SyntaxError|undefined|null|NaN|Failed to fetch|ECONN[A-Z]+|internal server error|invalid json|request failed|unauthorized|forbidden)\b/i.test(translated) || /https?:\/\/|\/(?:api|v\d+)\//i.test(translated)) return fallback;
  return translated || fallback;
}

export function humanizeWatcherState(state?: string | null): string {
  const raw = String(state || "").trim();
  return STATE_LABELS[raw] || humanizeDecisionReason(raw);
}
