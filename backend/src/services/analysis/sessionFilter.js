/**
 * ═══════════════════════════════════════════════════════
 *   SESSION FILTER — Filtro de Sessões de Mercado
 *
 *   Fundamentação: Atividade institucional em crypto
 *   concentra-se durante London Open e NY Open.
 *   Sinais fora dessas janelas têm maior probabilidade
 *   de serem ruído (baixa liquidez, spreads maiores).
 *
 *   Referência: ICT - Inner Circle Trader methodology
 *   + melhores práticas SMC 2024/2025
 * ═══════════════════════════════════════════════════════
 */

// ── Definição das Sessões (UTC) ────────────────────────
export const SESSIONS = {
  ASIA: {
    name: 'Sessão Asiática',
    start: 0,   // 00:00 UTC
    end: 5,     // 05:00 UTC
    quality: 'low',
    emoji: '🌏',
    description: 'Baixa liquidez institucional. Spreads elevados.',
    scorePenalty: -1.0,
  },
  LONDON: {
    name: 'London Open',
    start: 7,   // 07:00 UTC
    end: 12,    // 12:00 UTC
    quality: 'high',
    emoji: '🇬🇧',
    description: 'Maior concentração de atividade institucional do dia.',
    scoreBonus: 1.5,
  },
  OVERLAP: {
    name: 'London / NY Overlap',
    start: 12,  // 12:00 UTC
    end: 16,    // 16:00 UTC
    quality: 'highest',
    emoji: '⚡',
    description: 'Janela de maior liquidez do dia. Melhor momento para trades.',
    scoreBonus: 2.0,
  },
  NEW_YORK: {
    name: 'New York Open',
    start: 16,  // 16:00 UTC
    end: 20,    // 20:00 UTC
    quality: 'high',
    emoji: '🗽',
    description: 'Alta atividade. Movimentos importantes após abertura de NY.',
    scoreBonus: 1.0,
  },
  DEAD_ZONE: {
    name: 'Dead Zone',
    start: 20,  // 20:00 UTC
    end: 24,    // 24:00 UTC
    quality: 'low',
    emoji: '😴',
    description: 'Baixa liquidez. Evitar novos trades.',
    scorePenalty: -1.5,
  },
};

/**
 * Retorna a sessão atual com base na hora UTC
 * @returns {object} sessão atual com quality, bonus/penalty, nome, emoji
 */
export function getCurrentSession(utcHour = null) {
  const hour = utcHour ?? new Date().getUTCHours();

  for (const [key, session] of Object.entries(SESSIONS)) {
    if (hour >= session.start && hour < session.end) {
      return { key, ...session };
    }
  }

  // Fallback (não deve acontecer, mas cobre 00h)
  return { key: 'ASIA', ...SESSIONS.ASIA };
}

/**
 * Retorna o ajuste de score para o horário atual
 * Positivo = bônus | Negativo = penalidade
 * @returns {number}
 */
export function getSessionScoreAdjustment() {
  const session = getCurrentSession();
  return session.scoreBonus ?? session.scorePenalty ?? 0;
}

/**
 * Verifica se o horário atual é adequado para abrir trades
 * @param {object} options
 * @param {boolean} options.strict - Se true, bloqueia em sessões de baixa qualidade
 * @returns {{ allowed: boolean, session: object, reason: string }}
 */
export function isGoodTradingTime({ strict = false } = {}) {
  const session = getCurrentSession();

  if (strict && session.quality === 'low') {
    return {
      allowed: false,
      session,
      reason: `${session.emoji} ${session.name}: ${session.description}`,
    };
  }

  return {
    allowed: true,
    session,
    reason: `${session.emoji} ${session.name} — ${session.description}`,
  };
}

/**
 * Retorna as próximas sessões do dia (para exibir no dashboard)
 */
export function getUpcomingSessions() {
  const hour = new Date().getUTCHours();
  const upcoming = [];

  for (const [key, session] of Object.entries(SESSIONS)) {
    if (session.start > hour) {
      const hoursUntil = session.start - hour;
      upcoming.push({
        key,
        ...session,
        hoursUntil,
        startsAt: `${String(session.start).padStart(2, '0')}:00 UTC`,
      });
    }
  }

  return upcoming.sort((a, b) => a.start - b.start);
}

export const sessionFilter = {
  getCurrentSession,
  getSessionScoreAdjustment,
  isGoodTradingTime,
  getUpcomingSessions,
  SESSIONS,
};
