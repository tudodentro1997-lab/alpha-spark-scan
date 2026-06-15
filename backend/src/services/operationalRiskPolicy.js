export const PRODUCTION_BLOCKED_ENTRY_UTC_HOURS = Object.freeze([11, 12, 23]);

export function getEntryTimeRiskBlock(timestamp = Date.now(), {
  blockedUtcHours = PRODUCTION_BLOCKED_ENTRY_UTC_HOURS
} = {}) {
  const date = timestamp instanceof Date ? timestamp : new Date(Number(timestamp));
  if (!Number.isFinite(date.getTime())) return null;

  const hour = date.getUTCHours();
  if (!blockedUtcHours.includes(hour)) return null;

  if (hour === 11 || hour === 12) {
    return {
      code: 'RISK_BLOCKED_UTC_11_13',
      reason: 'Bloqueio Horário de Risco (11:00 - 13:00 UTC). Evitando ruído institucional de abertura pré-NY.'
    };
  }

  return {
    code: 'RISK_BLOCKED_UTC_23_24',
    reason: 'Bloqueio Horário de Risco (23:00 - 24:00 UTC). Evitando baixa liquidez na virada diária.'
  };
}
