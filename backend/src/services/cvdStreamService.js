import WebSocket from 'ws';
import logger from '../utils/logger.js';
import { exchange } from './exchange.js';

const WS_URL = 'wss://fstream.binance.com/stream';

class CvdStreamService {
    constructor() {
        this.ws = null;
        this.symbols = new Set();
        this.cvdData = new Map();
        this.activeStreams = new Set();
        this.reconnectTimer = null;
        this.reconnectDelay = 5000;
        this.lastOpenAt = null;
        this.lastCloseAt = null;
        this.lastMessageAt = null;
        this.lastSnapshotAt = null;
        this.lastError = null;

        this.cachedGlobalSymbols = [];
        this.lastOverviewFetch = 0;

        // Inicializa a conexão
        this.connect();

        // Snapshot a cada 1 minuto para calcular a divergência (absorção)
        setInterval(() => this.takeSnapshots(), 60000);

        // Sincroniza subscrições de streams a cada 5 minutos
        setInterval(() => this.syncSubscriptions(), 5 * 60 * 1000);
    }

    connect() {
        if (this.ws) {
            try { this.ws.close(); } catch (e) { }
        }

        logger.info('🔌 [CVD WS] Conectando ao fluxo de WebSocket persistente (Binance Futures)...');
        this.ws = new WebSocket(WS_URL);

        this.ws.on('open', () => {
            this.lastOpenAt = Date.now();
            this.lastError = null;
            this.reconnectDelay = 5000; // Reseta o delay após conectar com sucesso
            logger.info('✅ [CVD WS] Conectado com sucesso.');
            this.resubscribeAll();
        });

        this.ws.on('message', (data) => {
            try {
                this.lastMessageAt = Date.now();
                const payload = JSON.parse(data);
                if (payload.data) {
                    const event = payload.data;
                    const eventType = event.e;
                    if (eventType === 'aggTrade') {
                        this.processTrade(event);
                    } else if (eventType === 'kline') {
                        this.processKline(event);
                    }
                }
            } catch (e) { }
        });

        this.ws.on('close', () => {
            this.lastCloseAt = Date.now();
            logger.warn(`⚠️ [CVD WS] Conexão encerrada. Tentando reconectar em ${this.reconnectDelay / 1000}s...`);
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = setTimeout(() => this.connect(), this.reconnectDelay);
            this.reconnectDelay = Math.min(60000, this.reconnectDelay * 2); // Reconexão exponencial
        });

        this.ws.on('error', (err) => {
            this.lastError = err.message;
            logger.error(`❌ [CVD WS] Erro na conexão: ${err.message}`);
        });
    }

    resubscribeAll() {
        if (this.ws.readyState !== WebSocket.OPEN) return;
        this.activeStreams.clear();
        this.syncSubscriptions();
    }

    async syncSubscriptions() {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

        try {
            const { Settings } = await import('../models/Settings.js');
            const { Radar } = await import('../models/Radar.js');

            const scanSettings = await Settings.findOne({ key: 'scan_config' }) || { value: { mode: 'GLOBAL', focusedAssets: [] } };
            const scanMode = scanSettings.value.mode || 'GLOBAL';
            const focusedAssets = scanSettings.value.focusedAssets || [];

            const radarEntries = await Radar.find({ status: 'MONITORING' }).select('symbol').lean();
            const radarSymbols = radarEntries.map(e => {
                return e.symbol.toUpperCase().replace('/', '').replace(':USDT', '');
            });

            let scanSymbols = [];
            if (scanMode === 'FOCUS') {
                scanSymbols = focusedAssets.map(asset => `${asset.toUpperCase()}USDT`);
            } else {
                if (!this.lastOverviewFetch || Date.now() - this.lastOverviewFetch > 30 * 60 * 1000) {
                    logger.info('[CVD WS] Atualizando lista de moedas liquidas globais para WS...');
                    const overview = await exchange.fetchMarketOverview('binance', 'futures');
                    this.cachedGlobalSymbols = overview.slice(0, 80).map(item => {
                        return item.symbol.toUpperCase().replace('/', '').replace(':USDT', '');
                    });
                    this.lastOverviewFetch = Date.now();
                }
                scanSymbols = this.cachedGlobalSymbols || [];
            }

            const desiredStreams = new Set();

            for (const sym of this.symbols) {
                desiredStreams.add(`${sym.toLowerCase()}@aggTrade`);
            }

            for (const sym of scanSymbols) {
                const sLower = sym.toLowerCase();
                desiredStreams.add(`${sLower}@kline_1h`);
                desiredStreams.add(`${sLower}@kline_15m`);
            }

            for (const sym of radarSymbols) {
                const sLower = sym.toLowerCase();
                desiredStreams.add(`${sLower}@kline_1h`);
                desiredStreams.add(`${sLower}@kline_15m`);
                desiredStreams.add(`${sLower}@kline_5m`);
                desiredStreams.add(`${sLower}@kline_1m`);
                desiredStreams.add(`${sLower}@ticker`);
                desiredStreams.add(`${sLower}@aggTrade`);
            }

            const toSubscribe = [];
            const toUnsubscribe = [];

            for (const stream of desiredStreams) {
                if (!this.activeStreams.has(stream)) {
                    toSubscribe.push(stream);
                }
            }

            for (const stream of this.activeStreams) {
                if (!desiredStreams.has(stream)) {
                    toUnsubscribe.push(stream);
                }
            }

            if (toUnsubscribe.length > 0) {
                logger.info(`📡 [CVD WS] Desinscrevendo de ${toUnsubscribe.length} streams obsoletos...`);
                for (let i = 0; i < toUnsubscribe.length; i += 50) {
                    const chunk = toUnsubscribe.slice(i, i + 50);
                    this.ws.send(JSON.stringify({
                        method: 'UNSUBSCRIBE',
                        params: chunk,
                        id: Date.now() + i + 10000
                    }));
                    chunk.forEach(s => this.activeStreams.delete(s));
                    if (i + 50 < toUnsubscribe.length) {
                        await new Promise(resolve => setTimeout(resolve, 200));
                    }
                }
            }

            if (toSubscribe.length > 0) {
                logger.info(`📡 [CVD WS] Inscrevendo em ${toSubscribe.length} novos streams...`);
                for (let i = 0; i < toSubscribe.length; i += 50) {
                    const chunk = toSubscribe.slice(i, i + 50);
                    this.ws.send(JSON.stringify({
                        method: 'SUBSCRIBE',
                        params: chunk,
                        id: Date.now() + i
                    }));
                    chunk.forEach(s => this.activeStreams.add(s));
                    if (i + 50 < toSubscribe.length) {
                        await new Promise(resolve => setTimeout(resolve, 200));
                    }
                }
            }

            logger.info(`📡 [CVD WS] Sincronizacao de streams concluida. Total ativo: ${this.activeStreams.size} streams.`);
        } catch (err) {
            logger.error(`❌ [CVD WS] Erro ao sincronizar subscrições: ${err.message}`);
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
                history: []
            });

            this.syncSubscriptions();
        }
    }

    processTrade(trade) {
        const symbol = trade.s.toUpperCase();
        const data = this.cvdData.get(symbol);
        if (!data) return;

        const price = parseFloat(trade.p);
        const qty = parseFloat(trade.q);
        const isSellAggressor = trade.m;

        data.lastPrice = price;
        if (isSellAggressor) {
            data.sellVol += qty;
            data.cvd -= qty;
        } else {
            data.buyVol += qty;
            data.cvd += qty;
        }
    }

    async processKline(event) {
        try {
            const symbol = event.s.toUpperCase();
            const kline = event.k;
            const timeframe = kline.i;
            const isClosed = kline.x;

            if (isClosed) {
                logger.info(`🔔 [CVD WS] Vela de ${timeframe} fechada detectada para ${symbol} via WebSocket!`);
                this.handleKlineCloseTrigger(symbol, timeframe);
            }
        } catch (err) {
            logger.error(`❌ [CVD WS] Erro ao processar kline do WS: ${err.message}`);
        }
    }

    async handleKlineCloseTrigger(symbol, timeframe) {
        try {
            const normalizedSymbol = exchange.normalizeSymbol(symbol, 'futures');
            const { Radar } = await import('../models/Radar.js');
            const entry = await Radar.findOne({ symbol: normalizedSymbol, status: 'MONITORING' });

            if (entry) {
                logger.info(`⚡ [MILISSEGUNDO] Vela de ${timeframe} fechada para ATIVO NO RADAR: ${normalizedSymbol}. Processando gatilhos.`);
                const { radarService } = await import('./scanner/radarService.js');
                const phase = (timeframe === '1m' || timeframe === '5m') ? 'trigger' : 'watcher';
                radarService.processRadarEntry(entry, phase).catch(err => {
                    logger.error(`❌ [REAL-TIME RADAR] Erro ao processar entry do Radar para ${normalizedSymbol}: ${err.message}`);
                });
                return;
            }

            if (timeframe === '1h') {
                logger.info(`⚡ [MILISSEGUNDO] Vela de 1H fechada para ${normalizedSymbol}. Rodando scan estrutural.`);
                const { runRealTimeScanForSymbol } = await import('./scanner/scannerV2.js');
                runRealTimeScanForSymbol(normalizedSymbol, '1h').catch(err => {
                    logger.error(`❌ [REAL-TIME SCAN] Erro no scan estrutural em tempo real para ${normalizedSymbol}: ${err.message}`);
                });
            }
        } catch (err) {
            logger.error(`❌ [CVD WS] Erro no trigger de fechamento de vela: ${err.message}`);
        }
    }

    takeSnapshots() {
        this.lastSnapshotAt = Date.now();
        for (const [symbol, data] of this.cvdData.entries()) {
            data.history.push({ price: data.lastPrice, cvd: data.cvd, time: Date.now() });
            if (data.history.length > 30) {
                data.history.shift();
            }
        }
    }

    getCvdData(symbol) {
        if (!symbol) return null;
        const normalized = symbol.toUpperCase().replace('/', '').replace(':USDT', '');
        const data = this.cvdData.get(normalized);
        if (!data) return null;

        let absorption = 'NONE';

        if (data.history.length >= 5) {
            const old = data.history[data.history.length - 5];
            const priceChange = data.lastPrice - old.price;
            const cvdChange = data.cvd - old.cvd;

            if (priceChange <= 0 && cvdChange > (data.buyVol + data.sellVol) * 0.05) {
                absorption = 'BULLISH';
            }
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
            activeStreams: this.activeStreams.size,
            lastOpenAt: this.lastOpenAt,
            lastCloseAt: this.lastCloseAt,
            lastMessageAt: this.lastMessageAt,
            lastSnapshotAt: this.lastSnapshotAt,
            lastError: this.lastError
        };
    }
}

export const cvdStreamService = new CvdStreamService();
