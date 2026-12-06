import { humanizePublicDecisionReason } from "./decision-reasons";

const PUBLIC_SETUP_LABELS: Record<string, string> = {
  PULLBACK_LONG: "Correção em tendência de alta",
  PULLBACK_SHORT: "Correção em tendência de baixa",
  BULLISH_CONTINUATION: "Continuação de alta",
  BEARISH_CONTINUATION: "Continuação de baixa",
  TREND_CONTINUATION: "Continuação de tendência",
  BREAKOUT: "Rompimento em avaliação",
  BREAKOUT_RETEST: "Rompimento com reteste",
  BREAKDOWN: "Perda de suporte em avaliação",
  BULLISH_REVERSAL: "Possível reversão de alta",
  BEARISH_REVERSAL: "Possível reversão de baixa",
  REVERSAL: "Possível reversão",
  SQUEEZE: "Compressão de preço",
  RANGE: "Mercado lateral",
};

const PUBLIC_STAGE_LABELS: Record<string, string> = {
  WATCHING: "Em observação",
  PRE_MOVEMENT: "Movimento em observação",
  WAITING: "Aguardando confirmação",
  WAIT_CONFIRMATION: "Aguardando confirmação",
  WAIT_RETEST: "Aguardando reteste",
  SCOUT_CANDIDATE: "Oportunidade em avaliação",
  SCOUT_READY: "Gatilho inicial identificado",
  CONFIRMED: "Confirmação técnica identificada",
  SETUP: "Padrão em formação",
  ENTRY: "Entrada em validação",
  EXECUTABLE: "Plano liberado para revisão",
  READY_TO_EXECUTE: "Plano liberado para revisão",
  NO_TRADE: "Sem entrada validada",
  BLOCKED: "Entrada não liberada",
  INVALIDATED: "Tese invalidada",
};

const PUBLIC_ICO_VERDICTS: Record<string, string> = {
  MONITORAR: "Acompanhar",
  "AGUARDAR DADOS": "Dados insuficientes",
  "POTENCIAL - VALIDAR": "Pesquisa adicional",
  EVITAR: "Evitar até esclarecer os riscos",
  "ALTO RISCO": "Risco elevado",
  "RISCO CRITICO": "Risco elevado",
  "RISCO CRÍTICO": "Risco elevado",
  "DADOS INCOMPLETOS": "Dados insuficientes",
  CAUTELA: "Acompanhar com cautela",
  OPORTUNIDADE: "Projeto para pesquisa",
  "GEMA DETECTADA": "Projeto em análise",
  "ENTRAR FORTE": "Aguardar validação",
  "DESCARTADO AUTOMATICAMENTE": "Risco elevado; não avançar sem verificação",
};

const PUBLIC_CHECKLIST_STATUSES: Record<string, string> = {
  SIM: "Identificado no print",
  YES: "Identificado no print",
  TRUE: "Identificado no print",
  PASS: "Identificado no print",
  CONFIRMED: "Identificado no print",
  NAO: "Não identificado no print",
  "NÃO": "Não identificado no print",
  NO: "Não identificado no print",
  FALSE: "Não identificado no print",
  FAIL: "Não identificado no print",
  INCERTO: "Não foi possível confirmar",
  UNCERTAIN: "Não foi possível confirmar",
  UNKNOWN: "Não foi possível confirmar",
  PENDING: "Aguardando confirmação"
};

const TECHNICAL_ERROR_PATTERN = /(?:\b(?:TypeError|ReferenceError|SyntaxError|RangeError|AxiosError|FirebaseError|MongooseError|MongoServerError|MongoError)\b|\b(?:failed to fetch|fetch failed|networkerror|network error|request failed|failed to load resource|invalid json|unexpected token|cannot read properties|is not a function|internal server error|invalid token|jwt|unauthorized|forbidden)\b|\bHTTP(?:\s+Error)?\s*[:#-]?\s*\d{3}\b|\bstatus(?: code)?\s*[:#-]?\s*\d{3}\b|\b(?:ECONN[A-Z]+|ENOTFOUND|ETIMEDOUT|EAI_AGAIN)\b|https?:\/\/|\b(?:mongodb|redis|postgres):\/\/|\b(?:stack trace|uncaught exception|json\.parse|cors error)\b|\bundefined\b|\bNaN\b|\bauth\/[a-z0-9-]+\b|\/(?:api|v\d+)\/[^\s]*)/i;
const TECHNICAL_PUBLIC_CONTENT_PATTERN = /(?:^\s*[[{]|\b(?:TypeError|ReferenceError|SyntaxError|RangeError|stack trace|uncaught exception|payload|confidenceScore|riskScore|scoreConfigHash|proofHash)\b|\b(?:undefined|null|NaN|Infinity)\b|\b(?:score|confidence)\s*[:=]?\s*\d+(?:[.,]\d+)?\s*(?:\/\s*\d+|%)?|\b(?:chance|probabilidade|probability)\s+(?:de\s+)?(?:lucro|ganho|sucesso)?\s*\d{1,3}(?:[.,]\d+)?\s*%|\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b|https?:\/\/|\/(?:api|v\d+)\/)/i;

export function getUserFacingErrorMessage(error: unknown, fallback: string): string {
  const candidate = typeof error === "string"
    ? error
    : error && typeof error === "object" && "message" in error
      ? String((error as { message?: unknown }).message || "")
      : "";
  const message = candidate.trim();
  const machineCode = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(message);

  if (!message || message.length > 220 || message.includes("\n") || machineCode || /^\s*[[{]/.test(message) || /\bat\s+[\w.$]+\s*\(?[^\n]*:\d+:\d+\)?/i.test(message) || TECHNICAL_ERROR_PATTERN.test(message)) {
    return fallback;
  }

  return message;
}

export function getUserFacingPublicText(value: unknown, fallback: string): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > 900 || text.includes("\0") || TECHNICAL_PUBLIC_CONTENT_PATTERN.test(text)) {
    return fallback;
  }
  return text;
}

export function getUserFacingDecisionReason(reason: unknown, fallback: string): string {
  return humanizePublicDecisionReason(reason == null ? "" : String(reason), fallback);
}

export function getUserFacingSetupLabel(setup: unknown, fallback = "Setup em avaliação"): string {
  const raw = String(setup || "").trim();
  if (!raw) return fallback;
  return PUBLIC_SETUP_LABELS[raw.toUpperCase()] || getUserFacingDecisionReason(raw, fallback);
}

export function getUserFacingStageLabel(stage: unknown, fallback = "Em observação"): string {
  const raw = String(stage || "").trim();
  if (!raw) return fallback;
  return PUBLIC_STAGE_LABELS[raw.toUpperCase()] || getUserFacingDecisionReason(raw, fallback);
}

export function getUserFacingIcoVerdict(verdict: unknown): string {
  const raw = String(verdict || "").trim().toUpperCase();
  return PUBLIC_ICO_VERDICTS[raw] || "Análise inconclusiva; revise as evidências disponíveis";
}

export function getUserFacingChecklistStatus(status: unknown): string {
  const raw = String(status || "").trim().toUpperCase();
  return PUBLIC_CHECKLIST_STATUSES[raw] || "Não foi possível confirmar";
}
