import { Trade } from '../../models/Trade.js';
import { Settings } from '../../models/Settings.js';
import logger from '../../utils/logger.js';
import { tradeMonitorEngine } from '../TradeMonitorEngine.js';
import { isObservationOnly, observationOrderRefusal } from './observationExecutionLock.js';

class GlobalKillSwitchService {
  async executeAll() {
    if (isObservationOnly()) return observationOrderRefusal();
    try {
      await Settings.findOneAndUpdate({ key: 'bot_active' }, { value: false, updatedAt: new Date() }, { upsert: true });
      const trades = await Trade.find({
        mode: 'REAL', marketType: 'futures', exchangeAccountId: null,
        executionScope: { $in: ['LEGACY_GLOBAL', null] },
        status: { $in: ['OPEN', 'PENDING', 'ERROR'] }
      });
      let positionsClosed = 0;
      let unresolved = 0;
      for (const trade of trades) {
        if (trade.status !== 'OPEN') {
          unresolved++;
          continue;
        }
        const closed = await tradeMonitorEngine.closeTrade(trade, {}, 'Fechamento emergencial administrativo', false).catch(() => false);
        if (closed) positionsClosed++;
        else unresolved++;
      }
      return {
        success: unresolved === 0,
        scope: 'TRACKED_GLOBAL_FUTURES_ONLY',
        botPaused: true,
        positionsClosed,
        unresolved,
        untrackedPositionsVerified: false,
        ...(unresolved ? { error: 'EMERGENCY_EXPOSURE_UNRESOLVED' } : {})
      };
    } catch (error) {
      logger.error('[KILL-SWITCH] Falha no fechamento coordenado.', { errorType: error.name });
      return { success: false, error: 'EMERGENCY_EXPOSURE_UNRESOLVED' };
    }
  }
}

export const globalKillSwitchService = new GlobalKillSwitchService();
export default globalKillSwitchService;
