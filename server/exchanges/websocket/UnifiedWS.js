import { WebSocketServer } from 'ws';

class UnifiedWS {
  constructor() {
    this.wss = null;
    this.clients = new Set();
    this.subscriptions = {}; // { clientId: [symbols] }
  }

  initialize(server) {
    this.wss = new WebSocketServer({ server });
    console.log('🌐 Servidor WebSocket unificado inicializado.');

    this.wss.on('connection', (ws) => {
      console.log('🔌 Novo cliente conectado via WS.');
      this.clients.add(ws);

      ws.on('message', async (message) => {
        try {
          const data = JSON.parse(message);
          if (data.action === 'subscribe') {
            const symbols = data.symbols || [];
            this.subscriptions[ws] = symbols;
            console.log(`📡 Cliente inscrito em: ${symbols.join(', ')}`);
          }
          
          if (data.action === 'START_SCAN' && this.onScanRequested) {
            this.onScanRequested(data.options || {});
          }
        } catch (error) {
          console.error('❌ Erro ao processar mensagem WS:', error.message);
        }
      });

      ws.on('close', () => {
        this.clients.delete(ws);
        delete this.subscriptions[ws];
        console.log('🔌 Cliente desconectado do WS.');
      });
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
      const subs = this.subscriptions[client] || [];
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
