import WebSocket from 'ws';
import logger from '../utils/logger.js';

const WS_URL = 'wss://fstream.binance.com/stream';

class CvdStreamService {
    constructor() {
        this.ws = null;
        this.symbols = new Set();
        this.cvdData = new Map();
        this.reconnectTimer = null;
        this.lastOpenAt = null;
        this.lastCloseAt = null;
        this.lastMessageAt = null;
        this.lastSnapshotAt = null;
        this.lastError = null;

        // Inicializa a conexão
        this.connect();

        // Snapshot a cada 1 minuto para calcular a divergência (absorção)
        setInterval(() => this.takeSnapshots(), 60000);
    }

    connect() {
        if (this.ws) {
            try { this.ws.close(); } catch (e) { }
        }

        logger.info('🔌 [CVD WS] Conectando ao fluxo de AggTrades (Binance Futures)...');
        this.ws = new WebSocket(WS_URL);

        this.ws.on('open', () => {
            this.lastOpenAt = Date.now();
            this.lastError = null;
            logger.info('✅ [CVD WS] Conectado com sucesso.');
            this.resubscribeAll();
        });

        this.ws.on('message', (data) => {
            try {
                this.lastMessageAt = Date.now();
                const payload = JSON.parse(data);
                if (payload.data && payload.data.e === 'aggTrade') {
                    this.processTrade(payload.data);
                }
            } catch (e) { }
        });

        this.ws.on('close', () => {
            this.lastCloseAt = Date.now();
            logger.warn('⚠️ [CVD WS] Conexão encerrada. Tentando reconectar em 5s...');
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = setTimeout(() => this.connect(), 5000);
        });

        this.ws.on('error', (err) => {
            this.lastError = err.message;
            logger.error(`❌ [CVD WS] Erro na conexão: ${err.message}`);
        });
    }

    resubscribeAll() {
        if (this.symbols.size === 0 || this.ws.readyState !== WebSocket.OPEN) return;
        const params = Array.from(this.symbols).map(sym => `${sym.toLowerCase()}@aggTrade`);

        for (let i = 0; i < params.length; i += 50) {
            const chunk = params.slice(i, i + 50);
            this.ws.send(JSON.stringify({
                method: 'SUBSCRIBE',
                params: chunk,
                id: Date.now() + i
            }));
        }
    }

    subscribe(symbol) {
        if (!symbol || !symbol.includes('USDT')) return;
        const normalized = symbol.toUpperCase().replace('/', '').replace(':USDT', '');

        if (!this.symbols.has(normalized)) {
            this.symbols.add(normalized);
            this.cvdData.set(normalized, {
                cvd: 0,
                buyVol: 0,
                sellVol: 0,
                lastPrice: 0,
                history: [] // Retém histórico de snapshots para absorção
            });

            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                this.ws.send(JSON.stringify({
                    method: 'SUBSCRIBE',
                    params: [`${normalized.toLowerCase()}@aggTrade`],
                    id: Date.now()
                }));
                logger.debug(`📡 [CVD WS] Inscrito em ${normalized}`);
            }
        }
    }

    processTrade(trade) {
        // s = Symbol, p = Price, q = Quantity, m = isMaker (true se quem bateu foi o Vendedor)
        const symbol = trade.s.toUpperCase();
        const data = this.cvdData.get(symbol);
        if (!data) return;

        const price = parseFloat(trade.p);
        const qty = parseFloat(trade.q);
        const isSellAggressor = trade.m;

        data.lastPrice = price;
        if (isSellAggressor) {
            data.sellVol += qty;
            data.cvd -= qty; // Venda a mercado reduz o CVD
        } else {
            data.buyVol += qty;
            data.cvd += qty; // Compra a mercado sobe o CVD
        }
    }

    takeSnapshots() {
        this.lastSnapshotAt = Date.now();
        for (const [symbol, data] of this.cvdData.entries()) {
            data.history.push({ price: data.lastPrice, cvd: data.cvd, time: Date.now() });
            if (data.history.length > 30) {
                data.history.shift(); // Mantém os últimos 30 minutos na memória
            }
        }
    }

    getCvdData(symbol) {
        if (!symbol) return null;
        const normalized = symbol.toUpperCase().replace('/', '').replace(':USDT', '');
        const data = this.cvdData.get(normalized);
        if (!data) return null;

        let absorption = 'NONE';

        // Analisa a absorção cruzando preço com CVD nos últimos 5 minutos
        if (data.history.length >= 5) {
            const old = data.history[data.history.length - 5];
            const priceChange = data.lastPrice - old.price;
            const cvdChange = data.cvd - old.cvd;

            // Absorção Bullish: O preço cai ou empata, mas o CVD SOBE FORTE. (Limit buys segurando o rojão)
            if (priceChange <= 0 && cvdChange > (data.buyVol + data.sellVol) * 0.05) {
                absorption = 'BULLISH';
            }
            // Absorção Bearish: O preço sobe ou empata, mas o CVD CAI FORTE. (Limit sells absorvendo a força)
            else if (priceChange >= 0 && cvdChange < -(data.buyVol + data.sellVol) * 0.05) {
                absorption = 'BEARISH';
            }
        }

        return {
            cvd: data.cvd,
            buyVol: data.buyVol,
            sellVol: data.sellVol,
            delta: data.buyVol - data.sellVol,
            absorption,
            updatedAt: this.lastMessageAt
        };
    }

    getStatus() {
        const readyState = this.ws?.readyState ?? WebSocket.CLOSED;
        const stateName = {
            [WebSocket.CONNECTING]: 'CONNECTING',
            [WebSocket.OPEN]: 'OPEN',
            [WebSocket.CLOSING]: 'CLOSING',
            [WebSocket.CLOSED]: 'CLOSED'
        }[readyState] || 'UNKNOWN';

        return {
            connected: readyState === WebSocket.OPEN,
            state: stateName,
            subscribedSymbols: this.symbols.size,
            trackedSymbols: this.cvdData.size,
            lastOpenAt: this.lastOpenAt,
            lastCloseAt: this.lastCloseAt,
            lastMessageAt: this.lastMessageAt,
            lastSnapshotAt: this.lastSnapshotAt,
            lastError: this.lastError
        };
    }
}

export const cvdStreamService = new CvdStreamService();
