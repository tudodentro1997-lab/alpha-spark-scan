import http from 'http';
import app from './src/app.js';
import { connectDB } from './src/config/db.js';
import { exchange } from './src/services/exchange.js';
import { webSocketService } from './src/services/websocket/index.js';
import { config } from './src/config/env.js';
import logger from './src/utils/logger.js';
import { runStreamingScan } from './src/services/analysis/scanningService.js';

const startServer = async () => {
  try {
    // 1. Connect Database
    await connectDB();

    // 2. Initialize Services
    await exchange.initExchange();

    // 3. Setup HTTP & WebSocket
    const server = http.createServer(app);
    webSocketService.initialize(server);
    
    // Conectar Motor de Varredura ao WebSocket
    webSocketService.setOnScanRequested(runStreamingScan);

    // 4. Start Listening
    server.listen(config.port, () => {
      logger.info(`🚀 [SERVER] Alpha Professional Hub rodando na porta ${config.port}`);
      logger.info(`🌍 [ENV] Modo: ${process.env.NODE_ENV || 'development'}`);
    });

    // 5. Iniciar Auto-Scanner Institucional (A cada 15 min)
    const scanIntervalMs = 15 * 60 * 1000;
    
    setInterval(() => {
      logger.info('⏰ [AUTO-SCAN] Iniciando varredura autônoma programada (15 min)...');
      // Forçamos 'future' porque o robô BinanceExecutor foi configurado para operar Futuros
      runStreamingScan({ mode: 'safe', market: 'future' }).catch(err => {
        logger.error(`[AUTO-SCAN] Erro na varredura: ${err.message}`);
      });
    }, scanIntervalMs);

    // Dispara a primeira varredura 15 segundos após ligar o servidor (para dar tempo de estabilizar)
    setTimeout(() => {
      logger.info('⏰ [AUTO-SCAN] Servidor online. Iniciando primeira varredura autônoma...');
      runStreamingScan({ mode: 'safe', market: 'future' }).catch(e => logger.error(`[AUTO-SCAN] Erro inicial: ${e.message}`));
    }, 15000);

    // Handle Graceful Shutdown
    process.on('SIGTERM', () => {
      logger.warn('SIGTERM recebido. Encerrando servidor...');
      server.close(() => process.exit(0));
    });

  } catch (error) {
    logger.error(`❌ [CRITICAL] Falha ao iniciar servidor: ${error.message}`);
    process.exit(1);
  }
};

startServer();
