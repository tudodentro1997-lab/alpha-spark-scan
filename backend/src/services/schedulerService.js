import { Settings } from '../models/Settings.js';
import logger from '../utils/logger.js';
import { telegramService } from './telegramService.js';
import { riskGuard } from './riskGuard.js';
import { Trade } from '../models/Trade.js';
import { AUTO_SIGNAL_INTERVAL_MINUTES } from './autoSignalFeedService.js';
import { GLOBAL_AUTOSCAN_PROFILE } from './scanner/automaticScanProfile.js';
import {
  getAndrosIntelligentCycleMinutes,
  getAndrosIntelligentAssetConcurrency,
  getAndrosIntelligentMaxAssetsPerCycle,
  getAndrosIntelligentEnabledSetting,
  isAndrosIntelligentEnabled
} from './androsIntelligent/androsIntelligentConfig.js';
import { runPatternHunterCycle, getPatternHunterIntervalMinutes, isPatternHunterEnabled } from './patternHunterAgent.js';

function isSimulatedNexusAuditEnabled() {
  return String(process.env.NEXUS_SIMULATED_AUDIT_ENABLED || 'true').toLowerCase() !== 'false';
}

class SchedulerService {
  constructor() {
    this.timer = null;
    this.syncTimer = null;
    this.heartbeatTimer = null;
    this.dailyHeartbeatTimer = null;
    this.tradeLoggerTimer = null;
    this.radarTimer = null;
    this.radarTriggerTimer = null;
    this.futuresFastDiscoveryTimer = null;
    this.publicSpotScanTimer = null;
    this.publicSpotRadarTimer = null;
    this.publicSpotRadarTriggerTimer = null;
    this.tradeMonitorTimer = null;
    this.positionReconcilerTimer = null;
    this.overviewTimer = null;
    this.adaptiveBrainTimer = null;
    this.periodicEvaluatorTimer = null;
    this.traditionalMarketsTimer = null;
    this.simulatedAuditMonitorTimer = null;
    this.simulatedAuditDailyTimer = null;
    this.androsIntelligentTimer = null;
    this.androsIntelligentBootTimer = null;
    this.patternHunterTimer = null;
    this.patternHunterBootTimer = null;
    this.dailyArchivalTimer = null;
    this.nextRunTime = null;
    this.intervalMinutes = 15;
    this.publicSpotScanIntervalMinutes = 15;
    this.minMacroIntervalMinutes = 15;
    this.setupWatcherIntervalMs = 3 * 60 * 1000;
    this.triggerEngineIntervalMs = 60 * 1000;
    this.futuresFastDiscoveryIntervalMs = AUTO_SIGNAL_INTERVAL_MINUTES * 60 * 1000;
    this.status = 'IDLE'; // 'IDLE' | 'SCANNING'
    this.initialized = false;
    this.startedAt = null;
    this.lastInitError = null;
    this.publicSpotScanRunning = false;
  }

  async init() {
    try {
      const setting = await Settings.findOne({ key: 'scan_interval' });
      if (setting) {
        this.intervalMinutes = Math.max(this.minMacroIntervalMinutes, parseInt(setting.value) || this.minMacroIntervalMinutes);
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
    if (this.radarTriggerTimer) { clearInterval(this.radarTriggerTimer); this.radarTriggerTimer = null; }
    if (this.futuresFastDiscoveryTimer) { clearInterval(this.futuresFastDiscoveryTimer); this.futuresFastDiscoveryTimer = null; }
    if (this.publicSpotScanTimer) { clearInterval(this.publicSpotScanTimer); this.publicSpotScanTimer = null; }
    if (this.publicSpotRadarTimer) { clearInterval(this.publicSpotRadarTimer); this.publicSpotRadarTimer = null; }
    if (this.publicSpotRadarTriggerTimer) { clearInterval(this.publicSpotRadarTriggerTimer); this.publicSpotRadarTriggerTimer = null; }
    if (this.tradeMonitorTimer) { clearInterval(this.tradeMonitorTimer); this.tradeMonitorTimer = null; }
    if (this.positionReconcilerTimer) { clearInterval(this.positionReconcilerTimer); this.positionReconcilerTimer = null; }
    if (this.overviewTimer) { clearInterval(this.overviewTimer); this.overviewTimer = null; }
    if (this.adaptiveBrainTimer) { clearInterval(this.adaptiveBrainTimer); this.adaptiveBrainTimer = null; }
    if (this.periodicEvaluatorTimer) { clearInterval(this.periodicEvaluatorTimer); this.periodicEvaluatorTimer = null; }
    if (this.autoSignalsBillingTimer) { clearInterval(this.autoSignalsBillingTimer); this.autoSignalsBillingTimer = null; }
    if (this.traditionalMarketsTimer) { clearInterval(this.traditionalMarketsTimer); this.traditionalMarketsTimer = null; }
    if (this.simulatedAuditMonitorTimer) { clearInterval(this.simulatedAuditMonitorTimer); this.simulatedAuditMonitorTimer = null; }
    if (this.simulatedAuditDailyTimer) { clearInterval(this.simulatedAuditDailyTimer); this.simulatedAuditDailyTimer = null; }
    if (this.androsIntelligentTimer) { clearInterval(this.androsIntelligentTimer); this.androsIntelligentTimer = null; }
    if (this.androsIntelligentBootTimer) { clearTimeout(this.androsIntelligentBootTimer); this.androsIntelligentBootTimer = null; }
    if (this.patternHunterTimer) { clearInterval(this.patternHunterTimer); this.patternHunterTimer = null; }
    if (this.patternHunterBootTimer) { clearTimeout(this.patternHunterBootTimer); this.patternHunterBootTimer = null; }
    if (this.dailyArchivalTimer) { clearInterval(this.dailyArchivalTimer); this.dailyArchivalTimer = null; }
  }

  start() {
    this.clearAll(); // ✅ Garante que não há timers duplicados
    this.scheduleNext();

    // Primeira varredura após 10s do boot
    setTimeout(async () => {
      logger.info('⏰ [AUTO-SCAN] Servidor online. Iniciando primeira varredura V2...');
      try {
        const { runRotatingScanner } = await import('./scanner/scannerV2.js');
        const scanResult = await runRotatingScanner({ mode: 'safe', market: 'futures', executeNexus: true, source: 'scheduler_boot', scanScope: 'rotation', respectFocus: true });
        await publishSchedulerSignalFeed('futures', scanResult, 'scheduler_boot');
      } catch (err) {
        logger.error(`[AUTO-SCAN] Erro na varredura inicial: ${err.message}`);
      }
    }, 10000);

    setTimeout(async () => {
      logger.info('[PUBLIC-SPOT] Servidor online. Iniciando primeira varredura Spot publica.');
      try {
        await this.runPublicSpotSignalScan('public_spot_boot');
      } catch (err) {
        logger.error(`[PUBLIC-SPOT] Erro na varredura Spot inicial: ${err.message}`);
      }
    }, 70000);

    setTimeout(async () => {
      logger.info('[TRADITIONAL-MARKETS] Servidor online. Iniciando primeira varredura tradicional (Forex, Ações, Commodities).');
      try {
        const day = new Date().getDay();
        const isWeekDay = day !== 0 && day !== 6;
        if (!isWeekDay) {
          logger.info('[TRADITIONAL-MARKETS] Fim de semana: mercados tradicionais fechados. Pulando boot scan.');
          return;
        }
        const { runRotatingScanner } = await import('./scanner/scannerV2.js');
        for (const traditionalMarket of ['forex', 'stock', 'commodity']) {
          try {
            logger.info(`[TRADITIONAL-MARKETS] Varrendo: ${traditionalMarket}`);
            const scanResult = await runRotatingScanner({
              mode: 'safe',
              market: traditionalMarket,
              executeNexus: false,
              source: 'scheduler_traditional_boot',
              isolated: true,
              refreshUniverse: true
            });
            await publishSchedulerSignalFeed(traditionalMarket, scanResult, 'scheduler_traditional_boot');
          } catch (err) {
            logger.error(`[TRADITIONAL-MARKETS] Erro no boot scan ${traditionalMarket}: ${err.message}`);
          }
        }
      } catch (err) {
        logger.error(`[TRADITIONAL-MARKETS] Erro na varredura tradicional inicial: ${err.message}`);
      }
    }, 120000);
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
        const scanResult = await runRotatingScanner({ mode: 'safe', market: 'futures', executeNexus: true, source: 'scheduler_scan', scanScope: 'rotation', respectFocus: true });
        await publishSchedulerSignalFeed('futures', scanResult, 'scheduler_scan');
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
          await radarService.scanRadar({ phase: 'watcher', market: 'futures' });
        } catch (e) {
          logger.error(`[SCHEDULER] Erro no Setup Watcher: ${e.message}`);
        }
      }, this.setupWatcherIntervalMs);
      logger.info('[SCHEDULER] Setup Watcher Futures iniciado (3m).');
    }

    if (!this.radarTriggerTimer) {
      this.radarTriggerTimer = setInterval(async () => {
        try {
          const { radarService } = await import('./scanner/radarService.js');
          await radarService.scanRadar({ phase: 'trigger', market: 'futures' });
        } catch (e) {
          logger.error(`[SCHEDULER] Erro no Trigger Engine: ${e.message}`);
        }
      }, this.triggerEngineIntervalMs);
      logger.info('[SCHEDULER] Trigger Engine Futures iniciado (60s).');
    }

    if (!this.futuresFastDiscoveryTimer) {
      this.futuresFastDiscoveryTimer = setInterval(async () => {
        try {
          const { isRotatingScannerRunning, runRotatingScanner } = await import('./scanner/scannerV2.js');
          if (isRotatingScannerRunning()) {
            logger.info('[FAST-DISCOVERY] Varredura principal em andamento. Pulando ciclo rapido para evitar sobrecarga.');
            return;
          }
          const scanResult = await runRotatingScanner({
            ...GLOBAL_AUTOSCAN_PROFILE,
            mode: 'safe',
            market: 'futures',
            executeNexus: true,
            source: 'futures_fast_discovery',
          });
          await publishSchedulerSignalFeed('futures', scanResult, 'futures_fast_discovery');
        } catch (e) {
          logger.error(`[FAST-DISCOVERY] Erro na descoberta rapida Futures: ${e.message}`);
        }
      }, this.futuresFastDiscoveryIntervalMs);
      logger.info(`[SCHEDULER] Autoscan global Futures iniciado (${AUTO_SIGNAL_INTERVAL_MINUTES}m, sem execucao direta).`);
    }

    if (!this.publicSpotScanTimer) {
      this.publicSpotScanTimer = setInterval(async () => {
        try {
          await this.runPublicSpotSignalScan('public_spot_scheduler');
        } catch (e) {
          logger.error(`[PUBLIC-SPOT] Erro na varredura Spot publica: ${e.message}`);
        }
      }, Math.max(this.publicSpotScanIntervalMinutes, this.minMacroIntervalMinutes) * 60 * 1000);
      logger.info('[SCHEDULER] Varredura Spot publica iniciada (15m, sem execucao real).');
    }

    if (!this.publicSpotRadarTimer) {
      this.publicSpotRadarTimer = setInterval(async () => {
        try {
          const { radarService } = await import('./scanner/radarService.js');
          await radarService.scanRadar({ phase: 'watcher', market: 'spot' });
        } catch (e) {
          logger.error(`[PUBLIC-SPOT] Erro no Setup Watcher Spot: ${e.message}`);
        }
      }, this.setupWatcherIntervalMs + 30000);
      logger.info('[SCHEDULER] Setup Watcher Spot publico iniciado.');
    }

    if (!this.publicSpotRadarTriggerTimer) {
      this.publicSpotRadarTriggerTimer = setInterval(async () => {
        try {
          const { radarService } = await import('./scanner/radarService.js');
          await radarService.scanRadar({ phase: 'trigger', market: 'spot', maxAssets: 3 });
        } catch (e) {
          logger.error(`[PUBLIC-SPOT] Erro no Trigger Engine Spot: ${e.message}`);
        }
      }, Math.max(this.triggerEngineIntervalMs * 5, 5 * 60 * 1000));
      logger.info('[SCHEDULER] Trigger Engine Spot publico iniciado (5m, maximo 3 ativos, sem execucao real).');
    }

    if (!this.tradeMonitorTimer) {
      this.tradeMonitorTimer = setInterval(async () => {
        try {
          const { tradeMonitorEngine } = await import('./TradeMonitorEngine.js');
          const { Trade } = await import('../models/Trade.js');
          const openTrades = await Trade.find({ status: 'OPEN' });
          
          if (openTrades.length > 0) {
            logger.info(`[SCHEDULER] Monitorando ${openTrades.length} trades abertas (Modo Direto)...`);
            for (const trade of openTrades) {
              try {
                await tradeMonitorEngine.processSingleTrade(trade);
              } catch (err) {
                logger.error(`[SCHEDULER] Erro ao processar trade ${trade._id}: ${err.message}`);
              }
            }
          }
        } catch (e) {
          logger.error(`[SCHEDULER] Erro no TradeMonitorEngine local: ${e.message}`);
        }
      }, 60000);
      logger.info('[SCHEDULER] TradeMonitorEngine LOCAL iniciado (1m). Sem Redis/BullMQ.');
    }

    if (isSimulatedNexusAuditEnabled() && !this.simulatedAuditMonitorTimer) {
      this.simulatedAuditMonitorTimer = setInterval(async () => {
        try {
          const { simulatedNexusAuditService } = await import('./simulatedNexusAuditService.js');
          await simulatedNexusAuditService.monitorOpenSimulatedTrades({ limit: 80 });
        } catch (e) {
          logger.error(`[SCHEDULER] Erro no monitor de auditoria simulada Nexus: ${e.message}`);
        }
      }, 60 * 1000);
      logger.info('[SCHEDULER] Auditoria simulada Nexus iniciada (monitor TP/STOP 1m).');
    } else if (!isSimulatedNexusAuditEnabled()) {
      logger.info('[SCHEDULER] Auditoria simulada Nexus pausada por NEXUS_SIMULATED_AUDIT_ENABLED=false.');
    }

    if (isSimulatedNexusAuditEnabled() && !this.simulatedAuditDailyTimer) {
      this.simulatedAuditDailyTimer = setInterval(async () => {
        try {
          const { simulatedNexusAuditService } = await import('./simulatedNexusAuditService.js');
          await simulatedNexusAuditService.runDailySimulatedAuditIfNeeded();
        } catch (e) {
          logger.error(`[SCHEDULER] Erro no fechamento diario da auditoria simulada Nexus: ${e.message}`);
        }
      }, 60 * 1000);
      logger.info('[SCHEDULER] Fechamento diario da auditoria simulada Nexus iniciado (00:00 America/Sao_Paulo).');
    }

    if (!this.positionReconcilerTimer) {
      this.positionReconcilerTimer = setInterval(async () => {
        try {
          const { tradeMonitorEngine } = await import('./TradeMonitorEngine.js');
          await tradeMonitorEngine.reconcilePositions();
        } catch (e) {
          logger.error(`[SCHEDULER] Erro no PositionReconciler: ${e.message}`);
        }
      }, 30000);
      logger.info('🔄 [SCHEDULER] PositionReconciler de ordens iniciado (30s).');
    }

    if (!this.heartbeatTimer) {
      this.heartbeatTimer = setInterval(() => {
        logger.debug('💓 Heartbeat: Nexus operando em segundo plano.');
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

    // 📢 Heartbeat diário via Telegram (09:00 UTC) e Bônus de Créditos
    if (!this.dailyHeartbeatTimer) {
      this.dailyHeartbeatTimer = setInterval(async () => {
        const now = new Date();
        if (now.getUTCHours() === 9 && now.getUTCMinutes() < 15) {
          try {
            // 💸 DISTRIBUIÇÃO DIÁRIA DE CRÉDITOS (RENOVAÇÃO)
            const { UserCredit } = await import('../models/UserCredit.js');
            const result = await UserCredit.updateMany({}, { $inc: { monthlyCredits: 7 } });
            logger.info(`[SAAS] Bônus Diário: ${result.modifiedCount} usuários receberam +7 Nexus Credits.`);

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

    // 🧠 Ciclo de Sintonização IA do Cérebro Adaptativo a cada 24 horas
    if (!this.adaptiveBrainTimer) {
      this.adaptiveBrainTimer = setInterval(async () => {
        try {
          const { decisionAutoLearner } = await import('./analysis/decisionAutoLearner.js');
          const result = await decisionAutoLearner.runDailyOptimization();
          if (result.success) {
            logger.info('[SCHEDULER] Otimização adaptativa diária executada com sucesso!');
          }
        } catch (e) {
          logger.error(`[SCHEDULER] Erro no adaptiveBrainTimer: ${e.message}`);
        }
      }, 24 * 60 * 60 * 1000); // 24 horas
      logger.info('🧠 [SCHEDULER] Otimização adaptativa IA iniciada (24h).');
    }

    if (!this.periodicEvaluatorTimer) {
      this.periodicEvaluatorTimer = setInterval(async () => {
        try {
          const { runPeriodicEvaluation } = await import('./periodicEvaluator.js');
          await runPeriodicEvaluation();
        } catch (e) {
          logger.error(`[SCHEDULER] Erro no periodicEvaluator: ${e.message}`);
        }
      }, 15 * 60 * 1000); // 15 minutos
      logger.info('🔍 [SCHEDULER] Periodic Evaluator iniciado (15m).');
    }

    if (!this.autoSignalsBillingTimer) {
      this.autoSignalsBillingTimer = setInterval(async () => {
        try {
          const { saasManager } = await import('./saasManager.js');
          await saasManager.processAutoSignalsBilling();
        } catch (e) {
          logger.error(`[SCHEDULER] Erro ao processar cobrança de sinais automáticos: ${e.message}`);
        }
      }, 5 * 60 * 1000); // Roda a cada 5 minutos
      logger.info('💸 [SCHEDULER] Cobrança de sinais automáticos iniciada (5m).');
    }

    if (!this.traditionalMarketsTimer) {
      this.traditionalMarketsTimer = setInterval(async () => {
        try {
          const day = new Date().getDay();
          const isWeekDay = day !== 0 && day !== 6;
          if (!isWeekDay) {
            logger.info('[SCHEDULER] Fim de semana: mercados tradicionais fechados. Pulando varredura.');
            return;
          }

          logger.info('[SCHEDULER] Iniciando varredura em background dos mercados tradicionais...');
          const { runRotatingScanner } = await import('./scanner/scannerV2.js');

          for (const traditionalMarket of ['forex', 'stock', 'commodity']) {
            try {
              logger.info(`[SCHEDULER] Varrendo segmento tradicional: ${traditionalMarket}`);
              const scanResult = await runRotatingScanner({
                mode: 'safe',
                market: traditionalMarket,
                executeNexus: false,
                source: 'scheduler_traditional_scan',
                isolated: true,
                refreshUniverse: true
              });
              await publishSchedulerSignalFeed(traditionalMarket, scanResult, 'scheduler_traditional_scan');
            } catch (err) {
              logger.error(`[SCHEDULER] Erro ao varrer mercado ${traditionalMarket}: ${err.message}`);
            }
          }
        } catch (e) {
          logger.error(`[SCHEDULER] Erro no ciclo de mercados tradicionais: ${e.message}`);
        }
      }, 15 * 60 * 1000); // A cada 15 minutos
      logger.info('[SCHEDULER] Varredura de mercados tradicionais agendada (15m, dias de semana).');
    }

    void this.refreshAndrosIntelligentScheduler();
    this.startPatternHunterScheduler();
    this.startDailyArchivalScheduler();
  }

  async refreshAndrosIntelligentScheduler() {
    const enabled = await getAndrosIntelligentEnabledSetting();
    if (enabled) {
      this.startAndrosIntelligentScheduler();
      return true;
    }
    this.stopAndrosIntelligentScheduler();
    logger.info('[SCHEDULER] Andros IA Inteligente desativado por controle admin.');
    return false;
  }

  startAndrosIntelligentScheduler() {
    if (this.androsIntelligentTimer) return;
    const intervalMs = getAndrosIntelligentCycleMinutes() * 60 * 1000;
    const runCycle = async () => {
      try {
        const { androsIntelligentService } = await import('./androsIntelligent/androsIntelligentService.js');
        await androsIntelligentService.runObservationCycle({
          maxAssets: getAndrosIntelligentMaxAssetsPerCycle()
        });
      } catch (e) {
        logger.error(`[ANDROS-IA-INTELIGENTE] Erro no ciclo agendado: ${e.message}`);
      }
    };
    this.androsIntelligentTimer = setInterval(runCycle, intervalMs);
    this.androsIntelligentBootTimer = setTimeout(() => {
      this.androsIntelligentBootTimer = null;
      if (this.androsIntelligentTimer) void runCycle();
    }, 20_000);
    logger.info(`[SCHEDULER] Andros IA Inteligente iniciado (${getAndrosIntelligentCycleMinutes()}m, sempre ativo ate desligamento admin).`);
  }

  stopAndrosIntelligentScheduler() {
    if (this.androsIntelligentTimer) {
      clearInterval(this.androsIntelligentTimer);
      this.androsIntelligentTimer = null;
    }
    if (this.androsIntelligentBootTimer) {
      clearTimeout(this.androsIntelligentBootTimer);
      this.androsIntelligentBootTimer = null;
    }
  }

  startPatternHunterScheduler() {
    if (this.patternHunterTimer) return;
    if (!isPatternHunterEnabled()) {
      logger.info('[SCHEDULER] Pattern Hunter desativado por configuração.');
      return;
    }
    const intervalMs = getPatternHunterIntervalMinutes() * 60 * 1000;
    const runCycle = async () => {
      try {
        await runPatternHunterCycle();
      } catch (e) {
        logger.error(`[SCHEDULER] Erro no ciclo do Pattern Hunter: ${e.message}`);
      }
    };
    this.patternHunterTimer = setInterval(runCycle, intervalMs);
    this.patternHunterBootTimer = setTimeout(() => {
      this.patternHunterBootTimer = null;
      if (this.patternHunterTimer) void runCycle();
    }, 30000); // 30s pós-boot
    logger.info(`[SCHEDULER] Pattern Hunter iniciado (intervalo: ${getPatternHunterIntervalMinutes()}m).`);
  }

  stopPatternHunterScheduler() {
    if (this.patternHunterTimer) {
      clearInterval(this.patternHunterTimer);
      this.patternHunterTimer = null;
    }
    if (this.patternHunterBootTimer) {
      clearTimeout(this.patternHunterBootTimer);
      this.patternHunterBootTimer = null;
    }
  }

  startDailyArchivalScheduler() {
    if (this.dailyArchivalTimer) return;
    let lastRunDate = null;
    const checkAndRun = async () => {
      const now = new Date();
      const currentDayString = now.toDateString();
      if (now.getHours() === 1 && lastRunDate !== currentDayString) {
        lastRunDate = currentDayString;
        try {
          logger.info('⏰ [SCHEDULER] Iniciando ciclo diário programado de arquivamento de dados frios...');
          const { runArchivalCycle } = await import('./dbArchiveService.js');
          await runArchivalCycle();
        } catch (e) {
          logger.error(`[SCHEDULER] Erro ao rodar arquivamento programado: ${e.message}`);
        }
      }
    };
    // Check every 10 minutes
    this.dailyArchivalTimer = setInterval(checkAndRun, 10 * 60 * 1000);
    logger.info('📦 [SCHEDULER] Agendador diário do arquivador de dados iniciado (checa às 01:00 AM).');
  }

  async setAndrosIntelligentEnabled(enabled) {
    const { setAndrosIntelligentEnabledSetting } = await import('./androsIntelligent/androsIntelligentConfig.js');
    await setAndrosIntelligentEnabledSetting(enabled);
    await this.refreshAndrosIntelligentScheduler();
    return this.getStatus();
  }

  async runPublicSpotSignalScan(source) {
    if (this.publicSpotScanRunning) {
      logger.warn(`[PUBLIC-SPOT] Ciclo ${source} ignorado: a varredura Spot anterior ainda esta em andamento.`);
      return { skipped: 'PREVIOUS_SPOT_SCAN_RUNNING' };
    }

    this.publicSpotScanRunning = true;
    try {
      const { runRotatingScanner } = await import('./scanner/scannerV2.js');
      const scanResult = await runRotatingScanner({
        ...GLOBAL_AUTOSCAN_PROFILE,
        mode: 'safe',
        market: 'spot',
        executeNexus: false,
        source,
        isolated: true,
        refreshUniverse: true
      });
      await publishSchedulerSignalFeed('spot', scanResult, source);
      return scanResult;
    } finally {
      this.publicSpotScanRunning = false;
    }
  }

  async updateInterval(minutes) {
    if (minutes < this.minMacroIntervalMinutes) minutes = this.minMacroIntervalMinutes;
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
        radarTrigger: Boolean(this.radarTriggerTimer),
        publicSpotScan: Boolean(this.publicSpotScanTimer),
        futuresFastDiscovery: Boolean(this.futuresFastDiscoveryTimer),
        publicSpotRadar: Boolean(this.publicSpotRadarTimer),
        publicSpotRadarTrigger: Boolean(this.publicSpotRadarTriggerTimer),
        tradeMonitor: Boolean(this.tradeMonitorTimer),
        positionReconciler: Boolean(this.positionReconcilerTimer),
        overview: Boolean(this.overviewTimer),
        adaptiveBrain: Boolean(this.adaptiveBrainTimer),
        periodicEvaluator: Boolean(this.periodicEvaluatorTimer),
        traditionalMarkets: Boolean(this.traditionalMarketsTimer),
        simulatedAuditMonitor: Boolean(this.simulatedAuditMonitorTimer),
        simulatedAuditDaily: Boolean(this.simulatedAuditDailyTimer),
        androsIntelligent: Boolean(this.androsIntelligentTimer),
        dailyArchival: Boolean(this.dailyArchivalTimer)
      },
      hybridScanner: {
        macroIntervalMinutes: this.intervalMinutes,
        publicSpotIntervalMinutes: this.publicSpotScanIntervalMinutes,
        minMacroIntervalMinutes: this.minMacroIntervalMinutes,
        setupWatcherIntervalMs: this.setupWatcherIntervalMs,
        triggerEngineIntervalMs: this.triggerEngineIntervalMs,
        futuresFastDiscoveryIntervalMs: this.futuresFastDiscoveryIntervalMs,
        androsIntelligentEnabled: isAndrosIntelligentEnabled(),
        androsIntelligentIntervalMinutes: getAndrosIntelligentCycleMinutes(),
        androsIntelligentMaxAssetsPerCycle: getAndrosIntelligentMaxAssetsPerCycle(),
        androsIntelligentAssetConcurrency: getAndrosIntelligentAssetConcurrency(),
        simulatedNexusAuditEnabled: isSimulatedNexusAuditEnabled()
      }
    };
  }
}

async function publishSchedulerSignalFeed(market, scanResult, source) {
  try {
    const { publishAutoSignalFeed } = await import('./autoSignalFeedService.js');
    return await publishAutoSignalFeed({ market, mode: 'safe', scanResult, source });
  } catch (error) {
    logger.error(`[AUTO-SIGNAL-FEED] Falha ao publicar ${market}/${source}: ${error.message}`);
    return null;
  }
}

export const schedulerService = new SchedulerService();
