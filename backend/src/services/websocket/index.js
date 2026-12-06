import { WebSocketServer } from 'ws';
import logger from '../../utils/logger.js';
import { config } from '../../config/env.js';
import { isAdminUser, verifyAuthToken } from '../../middlewares/auth.js';
import { allowedChannel, broadcastAccess, originAllowed, projectMessage, scanCommand, websocketLimits } from './policy.js';

class WebSocketService {
  constructor() {
    this.wss = null;
    this.clients = new Map(); // ws -> { id, ip, user, isAdmin, channels, isAlive }
    this.onScanRequested = null;
    this.onStopRequested = null;
    this.limits = websocketLimits();
  }

  initialize(server) {
    this.wss = new WebSocketServer({ server, path: '/ws', maxPayload: this.limits.maxPayload, perMessageDeflate: false,
      verifyClient: ({ origin }, done) => done(this.clients.size < this.limits.maxConnections && originAllowed(origin, config), 403)
    });
    this.wss.on('connection', (ws, req) => {
      const client = { user: null, token: null, authEpoch: 0, isAdmin: false, channels: new Set(), isAlive: true,
        messageCount: 0, windowStartedAt: Date.now(), pending: 0, authAttempts: 0, lastScanAt: 0 };
      this.clients.set(ws, client);
      const bearer = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
      let queue = (bearer ? this.authenticate(ws, client, bearer) : Promise.resolve())
        .catch(() => this.send(ws, 'SERVER_UNAVAILABLE', { error: 'AUTH_UNAVAILABLE' }))
        .then(() => this.send(ws, 'CONNECTED', { authenticated: Boolean(client.user), isAdmin: client.isAdmin }));
      ws.on('message', message => {
        if (++client.pending > this.limits.maxPendingMessages) return ws.close(1008, 'MESSAGE_LIMIT');
        queue = queue.then(() => this.handleMessage(ws, message))
          .catch(() => this.send(ws, 'SERVER_UNAVAILABLE', { error: 'AUTH_UNAVAILABLE' }))
          .finally(() => { client.pending--; });
      });
      ws.on('pong', () => { client.isAlive = true; });
      ws.on('close', () => this.clients.delete(ws));
      ws.on('error', () => logger.warn('[WS] Client connection error.'));
    });

    this.heartbeatInterval = setInterval(() => {
      this.clients.forEach((client, ws) => {
        if (!client.isAlive) {
          this.clients.delete(ws);
          return ws.terminate();
        }
        client.isAlive = false;
        ws.ping();
      });
    }, 30000);
    logger.info('[WS] Protected stream initialized.');
  }

  send(ws, type, data) {
    if (ws.readyState !== 1) return;
    if (ws.bufferedAmount > this.limits.maxBufferedBytes) return ws.close(1013, 'SLOW_CONSUMER');
    ws.send(JSON.stringify({ type, data }));
  }

  async authenticate(ws, client, token) {
    const epoch = ++client.authEpoch;
    client.user = null; client.token = null; client.isAdmin = false; client.channels.clear();
    const user = await verifyAuthToken(token, { allowFirebase: false });
    if (client.authEpoch !== epoch || this.clients.get(ws) !== client || ws.readyState !== 1) return false;
    if (!user) return false;
    const connections = [...this.clients.values()].filter(c => c !== client && c.user?.userId === user.userId).length;
    if (connections >= this.limits.maxConnectionsPerUser) { ws.close(1008, 'ACCOUNT_CONNECTION_LIMIT'); return false; }
    client.user = user; client.token = token; client.isAdmin = isAdminUser(user);
    return true;
  }

  async refreshAuthority(ws, client) {
    if (!client?.token) return null;
    const { token, authEpoch } = client;
    const user = await verifyAuthToken(token, { allowFirebase: false });
    // A pending database result must not restore authority after a session switch.
    if (client.authEpoch !== authEpoch || client.token !== token || this.clients.get(ws) !== client || ws.readyState !== 1) return null;
    if (!user) {
      client.authEpoch++;
      client.user = null; client.token = null; client.isAdmin = false; client.channels.clear();
      this.send(ws, 'AUTH_REQUIRED', { error: 'SESSION_REVOKED' });
      ws.close(1008, 'SESSION_REVOKED');
      return null;
    }
    client.user = user; client.isAdmin = isAdminUser(user);
    return user;
  }

  async handleMessage(ws, message) {
    const client = this.clients.get(ws);
    if (!client || ws.readyState !== 1) return;
    if (Date.now() - client.windowStartedAt >= 60000) { client.windowStartedAt = Date.now(); client.messageCount = 0; client.authAttempts = 0; }
    if (++client.messageCount > this.limits.maxMessagesPerMinute) return ws.close(1008, 'MESSAGE_RATE_LIMIT');
    let payload;
    try { payload = JSON.parse(message.toString()); } catch { return this.send(ws, 'INVALID_MESSAGE', { error: 'INVALID_JSON' }); }
    if (!payload || typeof payload !== 'object' || typeof payload.type !== 'string') return this.send(ws, 'INVALID_MESSAGE', { error: 'INVALID_MESSAGE' });
    const { type, data = {} } = payload;
    if (type === 'AUTHENTICATE') {
      if (++client.authAttempts > 3) return ws.close(1008, 'AUTH_RATE_LIMIT');
      const accepted = await this.authenticate(ws, client, data?.token);
      return this.send(ws, accepted ? 'AUTHENTICATED' : 'AUTH_REQUIRED', { authenticated: accepted, isAdmin: client.isAdmin });
    }
    if (type === 'PING') return this.send(ws, 'PONG', {});
    if (type === 'SUBSCRIBE' || type === 'UNSUBSCRIBE') {
      if (!allowedChannel(data?.channel)) return this.send(ws, 'INVALID_MESSAGE', { error: 'INVALID_CHANNEL' });
      if (type === 'UNSUBSCRIBE') return client.channels.delete(data.channel);
      if (client.channels.size >= this.limits.maxChannels && !client.channels.has(data.channel)) return this.send(ws, 'LIMIT_REACHED', { error: 'CHANNEL_LIMIT' });
      if (data.channel === 'scans' || data.channel === 'whales') {
        const user = await this.refreshAuthority(ws, client);
        if (!user || (data.channel === 'scans' && !client.isAdmin)) return this.send(ws, 'AUTH_REQUIRED', { error: 'CHANNEL_FORBIDDEN' });
      }
      client.channels.add(data.channel);
      return this.send(ws, 'SUBSCRIBED', { channel: data.channel });
    }
    if (type === 'START_SCAN' || type === 'STOP_SCAN') {
      const user = await this.refreshAuthority(ws, client);
      if (!user || !client.isAdmin) return this.send(ws, 'AUTH_REQUIRED', { error: 'ADMIN_REQUIRED', action: type });
      if (type === 'STOP_SCAN') return this.onStopRequested?.();
      if (client.lastScanAt && Date.now() - client.lastScanAt < 30000) return this.send(ws, 'LIMIT_REACHED', { error: 'SCAN_COMMAND_LIMIT' });
      let command;
      try { command = scanCommand(data); } catch { return this.send(ws, 'INVALID_MESSAGE', { error: 'INVALID_SCAN_COMMAND' }); }
      client.lastScanAt = Date.now();
      return this.onScanRequested?.(command);
    }
    return this.send(ws, 'INVALID_MESSAGE', { error: 'UNKNOWN_EVENT' });
  }

  async broadcast(type, data, channel = null) {
    if (!this.wss) return;
    const access = broadcastAccess(type, channel);
    if (!access) return;
    const target = access === 'admin' ? 'scans' : channel;
    await Promise.all([...this.clients].map(async ([ws, client]) => {
      if (ws.readyState !== 1 || (target && !client.channels.has(target))) return;
      const { token, authEpoch } = client;
      try {
        if (access !== 'public') {
          const user = await this.refreshAuthority(ws, client);
          if (!user || (access === 'admin' && !client.isAdmin)) return;
        }
        if (client.authEpoch !== authEpoch || client.token !== token || (target && !client.channels.has(target))) return;
        this.send(ws, type, projectMessage(type, data));
      } catch { /* An outage never authorizes protected delivery. */ }
    }));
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
