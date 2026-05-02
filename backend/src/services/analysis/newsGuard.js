import axios from 'axios';
import logger from '../../utils/logger.js';

/**
 * ============================================================
 * NEWS GUARD — Filtro de Calendário Econômico
 * ============================================================
 * Bloqueia operações automáticas durante janelas de alta volatilidade
 * causadas por eventos macro (FOMC, CPI, NFP, PIB, etc.)
 *
 * Fonte: Investing.com XML feed (gratuito, sem chave de API)
 * Fallback: Bloqueio por horários fixos de alto risco (determinístico)
 *
 * JANELA DE PROTEÇÃO: ±15 minutos ao redor de cada evento
 * ============================================================
 */

// Horários e dias fixos de alto risco (UTC) — fallback determinístico
// Atualizado com base no calendário típico dos eventos que mais movem o mercado
const HIGH_IMPACT_WINDOWS = [
  // Toda primeira sexta-feira do mês (NFP — Payroll EUA): 13:30 UTC
  { type: 'NFP', weekday: 5, hour: 13, minute: 30, isMonthly: true, week: 1 },
  // CPI EUA — tipicamente 2ª quarta/terça do mês: 13:30 UTC
  { type: 'CPI', weekday: 3, hour: 13, minute: 30, isMonthly: true, week: 2 },
  // FOMC Meeting / Fed Rate Decision — tipicamente na quarta: 19:00 UTC
  { type: 'FOMC', weekday: 3, hour: 19, minute: 0, isMonthly: false, isQuarterly: true },
];

const CACHE_DURATION_MS = 4 * 60 * 60 * 1000; // 4 horas
const WINDOW_MINUTES = 15; // Bloqueio ±15 min

class NewsGuard {
  constructor() {
    this.cache = { events: [], timestamp: 0 };
  }

  /**
   * Verifica se o momento atual está em uma "Janela de Risco"
   * @returns {{ blocked: boolean, reason: string, minutesToClear: number }}
   */
  async isMarketSafeToTrade() {
    const now = new Date();

    // Tenta buscar eventos reais da API
    let events = await this._fetchEvents();

    // Verifica se o horário atual está em uma janela de risco de evento real
    for (const event of events) {
      const eventTime = new Date(event.time);
      const diffMinutes = (eventTime - now) / 60000;

      // Dentro da janela de proteção (antes ou logo depois do evento)
      if (diffMinutes >= -WINDOW_MINUTES && diffMinutes <= WINDOW_MINUTES) {
        logger.warn(`[NEWS GUARD] 🚨 BLOQUEADO — Evento "${event.title}" em ${diffMinutes.toFixed(0)} min`);
        return {
          blocked: true,
          reason: `Evento de alto impacto: "${event.title}" — Janela de proteção ativa (${diffMinutes > 0 ? `em ${diffMinutes.toFixed(0)} min` : `há ${Math.abs(diffMinutes).toFixed(0)} min`})`,
          minutesToClear: Math.max(0, diffMinutes + WINDOW_MINUTES).toFixed(0)
        };
      }
    }

    // Fallback: verifica janelas fixas por hora/dia da semana
    const fixedCheck = this._checkFixedWindows(now);
    if (fixedCheck.blocked) {
      logger.warn(`[NEWS GUARD] 🚨 BLOQUEADO (janela fixa) — ${fixedCheck.reason}`);
      return fixedCheck;
    }

    return { blocked: false, reason: 'Mercado seguro para operar', minutesToClear: 0 };
  }

  /**
   * Busca eventos de alto impacto via API pública do Investing.com Calendar
   * Se falhar, retorna lista vazia e o fallback determinístico assume o controle.
   */
  async _fetchEvents() {
    const now = Date.now();
    // Cache válido: reutiliza
    if (this.cache.events.length > 0 && (now - this.cache.timestamp) < CACHE_DURATION_MS) {
      return this.cache.events;
    }

    try {
      // API gratuita do Tradingeconomics para calendário econômico
      // Documentação: https://tradingeconomics.com/api/
      const today = new Date().toISOString().split('T')[0];
      const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];

      const response = await axios.get('https://api.tradingeconomics.com/calendar', {
        params: {
          c: process.env.TRADING_ECONOMICS_API_KEY || null,
          d1: today,
          d2: tomorrow,
          importance: '3', // Apenas eventos de impacto ALTO (nível 3)
          country: 'united states', // Foco nos EUA (maior impacto em cripto)
        },
        timeout: 8000,
      });

      if (Array.isArray(response.data)) {
        const highImpactEvents = response.data
          .filter(e => e.Importance === 3 || e.importance === 'high')
          .map(e => ({
            title: e.Event || e.event,
            time: e.Date || e.date,
            country: e.Country || e.country,
            importance: 'high',
          }));

        this.cache = { events: highImpactEvents, timestamp: now };
        logger.info(`[NEWS GUARD] ✅ ${highImpactEvents.length} eventos de alto impacto carregados`);
        return highImpactEvents;
      }
    } catch (err) {
      // Falha silenciosa — o fallback de horários fixos assume
      logger.warn(`[NEWS GUARD] API de calendário indisponível: ${err.message} — Usando fallback de janelas fixas.`);
    }

    return [];
  }

  /**
   * Verificação determinística baseada em horários fixos de eventos conhecidos
   */
  _checkFixedWindows(now) {
    const utcHour = now.getUTCHours();
    const utcMinute = now.getUTCMinutes();
    const utcDay = now.getUTCDay(); // 0=Dom, 1=Seg, ..., 5=Sex

    // Verifica cada janela fixa
    for (const window of HIGH_IMPACT_WINDOWS) {
      if (window.weekday !== utcDay + 1 && !(window.weekday === 5 && utcDay === 5)) continue;

      const eventTotalMin = window.hour * 60 + window.minute;
      const nowTotalMin = utcHour * 60 + utcMinute;
      const diff = eventTotalMin - nowTotalMin;

      if (diff >= -WINDOW_MINUTES && diff <= WINDOW_MINUTES) {
        return {
          blocked: true,
          reason: `Possível janela de evento ${window.type} (${window.hour}:${String(window.minute).padStart(2, '0')} UTC)`,
          minutesToClear: Math.max(0, diff + WINDOW_MINUTES)
        };
      }
    }

    return { blocked: false, reason: '', minutesToClear: 0 };
  }
}

export const newsGuard = new NewsGuard();
