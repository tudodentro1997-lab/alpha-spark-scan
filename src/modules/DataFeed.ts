import { Kline } from '../engines/utils';

export class DataFeed {
  private ws: WebSocket | null = null;
  
  public async fetchHistoricalKlines(symbol: string, interval: string, limit: number = 200): Promise<Kline[]> {
    const response = await fetch(`https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`);
    const data = await response.json();
    return data.map((d: any) => ({
      time: d[0],
      open: parseFloat(d[1]),
      high: parseFloat(d[2]),
      low: parseFloat(d[3]),
      close: parseFloat(d[4]),
      volume: parseFloat(d[5]),
      isFinal: true
    }));
  }

  public async fetchOpenInterest(symbol: string): Promise<number | null> {
    try {
      const response = await fetch(`https://fapi.binance.com/fapi/v1/openInterest?symbol=${symbol}`);
      const data = await response.json();
      return parseFloat(data.openInterest);
    } catch {
      return null;
    }
  }

  public subscribeKline(symbol: string, interval: string, onUpdate: (kline: Kline) => void) {
    if (this.ws) {
      // Evita reconexão explícita no onclose se estivéssemos apenas fechando de propósito
      this.ws.onclose = null; 
      this.ws.close();
    }
    
    const wsUrl = `wss://stream.binance.com:9443/ws/${symbol.toLowerCase()}@kline_${interval}`;
    this.ws = new WebSocket(wsUrl);

    this.ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.e === 'kline') {
        const k = message.k;
        const kline: Kline = {
          time: k.t,
          open: parseFloat(k.o),
          high: parseFloat(k.h),
          low: parseFloat(k.l),
          close: parseFloat(k.c),
          volume: parseFloat(k.v),
          isFinal: k.x
        };
        onUpdate(kline);
      }
    };

    this.ws.onerror = (err) => {
      console.error('WebSocket Error:', err);
    };

    this.ws.onclose = () => {
      console.log('WebSocket Closed, reconnecting...');
      setTimeout(() => this.subscribeKline(symbol, interval, onUpdate), 3000);
    };
  }

  public unsubscribe() {
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }
}
