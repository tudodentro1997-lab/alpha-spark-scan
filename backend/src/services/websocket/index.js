import { WebSocketServer } from 'ws';
import logger from '../../utils/logger.js';
import { isAdminUser, verifyAuthToken } from '../../middlewares/auth.js';

class WebSocketService {
  constructor() {
    this.wss = null;
    this.clients = new Map(); // ws -> { id, ip, user, isAdmin, channels, isAlive }
    this.onScanRequested = null;
    this.onStopRequested = null;
  }

  initialize(server) {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    logger.info('[WS] Servidor iniciado em /ws');

    this.wss.on('connection', async (ws, req) => {
      const id = Math.random().toString(36).substring(7);
      const ip = req.socket.remoteAddress;
      const user = await this.authenticateConnection(req);

      this.clients.set(ws, {
        id,
        ip,
        user,
        isAdmin: isAdminUser(user),
        channels: new Set(),
        isAlive: true
      });

      logger.info(`[WS] Cliente conectado: ${ip} (ID: ${id})${user?.email ? ` | ${user.email}` : ''}`);

      ws.send(JSON.stringify({
        type: 'CONNECTED',
        data: {
          id,
          authenticated: Boolean(user),
          isAdmin: isAdminUser(user),
          message: 'Conectado ao Andros'
        }
      }));

      ws.on('pong', () => {
        const client = this.clients.get(ws);
        if (client) client.isAlive = true;
      });

      ws.on('message', (msg) => this.handleMessage(ws, msg));

      ws.on('close', () => {
        this.clients.delete(ws);
        logger.warn(`[WS] Cliente desconectado: ${ip}`);
      });

      ws.on('error', (err) => {
        logger.error(`[WS] Erro no cliente ${ip}: ${err.message}`);
      });
    });

    this.heartbeatInterval = setInterval(() => {
      this.clients.forEach((client, ws) => {
        if (!client.isAlive) {
          logger.warn(`[WS] Removendo cliente inativo: ${client.ip}`);
          this.clients.delete(ws);
          return ws.terminate();
        }
        client.isAlive = false;
        ws.ping();
      });
    }, 30000);
  }

  async authenticateConnection(req) {
    try {
      const baseUrl = `http://${req.headers.host || 'localhost'}`;
      const url = new URL(req.url || '', baseUrl);
      const bearer = req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.split('Bearer ')[1]?.trim()
        : null;
      const token = bearer || url.searchParams.get('token') || url.searchParams.get('access_token');
      return await verifyAuthToken(token);
    } catch (error) {
      logger.warn(`[WS] Falha ao autenticar conexao: ${error.message}`);
      return null;
    }
  }

  rejectAdminAction(ws, client, action) {
    logger.warn(`[WS] ${action} bloqueado para cliente sem admin: ${client?.ip || 'unknown'}`);
    ws.send(JSON.stringify({
      type: 'AUTH_REQUIRED',
      data: {
        action,
        error: 'ADMIN_REQUIRED',
        message: 'Apenas o administrador pode controlar a varredura do Nexus.'
      }
    }));
  }

  async handleMessage(ws, msg) {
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
          if (!client?.isAdmin) {
            this.rejectAdminAction(ws, client, 'START_SCAN');
            break;
          }
          if (this.onScanRequested) this.onScanRequested(data || {});
          break;
        case 'STOP_SCAN':
          if (!client?.isAdmin) {
            this.rejectAdminAction(ws, client, 'STOP_SCAN');
            break;
          }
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
      if (ws.readyState === 1) {
        if (!channel || client.channels.has(channel)) {
          ws.send(message);
        }
      }
    });
  }

  sendScanUpdate(status, detail, symbol) {
    this.broadcast('SCAN_UPDATE', { status, detail, symbol }, 'scans');
  }

  sendPriceUpdate(exchange, symbol, price) {
    this.broadcast('PRICE_UPDATE', { exchange, symbol, price }, `price:${symbol}`);
  }

  sendMarketOverview(data) {
    this.broadcast('MARKET_OVERVIEW_UPDATE', data);
  }

  sendWhaleEvent(type, data) {
    this.broadcast(type, data, 'whales');
  }

  setOnScanRequested(callback) {
    this.onScanRequested = callback;
  }

  setOnStopRequested(callback) {
    this.onStopRequested = callback;
  }
}

export const webSocketService = new WebSocketService();
