import { WebSocketServer } from 'ws';
import { logger } from './logger.js';

export class UnifiedWS {
  constructor() {
    this.wss = null;
    this.onScanRequested = null;
  }

  initialize(server) {
    this.wss = new WebSocketServer({
      server,
      path: '/ws'
    });

    logger.info('🌐 WebSocket running on /ws');

    this.wss.on('connection', (ws, req) => {
      const ip = req.socket.remoteAddress;
      logger.info(`🔌 WS connected: ${ip}`);

      ws.isAlive = true;

      // handshake inicial
      ws.send(JSON.stringify({
        type: 'CONNECTED',
        timestamp: Date.now(),
        message: 'Bem-vindo ao Alpha Spark Hub'
      }));

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      ws.on('message', (msg) => {
        try {
          const data = JSON.parse(msg.toString());
          logger.info(`📩 WS message from ${ip}:`, data.action || data.type || 'unknown');

          // Handle manual PONG
          if (data.type === 'PONG') {
            ws.isAlive = true;
            return;
          }

          // Handle scan requests
          if (data.action === 'START_SCAN' && this.onScanRequested) {
            this.onScanRequested(data.options || {});
          }
        } catch (err) {
          logger.error('Error parsing WS message:', err.message);
        }
      });

      ws.on('close', () => {
        logger.warn(`🔌 WS disconnected: ${ip}`);
      });

      ws.on('error', (err) => {
        logger.error(`WS error [${ip}]:`, err.message);
      });
    });

    // heartbeat cron
    setInterval(() => {
      this.wss.clients.forEach((ws) => {
        if (!ws.isAlive) {
          logger.warn('💀 Killing dead WS connection');
          return ws.terminate();
        }
        ws.isAlive = false;
        ws.ping();
      });
    }, 30000);
  }

  onStartScan(callback) {
    this.onScanRequested = callback;
  }

  broadcast(type, data) {
    if (!this.wss) return;
    const msg = JSON.stringify({ type, data });
    this.wss.clients.forEach((client) => {
      if (client.readyState === 1) { // WebSocket.OPEN
        client.send(msg);
      }
    });
  }

  // Helpers to match previous usage
  broadcastPrice(exchange, symbol, price) {
    this.broadcast('PRICE_UPDATE', { exchange, symbol, price });
  }

  broadcastOverview(data) {
    this.broadcast('MARKET_OVERVIEW_UPDATE', data);
  }

  broadcastScanUpdate(status, detail, symbol) {
    this.broadcast('SCAN_UPDATE', { status, detail, symbol });
  }

  broadcastScanResult(data) {
    this.broadcast('SCAN_RESULT', data);
  }

  broadcastScanComplete(count) {
    this.broadcast('SCAN_COMPLETE', { count });
  }
}

export const unifiedWS = new UnifiedWS();
