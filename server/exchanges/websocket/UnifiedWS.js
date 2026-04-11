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

      ws.on('message', (message) => {
        try {
          const data = JSON.parse(message);
          if (data.action === 'subscribe') {
            const symbols = data.symbols || [];
            this.subscriptions[ws] = symbols;
            console.log(`📡 Cliente inscrito em: ${symbols.join(', ')}`);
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
}

export const unifiedWS = new UnifiedWS();
