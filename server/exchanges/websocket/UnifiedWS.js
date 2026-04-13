import { WebSocketServer } from 'ws';

class UnifiedWS {
  constructor() {
    this.wss = null;
    this.clients = new Set();
    this.subscriptions = new Map(); // Map { client_ws: [symbols] }
  }

  initialize(server) {
    this.wss = new WebSocketServer({ 
      server, 
      path: '/ws'
    });
    console.log('🌐 Servidor WebSocket unificado inicializado (Path: /ws)');

    const heartbeatInterval = setInterval(() => {
      this.wss.clients.forEach((ws) => {
        if (ws.isAlive === false) {
          console.log('🔌 Fechando conexão "zumbi" (timeout heartbeat).');
          return ws.terminate();
        }
        ws.isAlive = false;
        // Native ping
        ws.ping();
        // Manual ping fallback (for some browsers/proxies)
        if (ws.readyState === 1) {
          ws.send(JSON.stringify({ type: 'PING', timestamp: Date.now() }));
        }
      });
    }, 30000);

    this.wss.on('connection', (ws, req) => {
      const clientIp = req.socket.remoteAddress;
      console.log(`🔌 Novo cliente conectado via WS [IP: ${clientIp}]`);
      
      ws.isAlive = true;
      this.clients.add(ws);

      // 🔥 HANDSHAKE INICIAL
      ws.send(JSON.stringify({
        type: 'CONNECTED',
        timestamp: Date.now(),
        message: 'Bem-vindo ao Alpha Spark Hub'
      }));

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      ws.on('message', async (message) => {
        try {
          const data = JSON.parse(message);
          
          // Manual PONG handling
          if (data.type === 'PONG') {
            ws.isAlive = true;
            return;
          }

          console.log(`📩 [WS] Mensagem recebida: ${data.action || data.type || 'unknown'}`);
          
          if (data.action === 'subscribe') {
            const symbols = data.symbols || [];
            this.subscriptions.set(ws, symbols);
            console.log(`📡 Cliente [IP: ${clientIp}] inscrito em: ${symbols.join(', ')}`);
          }
          
          if (data.action === 'START_SCAN' && this.onScanRequested) {
            this.onScanRequested(data.options || {});
          }
        } catch (error) {
          console.error('❌ Erro ao processar mensagem WS:', error.message);
        }
      });

      ws.on('error', (err) => {
        console.error(`❌ Erro no socket do cliente [IP: ${clientIp}]:`, err.message);
      });

      ws.on('close', () => {
        this.clients.delete(ws);
        this.subscriptions.delete(ws);
        console.log(`🔌 Cliente desconectado [IP: ${clientIp}].`);
      });
    });

    this.wss.on('close', () => {
      clearInterval(heartbeatInterval);
    });
  }



  /**
   * Broadcast price update
   */
  broadcastPrice(exchange, symbol, price) {
    const message = JSON.stringify({
      type: 'PRICE_UPDATE',
      data: {
        exchange,
        symbol,
        price,
        timestamp: Date.now()
      }
    });

    this.sendToSubscribers(symbol, message);
  }

  /**
   * Broadcast market overview update
   */
  broadcastOverview(data) {
    const message = JSON.stringify({
      type: 'MARKET_OVERVIEW_UPDATE',
      data: data
    });

    this.clients.forEach((client) => {
      if (client.readyState === 1) { // OPEN
        client.send(message);
      }
    });
  }

  /**
   * Broadcast real-time scan analysis steps
   */
  broadcastScanUpdate(status, detail, symbol = null) {
    const message = JSON.stringify({
      type: 'SCAN_UPDATE',
      data: { status, detail, symbol, timestamp: Date.now() }
    });
    this.clients.forEach(c => c.readyState === 1 && c.send(message));
  }

  /**
   * Broadcast a finished asset analysis result
   */
  broadcastScanResult(result) {
    const message = JSON.stringify({
      type: 'SCAN_RESULT',
      data: result
    });
    this.clients.forEach(c => c.readyState === 1 && c.send(message));
  }

  /**
   * Broadcast scan completion
   */
  broadcastScanComplete(count) {
    const message = JSON.stringify({
      type: 'SCAN_COMPLETE',
      data: { count, timestamp: Date.now() }
    });
    this.clients.forEach(c => c.readyState === 1 && c.send(message));
  }

  sendToSubscribers(symbol, message) {
    this.clients.forEach((client) => {
      const subs = this.subscriptions.get(client) || [];
      if (subs.length === 0 || subs.includes(symbol)) {
        if (client.readyState === 1) { // OPEN
          client.send(message);
        }
      }
    });
  }

  onStartScan(callback) {
    this.onScanRequested = callback;
  }
}

export const unifiedWS = new UnifiedWS();
