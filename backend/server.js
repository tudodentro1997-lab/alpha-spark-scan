// Nexus Layered Winrate Watch Trigger
import { config } from './src/config/env.js';
import http from 'http';
import app from './src/app.js';
import { connectDB } from './src/config/db.js';
import { exchange } from './src/services/exchange.js';
import { webSocketService } from './src/services/websocket/index.js';
import logger from './src/utils/logger.js';
import { runRotatingScanner, stopRotatingScanner } from './src/services/scanner/scannerV2.js';
import { GLOBAL_AUTOSCAN_PROFILE } from './src/services/scanner/automaticScanProfile.js';
import { whaleRadarService } from './src/services/WhaleRadarService.js';
import { telegramService } from './src/services/telegramService.js';
import { telegramBotCommandService } from './src/services/telegramBotCommandService.js';

function normalizeScanPayload(payload = {}) {
  return payload.options || payload || {};
}

const startServer = async () => {
  try {
    // 1. Connect Database
    await connectDB();
    await telegramService.initialize();
    telegramBotCommandService.start();

    // 2. Initialize Services
    await exchange.initExchange();
    const { riskGuard } = await import('./src/services/riskGuard.js');
    await riskGuard.loadConfig();
    await riskGuard.initFromDatabase();

    // 2.5 Inicializar ExchangeRegistry (adaptadores multiexchange)
    const { exchangeRegistry } = await import('./src/services/exchange/ExchangeRegistry.js');
    await exchangeRegistry.initialize();

    const { binanceExecutor } = await import('./src/services/binanceExecutor.js');
    await binanceExecutor.init();

    // 3. Setup HTTP & WebSocket
    const server = http.createServer(app);
    webSocketService.initialize(server);
    
    // Conectar o scanner oficial V2 ao WebSocket.
    webSocketService.setOnScanRequested((payload = {}) => {
      const scanOptions = normalizeScanPayload(payload);
      runRotatingScanner({
        ...scanOptions,
        executeNexus: scanOptions.executeNexus === true,
        source: 'ws_scan',
        scanScope: scanOptions.scanScope || GLOBAL_AUTOSCAN_PROFILE.scanScope,
        fastDiscovery: scanOptions.fastDiscovery ?? GLOBAL_AUTOSCAN_PROFILE.fastDiscovery,
        fastDiscoveryLimit: scanOptions.fastDiscoveryLimit || GLOBAL_AUTOSCAN_PROFILE.fastDiscoveryLimit,
        respectFocus: GLOBAL_AUTOSCAN_PROFILE.respectFocus,
        refreshUniverse: true,
        forceRestart: true
      })
        .catch(error => logger.error(`[SCAN-V2] Falha na varredura via WS: ${error.message}`));
    });
    webSocketService.setOnStopRequested(stopRotatingScanner);
    whaleRadarService.start();

    // 4. Start Listening
    server.listen(config.port, () => {
      logger.info(`🚀 [SERVER] Andros rodando na porta ${config.port}`);
      logger.info(`🌍 [ENV] Modo: ${process.env.NODE_ENV || 'development'}`);
    });

    server.on('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        logger.error(`❌ [CRITICAL] Porta ${config.port} já está em uso! Tente fechar o outro processo ou mudar a porta.`);
      } else {
        logger.error(`❌ [SERVER ERROR] ${error.message}`);
      }
      process.exit(1);
    });

    // 5. Iniciar Agendador Dinâmico e Workers
    const { schedulerService } = await import('./src/services/schedulerService.js');
    await schedulerService.init();

    // await import('./src/services/queue/tradeWorker.js');
    // logger.info(`👷 [WORKER] Nexus BullMQ Worker iniciado.`);

    if (global.gc) {
      logger.info('🧹 [SYSTEM] Executando limpeza de memória pós-boot...');
      global.gc();
    }

    // Handle Graceful Shutdown
    process.on('SIGTERM', () => {
      logger.warn('SIGTERM recebido. Encerrando servidor...');
      whaleRadarService.stop();
      void telegramBotCommandService.stop().finally(() => server.close(() => process.exit(0)));
    });

  } catch (error) {
    if (error.code === 'EADDRINUSE') {
      logger.error(`❌ [CRITICAL] Falha ao iniciar: Porta ${config.port} já ocupada.`);
    } else {
      logger.error(`❌ [CRITICAL] Falha ao iniciar servidor: ${error.message}`);
    }
    process.exit(1);
  }
};

startServer();
