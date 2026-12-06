// Evidência desatualizada continua sendo risco não resolvido, nunca prova de segurança.
export const SECURITY_EVIDENCE_MAX_AGE_MS = 12 * 60 * 60 * 1000;

function timestamp(value) {
  if (typeof value !== 'string' || !value.endsWith('Z')) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function identity(value) {
  if (!value || typeof value.chainId !== 'string' || !value.chainId || typeof value.contractAddress !== 'string' || !value.contractAddress) return null;
  const chainId = value.chainId.trim().toLowerCase();
  const address = value.contractAddress.trim();
  if (!chainId || !address) return null;
  return `${chainId}:${/^0x[0-9a-f]+$/i.test(address) ? address.toLowerCase() : address}`;
}

/**
 * A resolução somente é aceita por verificador confiável injetado no servidor.
 * Uma nova resposta negativa de fornecedor não refuta, por si, alerta anterior.
 */
export function evaluateSecurityEvidence({ alert, resolution, now = new Date(), maxAgeMs = SECURITY_EVIDENCE_MAX_AGE_MS, verifyResolution } = {}) {
  const nowMs = now instanceof Date ? now.getTime() : NaN;
  const alertIdentity = identity(alert?.identity);
  const observedMs = timestamp(alert?.observedAt);
  if (!alertIdentity || typeof alert?.id !== 'string' || !alert.id || alert?.confirmed !== true || !alert?.source || observedMs === null || !Number.isFinite(nowMs) || observedMs > nowMs || !Number.isFinite(maxAgeMs) || maxAgeMs <= 0) {
    return { status: 'UNKNOWN', blocksPromotion: true, reason: 'INVALID_OR_UNVERIFIED_EVIDENCE' };
  }
  if (resolution) {
    const resolvedMs = timestamp(resolution.resolvedAt);
    const matches = resolution.kind === 'REFUTATION' && typeof resolution.evidenceId === 'string' && Boolean(resolution.evidenceId.trim()) && resolution.alertId === alert.id && identity(resolution.identity) === alertIdentity && resolvedMs !== null && resolvedMs >= observedMs && resolvedMs <= nowMs;
    let verified = false;
    if (matches && typeof verifyResolution === 'function') {
      try { verified = verifyResolution(resolution, alert) === true; } catch { verified = false; }
    }
    if (verified && nowMs - resolvedMs > maxAgeMs) return { status: 'EXPIRED_UNRESOLVED', blocksPromotion: true, reason: 'RESOLUTION_EXPIRED' };
    if (verified) return { status: 'REFUTED', blocksPromotion: false, reason: 'VERIFIED_RESOLUTION', resolvedAt: resolution.resolvedAt };
  }
  if (nowMs - observedMs > maxAgeMs) return { status: 'EXPIRED_UNRESOLVED', blocksPromotion: true, reason: 'REVALIDATION_REQUIRED' };
  return { status: 'ACTIVE', blocksPromotion: true, reason: 'CONFIRMED_ALERT' };
}
