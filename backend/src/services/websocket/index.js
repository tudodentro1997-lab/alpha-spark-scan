import { WebSocketServer } from 'ws';
import logger from '../../utils/logger.js';

class WebSocketService {
  constructor() {
    this.wss = null;
    this.clients = new Map(); // ws -> { id, channels: Set }
    this.onScanRequested = null;
    this.onStopRequested = null;
  }

  initialize(server) {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    logger.info('🌐 [WS] Servidor iniciado em /ws');

    this.wss.on('connection', (ws, req) => {
      const id = Math.random().toString(36).substring(7);
      const ip = req.socket.remoteAddress;
      
      this.clients.set(ws, { id, ip, channels: new Set(), isAlive: true });
      logger.info(`🔌 [WS] Cliente conectado: ${ip} (ID: ${id})`);

      ws.send(JSON.stringify({ 
        type: 'CONNECTED', 
        data: { id, message: 'Conectado ao Alpha Professional Hub' } 
      }));

      ws.on('pong', () => {
        const client = this.clients.get(ws);
        if (client) client.isAlive = true;
      });

      ws.on('message', (msg) => this.handleMessage(ws, msg));

      ws.on('close', () => {
        this.clients.delete(ws);
        logger.warn(`🔌 [WS] Cliente desconectado: ${ip}`);
      });

      ws.on('error', (err) => {
        logger.error(`❌ [WS] Erro no cliente ${ip}: ${err.message}`);
      });
    });

    // Heartbeat every 30s
    this.heartbeatInterval = setInterval(() => {
      this.clients.forEach((client, ws) => {
        if (!client.isAlive) {
          logger.warn(`💀 [WS] Removendo cliente inativo: ${client.ip}`);
          this.clients.delete(ws);
          return ws.terminate();
        }
        client.isAlive = false;
        ws.ping();
      });
    }, 30000);
  }

  handleMessage(ws, msg) {
    try {
      const { type, data } = JSON.parse(msg.toString());
      const client = this.clients.get(ws);

      switch (type) {
        case 'SUBSCRIBE':
          if (data.channel) {
            client.channels.add(data.channel);
            logger.debug(`[WS] ${client.ip} assinou canal: ${data.channel}`);
          }
          break;
        case 'UNSUBSCRIBE':
          if (data.channel) client.channels.delete(data.channel);
          break;
        case 'START_SCAN':
          if (this.onScanRequested) this.onScanRequested(data || {});
          break;
        case 'STOP_SCAN':
          if (this.onStopRequested) this.onStopRequested(data || {});
          break;
        case 'PING':
          ws.send(JSON.stringify({ type: 'PONG' }));
          break;
      }
    } catch (err) {
      logger.error(`[WS] Erro ao processar mensagem: ${err.message}`);
    }
  }

  broadcast(type, data, channel = null) {
    if (!this.wss) return;
    const message = JSON.stringify({ type, data });

    this.clients.forEach((client, ws) => {
      if (ws.readyState === 1) { // OPEN
        if (!channel || client.channels.has(channel)) {
          ws.send(message);
        }
      }
    });
  }

  // Domain specific broadcasts
  sendScanUpdate(status, detail, symbol) {
    this.broadcast('SCAN_UPDATE', { status, detail, symbol }, 'scans');
  }

  sendPriceUpdate(exchange, symbol, price) {
    this.broadcast('PRICE_UPDATE', { exchange, symbol, price }, `price:${symbol}`);
  }

  sendMarketOverview(data) {
    this.broadcast('MARKET_OVERVIEW_UPDATE', data);
  }

  setOnScanRequested(callback) {
    this.onScanRequested = callback;
  }

  setOnStopRequested(callback) {
    this.onStopRequested = callback;
  }
}

export const webSocketService = new WebSocketService();
