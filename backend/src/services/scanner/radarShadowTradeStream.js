import WebSocket from 'ws';

const MARKETS = Object.freeze({
  spot: { url: 'wss://stream.binance.com:9443/stream?streams=btcusdt@aggTrade/ethusdt@aggTrade/solusdt@aggTrade', suffix: '' },
  futures: { url: 'wss://fstream.binance.com/market/stream?streams=btcusdt@aggTrade/ethusdt@aggTrade/solusdt@aggTrade', suffix: ':USDT' }
});
const SYMBOLS = new Set(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);

export class RadarShadowTradeStream {
  constructor({ Socket = WebSocket, clock = Date.now } = {}) {
    this.Socket = Socket; this.clock = clock; this.markets = new Map(); this.stopped = true;
  }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    for (const market of Object.keys(MARKETS)) {
      const state = { socket: null, timer: null, reconnects: 0, delayMs: 5000, messages: 0, invalid: 0, invalidReasons: {}, gaps: 0, records: new Map(), connectedAt: null };
      this.markets.set(market, state); this.connect(market, state);
    }
  }

  connect(market, state) {
    if (this.stopped) return;
    const socket = new this.Socket(MARKETS[market].url, { handshakeTimeout: 10000, maxPayload: 8192 });
    state.socket = socket; state.records.clear(); state.connectedAt = null;
    socket.on('open', () => { if (state.socket === socket) { state.connectedAt = this.clock(); state.delayMs = 5000; } });
    socket.on('message', data => {
      if (state.socket !== socket || !state.connectedAt) return;
      const receivedAt = this.clock();
      const reject = reason => { state.invalid++; state.invalidReasons[reason] = (state.invalidReasons[reason] || 0) + 1; };
      try {
        const event = JSON.parse(String(data)).data;
        const id = Number(event?.a), eventAt = Number(event?.T), price = Number(event?.p), raw = event?.s;
        if (event?.e !== 'aggTrade' || !SYMBOLS.has(raw) || !Number.isSafeInteger(id) || id < 0 ||
            !Number.isSafeInteger(eventAt) || eventAt <= 0 || !Number.isFinite(price) || price <= 0) { reject('INVALID_EVENT'); return; }
        if (eventAt > receivedAt) { state.records.delete(raw); reject('FUTURE_EXCHANGE_TIME'); return; }
        const old = state.records.get(raw);
        if (old && (id <= old.id || eventAt < old.eventAt)) { state.records.delete(raw); reject('OUT_OF_ORDER_OR_DUPLICATE'); return; }
        if (old && id !== old.id + 1) state.gaps++;
        state.messages++;
        state.records.set(raw, { id, eventAt, receivedAt, price, gapCount: state.gaps, connectedAt: state.connectedAt });
      } catch { reject('MALFORMED_JSON'); }
    });
    socket.on('error', () => {});
    socket.on('close', () => {
      if (state.socket !== socket) return;
      state.connectedAt = null; state.records.clear();
      if (!this.stopped) { state.reconnects++; state.timer = setTimeout(() => this.connect(market, state), state.delayMs);
        state.delayMs = Math.min(state.delayMs * 2, 60000); state.timer.unref(); }
    });
  }

  latest(symbol, market, detectedAt) {
    const state = this.markets.get(market), suffix = MARKETS[market]?.suffix;
    if (!state || suffix === undefined || state.socket?.readyState !== this.Socket.OPEN || !state.connectedAt ||
        typeof symbol !== 'string' || !symbol.endsWith(`/USDT${suffix}`)) return null;
    const base = symbol.split('/')[0], raw = `${base}USDT`, trade = state.records.get(raw);
    if (!trade || !SYMBOLS.has(raw) || trade.receivedAt > detectedAt || trade.eventAt > detectedAt) return null;
    return { ...trade, symbol, market, exchange: 'binance', ageMs: detectedAt - trade.eventAt };
  }

  status() {
    return Object.fromEntries([...this.markets].map(([market, state]) => [market, { connected: state.socket?.readyState === this.Socket.OPEN,
      messages: state.messages, invalid: state.invalid, invalidReasons: { ...state.invalidReasons }, gaps: state.gaps, reconnects: state.reconnects, tracked: state.records.size }]));
  }

  stop() {
    this.stopped = true;
    for (const state of this.markets.values()) { clearTimeout(state.timer); state.socket?.close(); state.records.clear(); }
  }
}

export const radarShadowTradeStream = new RadarShadowTradeStream();
