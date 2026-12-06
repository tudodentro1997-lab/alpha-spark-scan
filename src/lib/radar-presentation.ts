export type RadarMovementTone = "positive" | "warning" | "neutral";

const REASON_LABELS: Record<string, string> = {
  TRADE_QUALITY_POOR: "Qualidade da operação ainda baixa",
  OPPORTUNITY_QUALITY_GATE: "A oportunidade ainda não passou pelos filtros de qualidade",
  missing_directional_order_block: "Confirmação direcional ainda incompleta",
  bullish_divergence_against_short: "Divergência de alta contrariando o cenário de queda",
  volatility_squeeze: "Compressão de volatilidade",
  SQUEEZE: "Compressão de volatilidade",
  discount_zone_short_penalty: "Preço em região desfavorável para entrada SHORT",
  forming_candlestick_contra_trend: "Padrão de candle contrário ao movimento principal",
  VOLUME_EXPANSION: "Expansão de volume",
  volume_expansion: "Expansão de volume",
  aligned_4h_bias: "Viés do 4H alinhado",
  aligned_1d_bias: "Viés diário alinhado",
  directional_fvg_present: "Desequilíbrio direcional presente",
  partial_flow_confirmation: "Fluxo parcial confirmando o movimento",
  key_level_nearby: "Nível técnico relevante próximo",
  timing_watchable: "Timing já pode ser acompanhado",
  regime_squeeze_watchable: "Compressão em observação",
  regime_trend_watchable: "Tendência em observação",
  early_move_watch_candidate: "Movimento em observação",
  SCOUT_CANDIDATE_WATCH: "Oportunidade em desenvolvimento",
  SCORE_BELOW_DIRECTIONAL_MINIMUM: "Confirmação direcional insuficiente",
  SCORE_BELOW_THRESHOLD: "A oportunidade ainda não atingiu o filtro mínimo",
  DIRECTIONAL_SCORE_TOO_LOW: "Força direcional ainda baixa",
  DIRECTIONAL_EDGE_TOO_SMALL: "Vantagem direcional ainda pequena",
  NO_DIRECTIONAL_SIGNAL: "Confirmação direcional ainda incompleta",
  NO_DIRECTIONAL_THESIS: "Ainda não há uma tese direcional clara",
  PLAN_EXECUTION_NOT_APPROVED: "O plano ainda não foi aprovado para entrada",
  DATA_QUALITY_BLOCKED: "Dados insuficientes para confirmar a entrada",
  RISK_GUARD_BLOCKED: "A guarda de risco bloqueou a entrada",
  ENTRY_TOO_LATE_WAIT_PULLBACK: "Entrada tardia; aguardando um pullback",
  LATE_ENTRY_BLOCKED: "Entrada tardia para o cenário atual",
  SCOUT_RR_TOO_LOW: "Risco/retorno insuficiente para um scout",
  POOR_RISK_REWARD: "Risco/retorno ainda insuficiente",
  LOW_RISK_REWARD_QUALITY: "Qualidade de risco/retorno ainda baixa",
  TARGET_ZONE_RR_TOO_LOW: "A relação entre risco e alvo ainda não compensa",
  THESIS_INVALIDATED: "A tese foi invalidada antes da entrada",
  SQUEEZE_WAIT_EXPANSION: "A compressão ainda aguardava expansão",
  SQUEEZE_IS_WATCHLIST_ONLY: "A compressão ainda era apenas de observação",
  REVERSAL_WAIT_CONFIRMATION: "A reversão ainda aguardava confirmação",
  REVERSAL_FORMING_WAIT_CONFIRMATION: "A reversão ainda aguardava confirmação",
  bullish_divergence_against_long: "Divergência de baixa contrariando o cenário de alta",
};

const BLOCKER_CODES = new Set([
  "TRADE_QUALITY_POOR",
  "OPPORTUNITY_QUALITY_GATE",
  "missing_directional_order_block",
  "bullish_divergence_against_short",
  "bullish_divergence_against_long",
  "discount_zone_short_penalty",
  "forming_candlestick_contra_trend",
  "SCORE_BELOW_DIRECTIONAL_MINIMUM",
  "SCORE_BELOW_THRESHOLD",
  "DIRECTIONAL_SCORE_TOO_LOW",
  "DIRECTIONAL_EDGE_TOO_SMALL",
  "NO_DIRECTIONAL_SIGNAL",
  "NO_DIRECTIONAL_THESIS",
  "PLAN_EXECUTION_NOT_APPROVED",
  "DATA_QUALITY_BLOCKED",
  "RISK_GUARD_BLOCKED",
  "ENTRY_TOO_LATE_WAIT_PULLBACK",
  "LATE_ENTRY_BLOCKED",
  "SCOUT_RR_TOO_LOW",
  "POOR_RISK_REWARD",
  "LOW_RISK_REWARD_QUALITY",
  "TARGET_ZONE_RR_TOO_LOW",
  "THESIS_INVALIDATED",
  "SQUEEZE_WAIT_EXPANSION",
  "SQUEEZE_IS_WATCHLIST_ONLY",
  "REVERSAL_WAIT_CONFIRMATION",
  "REVERSAL_FORMING_WAIT_CONFIRMATION",
]);

const STATUS_LABELS: Record<string, string> = {
  WATCHING: "Em observação",
  WAIT_BREAK: "Aguardando rompimento",
  WAIT_PATTERN_CONFIRMATION: "Aguardando confirmação do padrão",
  WAIT_RETEST: "Aguardando reteste",
  WAIT_ACCEPTANCE: "Aguardando aceitação do movimento",
  WAIT_VOLUME: "Aguardando confirmação de volume",
  WAIT_RR: "Aguardando melhor risco/retorno",
  WAIT_SCORE_RECOVERY: "Aguardando recuperação da leitura",
  WAIT_PULLBACK: "Aguardando melhor entrada",
  SCOUT_CANDIDATE: "Oportunidade em desenvolvimento",
  SCOUT: "Oportunidade em desenvolvimento",
  SCOUT_READY: "Próxima de confirmação",
  READY_TO_EXECUTE: "Confirmada",
  ENTRY_READY: "Confirmada",
  ENTRY: "Confirmada",
  TRIGGERED: "Confirmada",
  SHADOW_TRIGGER_CONFIRMED: "Confirmação observada em shadow",
  CONTEXT_BLOCKED: "Contexto bloqueado",
  ENTRY_TOO_LATE: "Entrada tardia",
  LATE_ENTRY_BLOCKED: "Entrada tardia",
  INVALIDATED: "Cenário invalidado",
  BLOCKED: "Sem entrada válida",
  ERROR: "Leitura indisponível",
  CANCELLED: "Cenário encerrado",
  EXPIRED: "Histórico encerrado",
  REVERSED: "Cenário revertido",
  DIRECTION_CHANGED: "Direção atual diferente do histórico",
  HISTORICAL: "Registro histórico",
  MONITORING: "Em observação",
};

const uniqueValues = (values: unknown[]) => [...new Set(
  (Array.isArray(values) ? values : [])
    .map((value) => typeof value === "object" && value !== null
      ? (value as Record<string, unknown>).code || (value as Record<string, unknown>).reason || (value as Record<string, unknown>).label
      : value)
    .map((value) => String(value || "").trim())
    .filter(Boolean)
)];

const reasonCode = (reason: unknown) => String(reason || "").trim().split(":", 1)[0].trim();

const addTerminalPunctuation = (value: string) => /[.!?]$/.test(value) ? value : `${value}.`;

function humanizeDetail(value: string) {
  const normalized = value.replace(/[_-]+/g, " ").trim();
  if (!normalized) return "";
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

/**
 * Presentation-only translation. It never changes the source code stored by
 * the Radar and never turns a missing historical reason into a new one.
 */
export function humanizeRadarReason(reason: unknown): string {
  const raw = String(reason || "").trim();
  if (!raw) return "";

  const code = reasonCode(raw);
  const label = REASON_LABELS[raw] || REASON_LABELS[code] || REASON_LABELS[code.toLowerCase()];
  if (label) {
    const detail = raw.slice(code.length).replace(/^\s*:\s*/, "").trim();
    if (detail && code === "forming_candlestick_contra_trend") {
      return addTerminalPunctuation(`${label}: ${humanizeDetail(detail)}`);
    }
    return addTerminalPunctuation(label);
  }

  // Human text already emitted by the backend should remain readable.
  if (/[\s]/.test(raw) && !/^[A-Z0-9_:-]+$/.test(raw)) return raw;

  const readable = raw
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .toLowerCase()
    .trim();
  return addTerminalPunctuation(readable.charAt(0).toUpperCase() + readable.slice(1));
}

export function isRadarBlockerReason(reason: unknown): boolean {
  const code = reasonCode(reason);
  return BLOCKER_CODES.has(code) || BLOCKER_CODES.has(code.toUpperCase()) || BLOCKER_CODES.has(code.toLowerCase());
}

export function classifyRadarReasons({
  reasons = [],
  evidence = [],
  blockers = [],
  inferBlockers = true,
}: { reasons?: unknown[]; evidence?: unknown[]; blockers?: unknown[]; inferBlockers?: boolean } = {}) {
  const legacy = uniqueValues(reasons);
  const explicitEvidence = uniqueValues(evidence);
  const explicitBlockers = uniqueValues(blockers);
  const historicalBlockers = explicitBlockers.length > 0
    ? explicitBlockers
    : inferBlockers ? legacy.filter(isRadarBlockerReason) : [];
  const blockerCodes = new Set(historicalBlockers.map(reasonCode));
  const evidenceSource = explicitEvidence.length > 0 ? explicitEvidence : legacy;
  const historicalEvidence = evidenceSource.filter((reason) => !blockerCodes.has(reasonCode(reason)));

  return {
    evidence: uniqueValues(historicalEvidence),
    blockers: uniqueValues(historicalBlockers),
  };
}

export function getRadarStatusLabel(status: unknown): string {
  const raw = String(status || "").trim().toUpperCase();
  return STATUS_LABELS[raw] || "Registro do Radar";
}

export function formatRadarPercent(value: unknown): string {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return `${number.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

export function getRadarMovementPresentation({
  direction,
  rawPriceChangePct,
  contextualMovePct,
  contextualMovement,
}: {
  direction?: string | null;
  rawPriceChangePct?: number | null;
  contextualMovePct?: number | null;
  contextualMovement?: string | null;
} = {}) {
  const raw = rawPriceChangePct == null ? NaN : Number(rawPriceChangePct);
  const contextual = contextualMovePct == null ? NaN : Number(contextualMovePct);
  const normalizedDirection = String(direction || "").toUpperCase();
  const hasRaw = Number.isFinite(raw);
  const hasContextual = Number.isFinite(contextual);
  const movement = String(contextualMovement || "").toUpperCase();
  const aligned = movement === "FAVORABLE"
    || (!movement && hasContextual && contextual > 0.05);
  const adverse = movement === "ADVERSE"
    || (!movement && hasContextual && contextual < -0.05);
  const flat = !aligned && !adverse;
  const arrow = hasRaw && raw < -0.005 ? "↓" : hasRaw && raw > 0.005 ? "↑" : "→";
  const value = hasRaw ? `${arrow} ${formatRadarPercent(Math.abs(raw))}` : "—";
  const scenario = normalizedDirection === "LONG" || normalizedDirection === "SHORT"
    ? normalizedDirection
    : "observado";

  return {
    hasValue: hasRaw,
    rawPriceChangePct: hasRaw ? raw : null,
    contextualMovePct: hasContextual ? contextual : null,
    value,
    tone: (aligned ? "positive" : adverse ? "warning" : "neutral") as RadarMovementTone,
    icon: aligned ? "check" : adverse ? "warning" : "neutral",
    alignmentLabel: aligned
      ? `Movimento alinhado ao cenário ${scenario}`
      : adverse
        ? `Movimento contrário ao cenário ${scenario}`
        : `Movimento praticamente estável em relação ao cenário ${scenario}`,
    ariaLabel: hasRaw
      ? `${value}. ${aligned ? "Movimento alinhado ao cenário." : adverse ? "Movimento contrário ao cenário." : "Movimento praticamente estável."}`
      : "Variação desde a detecção indisponível.",
    isAligned: aligned,
    isAdverse: adverse,
    isFlat: flat,
  };
}
