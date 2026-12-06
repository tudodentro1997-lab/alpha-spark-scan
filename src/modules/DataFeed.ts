import { Kline } from '../engines/utils';
import type { ProviderCandle } from '../lib/exchange-payload-types';
import { authFetch, getApiBaseUrl } from '../lib/exchange-hub-api';

export type FeedMarket = 'spot' | 'futures';
export type FeedConnectionStatus = 'connecting' | 'connected' | 'offline';

export class DataFeed {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private intentionalClose = false;

  public async fetchHistoricalKlines(
    symbol: string,
    interval: string,
    limit: number = 200,
    market: FeedMarket = 'futures'
  ): Promise<Kline[]> {
    try {
      const formatted = symbol.replace('/', '-').toUpperCase();
      const url = `${getApiBaseUrl()}/market/candles/${formatted}?timeframe=${interval}&limit=${limit}&market=${market}`;
      const response = await fetch(url, { headers: { 'Bypass-Tunnel-Reminder': 'true' } });
      const json = await response.json();
      const raw: ProviderCandle[] = json.data || [];

      return raw.map((d) => ({
        time: d.openTime,
        open: d.open,
        high: d.high,
        low: d.low,
        close: d.close,
        volume: d.volume,
        isFinal: true
      }));
    } catch (err) {
      console.error('DataFeed fetch error:', err);
      return [];
    }
  }

  public async fetchOpenInterest(symbol: string, market: FeedMarket = 'futures'): Promise<number | null> {
    if (market !== 'futures') return null;
    try {
      const formatted = symbol.replace('/', '-').toUpperCase();
      const response = await authFetch(`${getApiBaseUrl()}/market/analyze?symbol=${formatted}&market=futures`, {
        headers: { 'Bypass-Tunnel-Reminder': 'true' }
      });
      const json = await response.json();
      return json.data?.derivatives?.openInterest || null;
    } catch {
      return null;
    }
  }

  public subscribeKline(
    symbol: string,
    interval: string,
    market: FeedMarket,
    onUpdate: (kline: Kline) => void,
    onStatus?: (status: FeedConnectionStatus) => void
  ) {
    this.intentionalClose = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
    }

    onStatus?.('connecting');
    const normalizedSymbol = symbol.split(':')[0].replace('/', '').toLowerCase();
    const socketBase = market === 'futures'
      ? 'wss://fstream.binance.com/ws'
      : 'wss://stream.binance.com:9443/ws';
    const wsUrl = `${socketBase}/${normalizedSymbol}@kline_${interval}`;
    this.ws = new WebSocket(wsUrl);

    this.ws.onopen = () => onStatus?.('connected');
    this.ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        if (message.e !== 'kline') return;
        const k = message.k;
        if (!k) return;
        onUpdate({
          time: k.t,
          open: parseFloat(k.o),
          high: parseFloat(k.h),
          low: parseFloat(k.l),
          close: parseFloat(k.c),
          volume: parseFloat(k.v),
          isFinal: k.x
        });
      } catch (error) {
        console.warn('DataFeed WS: mensagem ignorada por formato invalido:', error);
      }
    };

    this.ws.onerror = (err) => {
      console.error('WebSocket Error:', err);
      onStatus?.('offline');
    };

    this.ws.onclose = () => {
      onStatus?.('offline');
      if (this.intentionalClose) return;
      this.reconnectTimer = setTimeout(
        () => this.subscribeKline(symbol, interval, market, onUpdate, onStatus),
        3000
      );
    };
  }

  public unsubscribe() {
    this.intentionalClose = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }
}
