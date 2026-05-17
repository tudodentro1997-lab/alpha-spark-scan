import { Settings } from '../models/Settings.js';
import logger from '../utils/logger.js';
import { telegramService } from './telegramService.js';
import { riskGuard } from './riskGuard.js';
import { Trade } from '../models/Trade.js';

class SchedulerService {
  constructor() {
    this.timer = null;
    this.syncTimer = null;
    this.heartbeatTimer = null;
    this.dailyHeartbeatTimer = null;
    this.tradeLoggerTimer = null;
    this.radarTimer = null;
    this.tradeMonitorTimer = null;
    this.overviewTimer = null;
    this.nextRunTime = null;
    this.intervalMinutes = 15;
    this.status = 'IDLE'; // 'IDLE' | 'SCANNING'
    this.initialized = false;
    this.startedAt = null;
    this.lastInitError = null;
  }

  async init() {
    try {
      const setting = await Settings.findOne({ key: 'scan_interval' });
      if (setting) {
        this.intervalMinutes = parseInt(setting.value);
      } else {
        await Settings.create({ key: 'scan_interval', value: 15 });
      }
      logger.info(`⏰ [SCHEDULER] Inicializado com sucesso. Intervalo: ${this.intervalMinutes}m. Próxima: ${this.nextRunTime ? new Date(this.nextRunTime).toLocaleTimeString() : 'N/A'}`);
      this.start();
      this.initialized = true;
      this.startedAt = Date.now();
      this.lastInitError = null;
    } catch (err) {
      this.lastInitError = err.message;
      logger.error(`[SCHEDULER] Erro crítico na inicialização: ${err.message}`);
      this.start();
    }
  }

  // ✅ FIX: limpa TODOS os timers antes de reiniciar
  clearAll() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.syncTimer) { clearInterval(this.syncTimer); this.syncTimer = null; }
    if (this.heartbeatTimer) { clearInterval(this.heartbeatTimer); this.heartbeatTimer = null; }
    if (this.dailyHeartbeatTimer) { clearInterval(this.dailyHeartbeatTimer); this.dailyHeartbeatTimer = null; }
    if (this.tradeLoggerTimer) { clearInterval(this.tradeLoggerTimer); this.tradeLoggerTimer = null; }
    if (this.radarTimer) { clearInterval(this.radarTimer); this.radarTimer = null; }
    if (this.tradeMonitorTimer) { clearInterval(this.tradeMonitorTimer); this.tradeMonitorTimer = null; }
    if (this.overviewTimer) { clearInterval(this.overviewTimer); this.overviewTimer = null; }
  }

  start() {
    this.clearAll(); // ✅ Garante que não há timers duplicados
    this.scheduleNext();

    // Primeira varredura após 10s do boot
    setTimeout(async () => {
      logger.info('⏰ [AUTO-SCAN] Servidor online. Iniciando primeira varredura V2...');
      try {
        const { runRotatingScanner } = await import('./scanner/scannerV2.js');
        await runRotatingScanner({ mode: 'safe', market: 'futures', source: 'scheduler_boot', scanScope: 'rotation', respectFocus: true });
      } catch (err) {
        logger.error(`[AUTO-SCAN] Erro na varredura inicial: ${err.message}`);
      }
    }, 10000);
  }

  scheduleNext() {
    if (this.timer) clearTimeout(this.timer);

    const ms = this.intervalMinutes * 60 * 1000;
    this.nextRunTime = Date.now() + ms;

    this.timer = setTimeout(async () => {
      logger.info('⏰ [AUTO-SCAN] Iniciando varredura autônoma programada (V2)...');
      this.status = 'SCANNING';
      try {
        const { runRotatingScanner } = await import('./scanner/scannerV2.js');
        await runRotatingScanner({ mode: 'safe', market: 'futures', source: 'scheduler_scan', scanScope: 'rotation', respectFocus: true });
      } catch (err) {
        logger.error(`[AUTO-SCAN] Erro na varredura: ${err.message}`);
      } finally {
        this.status = 'IDLE';
        this.scheduleNext();
      }
    }, ms);

    // ✅ FIX: Registrar syncTimer e heartbeatTimer somente se não existirem
    if (!this.syncTimer) {
      this.syncTimer = setInterval(async () => {
        try {
          const { binanceExecutor } = await import('./binanceExecutor.js');
          await binanceExecutor.syncPositions();
        } catch (e) {
          logger.error(`[SCHEDULER] Erro no syncPositions: ${e.message}`);
        }
      }, 30000);
      logger.info('🔄 [SCHEDULER] Sincronizador de posições iniciado (30s).');
    }

    if (!this.tradeLoggerTimer) {
      this.tradeLoggerTimer = setInterval(async () => {
        try {
          const { tradeLoggerService } = await import('./tradeLoggerService.js');
          await tradeLoggerService.syncClosedTrades();
        } catch (e) {
          logger.error(`[SCHEDULER] Erro no tradeLogger: ${e.message}`);
        }
      }, 60000); // 1 minuto
      logger.info('📊 [SCHEDULER] Logger de Trades (Performance Real) iniciado (1m).');
    }

    if (!this.radarTimer) {
      this.radarTimer = setInterval(async () => {
        try {
          const { radarService } = await import('./scanner/radarService.js');
          await radarService.scanRadar();
        } catch (e) {
          logger.error(`[SCHEDULER] Erro no radarService: ${e.message}`);
        }
      }, 180000); // 3 minutos
      logger.info('🎯 [SCHEDULER] Radar Proativo (Fast Scan) iniciado (3m).');
    }

    if (!this.tradeMonitorTimer) {
      this.tradeMonitorTimer = setInterval(async () => {
        try {
          const { tradeMonitorEngine } = await import('./TradeMonitorEngine.js');
          await tradeMonitorEngine.runCycle({ source: 'scheduler' });
        } catch (e) {
          logger.error(`[SCHEDULER] Erro no TradeMonitorEngine: ${e.message}`);
        }
      }, 60000);
      logger.info('[SCHEDULER] TradeMonitorEngine iniciado (1m).');
    }

    if (!this.heartbeatTimer) {
      this.heartbeatTimer = setInterval(() => {
        logger.debug('💓 Heartbeat: Bebel operando em segundo plano.');
      }, 600000);
    }

    if (!this.overviewTimer) {
      this.overviewTimer = setInterval(async () => {
        try {
          const { getOverviewData } = await import('../controllers/marketController.js');
          const data = await getOverviewData();
          const { webSocketService } = await import('./websocket/index.js');
          webSocketService.sendMarketOverview(data);
          logger.info('📊 [SCHEDULER] Market Overview broadcasted via WS.');
        } catch (e) {
          logger.error(`[SCHEDULER] Erro no overviewTimer: ${e.message}`);
        }
      }, 60000); // 1 minuto para o ticker se manter vivo
      logger.info('📊 [SCHEDULER] Broadcast de Overview iniciado (1m).');
    }

    // 📢 Heartbeat diário via Telegram (09:00 UTC)
    if (!this.dailyHeartbeatTimer) {
      this.dailyHeartbeatTimer = setInterval(async () => {
        const now = new Date();
        if (now.getUTCHours() === 9 && now.getUTCMinutes() < 15) {
          try {
            const status = riskGuard.getRiskStatus();
            const openTrades = await Trade.countDocuments({ status: 'OPEN' });
            const nextScan = new Date(this.nextRunTime).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' });
            await telegramService.notifyDailyStatus({
              tradesOpen: openTrades,
              dailyPnl: status.dailyPnl,
              nextScan,
            });
          } catch (e) {
            logger.warn(`[SCHEDULER] Erro no heartbeat diário: ${e.message}`);
          }
        }
      }, 10 * 60 * 1000); // checa a cada 10 min
    }
  }

  async updateInterval(minutes) {
    if (minutes < 1) minutes = 1;
    this.intervalMinutes = minutes;
    await Settings.findOneAndUpdate(
      { key: 'scan_interval' },
      { value: minutes, updatedAt: new Date() },
      { upsert: true }
    );
    logger.info(`⚙️ [SCHEDULER] Intervalo atualizado para ${minutes} minutos. Reiniciando...`);
    this.start(); // clearAll() é chamado dentro de start()
  }

  getStatus() {
    return {
      interval: this.intervalMinutes,
      nextRunTime: this.status === 'SCANNING' ? null : this.nextRunTime,
      remainingMs: this.status === 'SCANNING' ? 0 : Math.max(0, this.nextRunTime - Date.now()),
      status: this.status,
      initialized: this.initialized,
      startedAt: this.startedAt,
      lastInitError: this.lastInitError,
      timers: {
        scan: Boolean(this.timer),
        sync: Boolean(this.syncTimer),
        tradeLogger: Boolean(this.tradeLoggerTimer),
        radar: Boolean(this.radarTimer),
        tradeMonitor: Boolean(this.tradeMonitorTimer),
        overview: Boolean(this.overviewTimer)
      }
    };
  }
}

export const schedulerService = new SchedulerService();
