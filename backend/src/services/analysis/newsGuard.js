import axios from 'axios';
import logger from '../../utils/logger.js';

/**
 * NEWS GUARD - Economic calendar execution guard.
 *
 * It must block Nexus execution, not hide scanner/manual technical direction.
 * Protection window: 15 minutes before the event until 15 minutes after it.
 */

const HIGH_IMPACT_WINDOWS = [
  // US NFP / Payroll: first Friday, normally 13:30 UTC.
  { type: 'NFP', weekday: 5, hour: 13, minute: 30, isMonthly: true, week: 1 },
  // US CPI: common release window, 13:30 UTC.
  { type: 'CPI', weekday: 3, hour: 13, minute: 30, isMonthly: true, week: 2 },
  // FOMC / Fed decision: common release window, 19:00 UTC.
  { type: 'FOMC', weekday: 3, hour: 19, minute: 0, isMonthly: false, isQuarterly: true },
];

const CACHE_DURATION_MS = 4 * 60 * 60 * 1000;
export const PRE_EVENT_BLOCK_MINUTES = 15;
export const POST_EVENT_BLOCK_MINUTES = 15;

function minutesText(diffMinutes) {
  return diffMinutes > 0
    ? `em ${Math.round(diffMinutes)} min`
    : `ha ${Math.abs(Math.round(diffMinutes))} min`;
}

export class NewsGuard {
  constructor() {
    this.cache = { events: [], timestamp: 0, lastAttempt: 0 };
  }

  /**
   * @returns {{ blocked: boolean, reason: string, minutesToClear: number|string }}
   */
  async isMarketSafeToTrade() {
    const now = new Date();
    const events = await this._fetchEvents();

    for (const event of events) {
      const check = this._checkEventWindow(event, now);
      if (check.blocked) return check;
    }

    const fixedCheck = this._checkFixedWindows(now);
    if (fixedCheck.blocked) {
      logger.warn(`[NEWS GUARD] BLOQUEADO (janela fixa) - ${fixedCheck.reason}`);
      return fixedCheck;
    }

    return { blocked: false, reason: 'Mercado seguro para operar', minutesToClear: 0 };
  }

  _checkEventWindow(event, now = new Date()) {
    const eventTime = new Date(event.time);
    if (Number.isNaN(eventTime.getTime())) {
      return { blocked: false, reason: '', minutesToClear: 0 };
    }

    const diffMinutes = (eventTime.getTime() - now.getTime()) / 60000;

    if (diffMinutes < -POST_EVENT_BLOCK_MINUTES || diffMinutes > PRE_EVENT_BLOCK_MINUTES) {
      return { blocked: false, reason: '', minutesToClear: 0 };
    }

    const minutesToClear = Math.max(0, diffMinutes + POST_EVENT_BLOCK_MINUTES);
    const timing = minutesText(diffMinutes);
    logger.warn(`[NEWS GUARD] BLOQUEADO - Evento "${event.title}" ${timing}. Libera em ${Math.round(minutesToClear)} min.`);

    return {
      blocked: true,
      reason: `Evento de alto impacto: "${event.title}" - janela ativa de 15 min antes ate 15 min depois (${timing}; libera em ${Math.round(minutesToClear)} min)`,
      minutesToClear: String(Math.round(minutesToClear)),
      eventTitle: event.title,
      eventTime: event.time,
      blockWindow: {
        beforeMinutes: PRE_EVENT_BLOCK_MINUTES,
        afterMinutes: POST_EVENT_BLOCK_MINUTES,
      },
    };
  }

  async _fetchEvents() {
    const now = Date.now();

    if (this.cache.events.length > 0 && (now - this.cache.timestamp) < CACHE_DURATION_MS) {
      return this.cache.events;
    }

    if (now - this.cache.lastAttempt < 5 * 60 * 1000) {
      return this.cache.events;
    }

    this.cache.lastAttempt = now;

    try {
      const response = await axios.get('https://nfs.faireconomy.media/ff_calendar_thisweek.json', {
        timeout: 8000,
      });

      if (Array.isArray(response.data)) {
        const highImpactEvents = response.data
          .filter(e => e.impact === 'High')
          .map(e => ({
            title: e.title,
            time: e.date,
            country: e.country,
            importance: 'high',
          }));

        this.cache = { events: highImpactEvents, timestamp: now, lastAttempt: now };
        logger.info(`[NEWS GUARD] ${highImpactEvents.length} eventos de alto impacto carregados via ForexFactory`);
        return highImpactEvents;
      }
    } catch (err) {
      logger.warn(`[NEWS GUARD] Falha ao carregar calendario (FF): ${err.message}. Usando fallback deterministico.`);
    }

    return [];
  }

  _checkFixedWindows(now) {
    const utcHour = now.getUTCHours();
    const utcMinute = now.getUTCMinutes();
    const utcDay = now.getUTCDay();

    for (const window of HIGH_IMPACT_WINDOWS) {
      if (window.weekday !== utcDay + 1 && !(window.weekday === 5 && utcDay === 5)) continue;

      const eventTotalMin = window.hour * 60 + window.minute;
      const nowTotalMin = utcHour * 60 + utcMinute;
      const diff = eventTotalMin - nowTotalMin;

      if (diff >= -POST_EVENT_BLOCK_MINUTES && diff <= PRE_EVENT_BLOCK_MINUTES) {
        const minutesToClear = Math.max(0, diff + POST_EVENT_BLOCK_MINUTES);
        return {
          blocked: true,
          reason: `Possivel janela de evento ${window.type} (${window.hour}:${String(window.minute).padStart(2, '0')} UTC) - janela ativa de 15 min antes ate 15 min depois; libera em ${Math.round(minutesToClear)} min`,
          minutesToClear: String(Math.round(minutesToClear)),
        };
      }
    }

    return { blocked: false, reason: '', minutesToClear: 0 };
  }
}

export const newsGuard = new NewsGuard();
