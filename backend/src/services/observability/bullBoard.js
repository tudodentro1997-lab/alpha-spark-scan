import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { adminLimiter } from '../../middlewares/rateLimiter.js';
import { requireAdmin } from '../../middlewares/auth.js';
import logger from '../../utils/logger.js';
import { parseBoolean } from './metrics.js';

const DEFAULT_ROUTE = '/admin/internal/queues';

export function getBullBoardRoute(value = process.env.BULL_BOARD_ROUTE) {
  const route = String(value || DEFAULT_ROUTE).trim();
  return /^\/admin\/internal\/[a-z0-9/_-]+$/i.test(route) ? route : DEFAULT_ROUTE;
}

export function redactBullPayload() {
  return { redacted: true, reason: 'PAYLOAD_REDACTED' };
}

export async function mountBullBoard(app, options = {}) {
  const enabled = options.enabled ?? parseBoolean(process.env.BULL_BOARD_ENABLED, false);
  if (!enabled) return { mounted: false, reason: 'DISABLED' };
  const requestedReadOnly = options.readOnly ?? parseBoolean(process.env.BULL_BOARD_READ_ONLY, true);
  if (!requestedReadOnly) logger.warn('[BULL-BOARD] BULL_BOARD_READ_ONLY=false foi ignorado: painel permanece somente leitura.');

  try {
    const { nexusTradeQueue } = await (options.loadQueue || (() => import('../queue/tradeQueue.js')))();
    const adapter = new BullMQAdapter(nexusTradeQueue, {
      // This deployment is inspection-only. A future write-capable board needs a separate review.
      readOnlyMode: true,
      allowRetries: false
    });
    adapter.setFormatter('data', redactBullPayload);
    adapter.setFormatter('returnValue', redactBullPayload);
    const serverAdapter = new ExpressAdapter();
    const route = getBullBoardRoute(options.route);
    serverAdapter.setBasePath(route);
    createBullBoard({ queues: [adapter], serverAdapter });
    app.use(route, options.limiter || adminLimiter, options.requireAdmin || requireAdmin, serverAdapter.getRouter());
    logger.info(`[BULL-BOARD] Painel somente leitura montado em ${route}.`);
    return { mounted: true, route };
  } catch (error) {
    logger.warn(`[BULL-BOARD] Painel indisponivel sem afetar o backend: ${error.message}`);
    return { mounted: false, reason: 'INITIALIZATION_FAILED' };
  }
}
