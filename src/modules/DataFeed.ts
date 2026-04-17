import { Kline } from '../engines/utils';
import { getApiBaseUrl } from '../lib/exchange-hub-api';

export class DataFeed {
  private ws: WebSocket | null = null;
  
  public async fetchHistoricalKlines(symbol: string, interval: string, limit: number = 200): Promise<Kline[]> {
    try {
      const formatted = symbol.replace('/', '-').toUpperCase();
      const url = `${getApiBaseUrl()}/market/candles/${formatted}?timeframe=${interval}&limit=${limit}`;
      const response = await fetch(url, { headers: { 'Bypass-Tunnel-Reminder': 'true' } });
      const json = await response.json();
      const raw = json.data || [];
      
      return raw.map((d: any) => ({
        time: d.openTime,
        open: d.open,
        high: d.high,
        low: d.low,
        close: d.close,
        volume: d.volume,
        isFinal: true
      }));
    } catch (err) {
      console.error("DataFeed fetch error:", err);
      return [];
    }
  }

  public async fetchOpenInterest(symbol: string): Promise<number | null> {
    try {
      // Usaremos o endpoint /analyze que já traz OI, ou simplificamos por enquanto
      // Para não criar outra rota específica agora, tentamos buscar via analyze
      const formatted = symbol.replace('/', '-').toUpperCase();
      const response = await fetch(`${getApiBaseUrl()}/market/analyze?symbol=${formatted}&market=futures`, {
         headers: { 'Bypass-Tunnel-Reminder': 'true' }
      });
      const json = await response.json();
      return json.data?.derivatives?.openInterest || null;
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
