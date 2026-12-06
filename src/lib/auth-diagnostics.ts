export type AuthDiagnosticStage =
  | "google_login_started"
  | "google_provider_started"
  | "google_provider_succeeded"
  | "google_provider_failed"
  | "google_backend_sync_started"
  | "google_backend_sync_failed"
  | "google_post_started"
  | "google_post_network_error"
  | "google_post_response"
  | "google_post_rejected"
  | "google_post_accepted"
  | "auth_me_started"
  | "auth_me_network_error"
  | "auth_me_response"
  | "auth_me_rejected"
  | "auth_me_accepted";

type AuthDiagnosticDetails = {
  platform?: "web" | "native";
  status?: number;
  code?: unknown;
  requestId?: string | null;
};

const AUTH_DIAGNOSTIC_QUERY = "androsAuthDiag";
const SAFE_CODES = new Set([
  "AUTH_PROVIDER_UNAVAILABLE",
  "AUTH_REQUIRED",
  "AUTH_INVALID",
  "AUTH_ERROR",
  "DATABASE_UNAVAILABLE",
  "NETWORK_ERROR",
  "TIMEOUT",
  "auth/unauthorized-domain",
  "auth/popup-blocked",
  "auth/popup-closed-by-user",
  "auth/cancelled-popup-request",
  "auth/network-request-failed",
  "auth/operation-not-allowed",
  "auth/too-many-requests",
  "auth/invalid-credential",
  "auth/id-token-revoked",
  "auth/internal-error",
  "auth/insufficient-permission",
]);

const isEnabled = () => {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get(AUTH_DIAGNOSTIC_QUERY) === "1";
};

export const sanitizeAuthDiagnosticCode = (value: unknown) => {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const code = value.trim();
  return SAFE_CODES.has(code) ? code : "OTHER";
};

export const getAuthDiagnosticCode = (error: unknown) => {
  if (!error || typeof error !== "object") return undefined;
  const candidate = error as { code?: unknown; name?: unknown };
  if (typeof candidate.code === "string") return sanitizeAuthDiagnosticCode(candidate.code);
  if (candidate.name === "AbortError") return "TIMEOUT";
  if (candidate.name === "TypeError") return "NETWORK_ERROR";
  return undefined;
};

const safeRequestId = (value?: string | null) =>
  value && /^[a-zA-Z0-9_-]{8,64}$/.test(value) ? value : undefined;

export const recordAuthDiagnostic = (
  attemptId: string | null | undefined,
  stage: AuthDiagnosticStage,
  details: AuthDiagnosticDetails = {},
) => {
  if (!attemptId || !isEnabled()) return;

  const event: Record<string, string | number> = {
    attemptId,
    stage,
    at: new Date().toISOString(),
  };
  if (details.platform) event.platform = details.platform;
  if (Number.isInteger(details.status) && details.status! >= 100 && details.status! <= 599) {
    event.status = details.status!;
  }
  const code = sanitizeAuthDiagnosticCode(details.code);
  if (code) event.code = code;
  const requestId = safeRequestId(details.requestId);
  if (requestId) event.requestId = requestId;

  console.info("[ANDROS_AUTH_DIAG]", event);
};

export const beginAuthDiagnosticAttempt = (platform: "web" | "native") => {
  if (!isEnabled()) return null;
  const attemptId = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  recordAuthDiagnostic(attemptId, "google_login_started", { platform });
  return attemptId;
};
