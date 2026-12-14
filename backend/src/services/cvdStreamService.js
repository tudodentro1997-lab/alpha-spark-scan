import WebSocket from 'ws';
import logger from '../utils/logger.js';
import { exchange } from './exchange.js';

const WS_URL = 'wss://fstream.binance.com/stream';
const SNAPSHOT_INTERVAL_MS = 60000;
const SUBSCRIPTION_SYNC_INTERVAL_MS = 5 * 60 * 1000;
const SUBSCRIPTION_DEBOUNCE_MS = 4000;
const DEFAULT_GLOBAL_SYMBOL_LIMIT = 50;
const DEFAULT_RADAR_SYMBOL_LIMIT = 35;
const DEFAULT_DIRECT_SYMBOL_LIMIT = 80;

function getBoundedEnvInt(name, fallback, min, max) {
    const value = Number(process.env[name]);
    if (!Number.isFinite(value) || value <= 0) return fallback;
    return Math.max(min, Math.min(max, Math.round(value)));
}

async function loadScanSettings() {
    const { Settings } = await import('../models/Settings.js');
    return await Settings.findOne({ key: 'scan_config' }) || { value: { mode: 'GLOBAL', focusedAssets: [] } };
}

async function loadRadarEntries() {
    const { Radar } = await import('../models/Radar.js');
    const limit = getBoundedEnvInt('CVD_RADAR_SYMBOL_LIMIT', DEFAULT_RADAR_SYMBOL_LIMIT, 5, 80);
    return Radar.find({ status: 'MONITORING' })
        .sort({ score100: -1, updatedAt: -1, createdAt: -1 })
        .limit(limit)
        .select('symbol')
        .lean();
}

export class CvdStreamService {
    constructor({
        WebSocketClient = WebSocket,
        wsUrl = WS_URL,
        exchangeClient = exchange,
        settingsProvider = loadScanSettings,
        radarProvider = loadRadarEntries,
        autoConnect = true,
        startTimers = true
    } = {}) {
        this.WebSocketClient = WebSocketClient;
        this.wsUrl = wsUrl;
        this.exchangeClient = exchangeClient;
        this.settingsProvider = settingsProvider;
        this.radarProvider = radarProvider;

        this.ws = null;
        this.symbols = new Set();
        this.cvdData = new Map();
        this.activeStreams = new Set();
        this.reconnectTimer = null;
        this.snapshotTimer = null;
        this.subscriptionTimer = null;
        this.subscriptionDebounceTimer = null;
        this.reconnectDelay = 5000;
        this.socketVersion = 0;
        this.syncInFlight = null;
        this.syncRequested = false;
        this.lastOpenAt = null;
        this.lastCloseAt = null;
        this.lastMessageAt = null;
        this.lastSnapshotAt = null;
        this.lastError = null;

        this.cachedGlobalSymbols = [];
        this.lastOverviewFetch = 0;
        this.symbolTouchedAt = new Map();
        this.started = false;

        if (autoConnect) {
            this.start();
        }

        if (startTimers && !this.started) {
            this.started = true;
            this.snapshotTimer = setInterval(() => this.takeSnapshots(), SNAPSHOT_INTERVAL_MS);
            this.subscriptionTimer = setInterval(() => this.syncSubscriptions(), SUBSCRIPTION_SYNC_INTERVAL_MS);
        }
    }

    start() {
        if (this.started) return false;
        this.started = true;
        this.connect();
        this.snapshotTimer = setInterval(() => this.takeSnapshots(), SNAPSHOT_INTERVAL_MS);
        this.subscriptionTimer = setInterval(() => this.syncSubscriptions(), SUBSCRIPTION_SYNC_INTERVAL_MS);
        return true;
    }

    connect() {
        const previousSocket = this.ws;
        this.ws = null;
        const socketVersion = ++this.socketVersion;

        if (previousSocket) {
            try { previousSocket.close(); } catch (e) { }
        }

        logger.info('[CVD WS] Conectando ao fluxo persistente da Binance Futures...');
        const socket = new this.WebSocketClient(this.wsUrl);
        this.ws = socket;

        socket.on('open', () => {
            if (this.ws !== socket || socketVersion !== this.socketVersion) return;
            this.lastOpenAt = Date.now();
            this.lastError = null;
            this.reconnectDelay = 5000;
            logger.info('[CVD WS] Conectado com sucesso.');
            this.resubscribeAll();
        });

        socket.on('message', (data) => {
            if (this.ws !== socket || socketVersion !== this.socketVersion) return;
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

        socket.on('close', () => {
            if (this.ws !== socket || socketVersion !== this.socketVersion) return;
            this.lastCloseAt = Date.now();
            logger.warn(`[CVD WS] Conexao encerrada. Tentando reconectar em ${this.reconnectDelay / 1000}s...`);
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = setTimeout(() => this.connect(), this.reconnectDelay);
            this.reconnectDelay = Math.min(60000, this.reconnectDelay * 2);
        });

        socket.on('error', (err) => {
            if (this.ws !== socket || socketVersion !== this.socketVersion) return;
            this.lastError = err.message;
            logger.error(`[CVD WS] Erro na conexao: ${err.message}`);
        });
    }

    isSocketOpen(socket = this.ws) {
        return Boolean(socket && socket.readyState === this.WebSocketClient.OPEN);
    }

    isCurrentOpenSocket(socket, socketVersion) {
        return socket === this.ws && socketVersion === this.socketVersion && this.isSocketOpen(socket);
    }

    resubscribeAll() {
        if (!this.isSocketOpen()) return;
        this.activeStreams.clear();
        this.syncSubscriptions();
    }

    syncSubscriptions() {
        this.syncRequested = true;

        if (!this.syncInFlight) {
            this.syncInFlight = this.flushSubscriptionSyncs().finally(() => {
                this.syncInFlight = null;
                if (this.syncRequested && this.isSocketOpen()) {
                    this.syncSubscriptions();
                }
            });
        }

        return this.syncInFlight;
    }

    scheduleSubscriptionSync(delayMs = SUBSCRIPTION_DEBOUNCE_MS) {
        this.syncRequested = true;

        if (!this.isSocketOpen()) return null;
        if (this.subscriptionDebounceTimer) return this.subscriptionDebounceTimer;

        this.subscriptionDebounceTimer = setTimeout(() => {
            this.subscriptionDebounceTimer = null;
            if (this.syncRequested && this.isSocketOpen()) {
                this.syncSubscriptions();
            }
        }, delayMs);

        return this.subscriptionDebounceTimer;
    }

    async flushSubscriptionSyncs() {
        while (this.syncRequested) {
            this.syncRequested = false;
            if (!this.isSocketOpen()) return;
            await this.syncSubscriptionsNow();
        }
    }

    sendSubscriptionCommand(socket, socketVersion, method, params, id) {
        if (!this.isCurrentOpenSocket(socket, socketVersion)) {
            this.syncRequested = true;
            return false;
        }

        try {
            socket.send(JSON.stringify({ method, params, id }));
            return true;
        } catch (err) {
            if (!this.isCurrentOpenSocket(socket, socketVersion) || /not open|readystate/i.test(err.message)) {
                this.syncRequested = true;
                logger.info('[CVD WS] Sincronizacao adiada: a conexao ainda nao esta pronta para receber streams.');
                return false;
            }
            throw err;
        }
    }

    async syncSubscriptionsNow() {
        const socket = this.ws;
        const socketVersion = this.socketVersion;
        if (!this.isCurrentOpenSocket(socket, socketVersion)) return;

        try {
            const scanSettings = await this.settingsProvider();
            const scanMode = scanSettings.value.mode || 'GLOBAL';
            const focusedAssets = scanSettings.value.focusedAssets || [];

            const radarEntries = await this.radarProvider();
            const radarSymbols = Array.from(new Set(radarEntries.map(entry => {
                return entry.symbol.toUpperCase().replace('/', '').replace(':USDT', '');
            }))).slice(0, getBoundedEnvInt('CVD_RADAR_SYMBOL_LIMIT', DEFAULT_RADAR_SYMBOL_LIMIT, 5, 80));

            let scanSymbols = [];
            if (scanMode === 'FOCUS') {
                scanSymbols = focusedAssets
                    .map(asset => `${asset.toUpperCase()}USDT`)
                    .slice(0, getBoundedEnvInt('CVD_GLOBAL_SYMBOL_LIMIT', DEFAULT_GLOBAL_SYMBOL_LIMIT, 5, 120));
            } else {
                if (!this.lastOverviewFetch || Date.now() - this.lastOverviewFetch > 30 * 60 * 1000) {
                    logger.info('[CVD WS] Atualizando lista de moedas liquidas globais para o fluxo...');
                    const overview = await this.exchangeClient.fetchMarketOverview('binance', 'futures');
                    const globalLimit = getBoundedEnvInt('CVD_GLOBAL_SYMBOL_LIMIT', DEFAULT_GLOBAL_SYMBOL_LIMIT, 5, 120);
                    this.cachedGlobalSymbols = overview.slice(0, globalLimit).map(item => {
                        return item.symbol.toUpperCase().replace('/', '').replace(':USDT', '');
                    });
                    this.lastOverviewFetch = Date.now();
                }
                scanSymbols = this.cachedGlobalSymbols || [];
            }

            if (!this.isCurrentOpenSocket(socket, socketVersion)) {
                this.syncRequested = true;
                logger.info('[CVD WS] Sincronizacao adiada: a conexao mudou durante a preparacao dos streams.');
                return;
            }

            const desiredStreams = new Set();

            for (const symbol of this.getTrackedSymbolsForStreaming()) {
                desiredStreams.add(`${symbol.toLowerCase()}@aggTrade`);
            }

            for (const symbol of scanSymbols) {
                const symbolLower = symbol.toLowerCase();
                desiredStreams.add(`${symbolLower}@kline_1h`);
                desiredStreams.add(`${symbolLower}@kline_15m`);
            }

            for (const symbol of radarSymbols) {
                const symbolLower = symbol.toLowerCase();
                desiredStreams.add(`${symbolLower}@kline_1h`);
                desiredStreams.add(`${symbolLower}@kline_15m`);
                desiredStreams.add(`${symbolLower}@kline_5m`);
                desiredStreams.add(`${symbolLower}@kline_1m`);
                desiredStreams.add(`${symbolLower}@ticker`);
                desiredStreams.add(`${symbolLower}@aggTrade`);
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
                logger.info(`[CVD WS] Desinscrevendo ${toUnsubscribe.length} streams obsoletos...`);
                for (let i = 0; i < toUnsubscribe.length; i += 50) {
                    const chunk = toUnsubscribe.slice(i, i + 50);
                    if (!this.sendSubscriptionCommand(socket, socketVersion, 'UNSUBSCRIBE', chunk, Date.now() + i + 10000)) return;
                    chunk.forEach(stream => this.activeStreams.delete(stream));
                    if (i + 50 < toUnsubscribe.length) {
                        await new Promise(resolve => setTimeout(resolve, 200));
                    }
                }
            }

            if (toSubscribe.length > 0) {
                logger.info(`[CVD WS] Inscrevendo ${toSubscribe.length} novos streams...`);
                for (let i = 0; i < toSubscribe.length; i += 50) {
                    const chunk = toSubscribe.slice(i, i + 50);
                    if (!this.sendSubscriptionCommand(socket, socketVersion, 'SUBSCRIBE', chunk, Date.now() + i)) return;
                    chunk.forEach(stream => this.activeStreams.add(stream));
                    if (i + 50 < toSubscribe.length) {
                        await new Promise(resolve => setTimeout(resolve, 200));
                    }
                }
            }

            logger.info(`[CVD WS] Sincronizacao concluida. Total ativo: ${this.activeStreams.size} streams.`);
        } catch (err) {
            logger.error(`[CVD WS] Erro ao sincronizar subscricoes: ${err.message}`);
        }
    }

    shutdown() {
        clearTimeout(this.reconnectTimer);
        clearTimeout(this.subscriptionDebounceTimer);
        clearInterval(this.snapshotTimer);
        clearInterval(this.subscriptionTimer);
        this.reconnectTimer = null;
        this.subscriptionDebounceTimer = null;
        this.snapshotTimer = null;
        this.subscriptionTimer = null;
        this.syncRequested = false;
        this.started = false;

        const socket = this.ws;
        this.ws = null;
        this.socketVersion += 1;
        if (socket) {
            try { socket.close(); } catch (e) { }
        }
    }

    subscribe(symbol) {
        if (!symbol || !symbol.includes('USDT')) return;
        const normalized = symbol.toUpperCase().replace('/', '').replace(':USDT', '');
        this.symbolTouchedAt.set(normalized, Date.now());

        if (!this.symbols.has(normalized)) {
            this.symbols.add(normalized);
            this.cvdData.set(normalized, {
                cvd: 0,
                buyVol: 0,
                sellVol: 0,
                lastPrice: 0,
                history: []
            });
        }

        this.trimTrackedSymbols();
        this.scheduleSubscriptionSync();
    }

    getDirectSymbolLimit() {
        return getBoundedEnvInt('CVD_DIRECT_SYMBOL_LIMIT', DEFAULT_DIRECT_SYMBOL_LIMIT, 10, 200);
    }

    trimTrackedSymbols() {
        const limit = this.getDirectSymbolLimit();
        if (this.symbols.size <= limit) return;

        const ordered = Array.from(this.symbols).sort((a, b) => {
            return (this.symbolTouchedAt.get(a) || 0) - (this.symbolTouchedAt.get(b) || 0);
        });
        const removeCount = this.symbols.size - limit;
        for (const symbol of ordered.slice(0, removeCount)) {
            this.symbols.delete(symbol);
            this.symbolTouchedAt.delete(symbol);
            this.cvdData.delete(symbol);
        }
    }

    getTrackedSymbolsForStreaming() {
        this.trimTrackedSymbols();
        return Array.from(this.symbols);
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
                logger.info(`[CVD WS] Vela de ${timeframe} fechada para ${symbol}.`);
                this.handleKlineCloseTrigger(symbol, timeframe);
            }
        } catch (err) {
            logger.error(`[CVD WS] Erro ao processar candle do fluxo: ${err.message}`);
        }
    }

    async handleKlineCloseTrigger(symbol, timeframe) {
        try {
            const normalizedSymbol = exchange.normalizeSymbol(symbol, 'futures');
            const { Radar } = await import('../models/Radar.js');
            const entry = await Radar.findOne({
                exchange: 'binance',
                marketType: 'futures',
                symbol: normalizedSymbol,
                status: 'MONITORING'
            });

            if (entry) {
                logger.info(`[TEMPO REAL] Vela de ${timeframe} fechada para ativo no radar: ${normalizedSymbol}. Processando gatilhos.`);
                const { radarService } = await import('./scanner/radarService.js');
                const phase = (timeframe === '1m' || timeframe === '5m') ? 'trigger' : 'watcher';
                radarService.processRadarEntry(entry, phase).catch(err => {
                    logger.error(`[RADAR TEMPO REAL] Erro ao processar ${normalizedSymbol}: ${err.message}`);
                });
                return;
            }

            if (timeframe === '1h') {
                logger.info(`[TEMPO REAL] Vela de 1h fechada para ${normalizedSymbol}. Rodando varredura estrutural.`);
                const { runRealTimeScanForSymbol } = await import('./scanner/scannerV2.js');
                runRealTimeScanForSymbol(normalizedSymbol, '1h').catch(err => {
                    logger.error(`[VARREDURA TEMPO REAL] Erro para ${normalizedSymbol}: ${err.message}`);
                });
            }
        } catch (err) {
            logger.error(`[CVD WS] Erro no gatilho de fechamento de vela: ${err.message}`);
        }
    }

    takeSnapshots() {
        this.lastSnapshotAt = Date.now();
        for (const data of this.cvdData.values()) {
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
            } else if (priceChange >= 0 && cvdChange < -(data.buyVol + data.sellVol) * 0.05) {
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
        const readyState = this.ws?.readyState ?? this.WebSocketClient.CLOSED;
        const stateName = {
            [this.WebSocketClient.CONNECTING]: 'CONNECTING',
            [this.WebSocketClient.OPEN]: 'OPEN',
            [this.WebSocketClient.CLOSING]: 'CLOSING',
            [this.WebSocketClient.CLOSED]: 'CLOSED'
        }[readyState] || 'UNKNOWN';

        return {
            connected: readyState === this.WebSocketClient.OPEN,
            state: stateName,
            subscribedSymbols: this.symbols.size,
            trackedSymbols: this.cvdData.size,
            activeStreams: this.activeStreams.size,
            lastOpenAt: this.lastOpenAt,
            lastCloseAt: this.lastCloseAt,
            lastMessageAt: this.lastMessageAt,
            lastSnapshotAt: this.lastSnapshotAt,
            lastError: this.lastError,
            subscriptionSyncInProgress: Boolean(this.syncInFlight)
        };
    }
}

export function createCvdStreamService(options = {}) {
    return new CvdStreamService({ autoConnect: false, startTimers: false, ...options });
}

export const cvdStreamService = createCvdStreamService();

export function startCvdStreamService() {
    if (process.env.CVD_DISABLE_AUTOSTART === 'true') return false;
    return cvdStreamService.start();
}

export function stopCvdStreamService() {
    cvdStreamService.shutdown();
}
