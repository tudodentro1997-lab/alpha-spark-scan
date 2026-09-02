import test from 'node:test';
import assert from 'node:assert/strict';

process.env.CVD_DISABLE_AUTOSTART = 'true';
const { CvdStreamService, shouldAutoStartCvd } = await import('../services/cvdStreamService.js');

class FakeWebSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;

    constructor(readyState = FakeWebSocket.CONNECTING) {
        this.readyState = readyState;
        this.sent = [];
    }

    send(payload) {
        if (this.readyState !== FakeWebSocket.OPEN) {
            throw new Error(`WebSocket is not open: readyState ${this.readyState} (CONNECTING)`);
        }
        this.sent.push(JSON.parse(payload));
    }

    close() {
        this.readyState = FakeWebSocket.CLOSED;
    }
}

function deferred() {
    let resolve;
    const promise = new Promise(done => {
        resolve = done;
    });
    return { promise, resolve };
}

function createService(settingsProvider) {
    return new CvdStreamService({
        WebSocketClient: FakeWebSocket,
        settingsProvider,
        radarProvider: async () => [],
        exchangeClient: { fetchMarketOverview: async () => [] },
        autoConnect: false,
        startTimers: false
    });
}

test('CVD nao inicia conexao persistente dentro do runner de testes', () => {
    assert.equal(shouldAutoStartCvd({ NODE_TEST_CONTEXT: 'child-v8' }), false);
    assert.equal(shouldAutoStartCvd({ CVD_DISABLE_AUTOSTART: 'true' }), false);
    assert.equal(shouldAutoStartCvd({}), true);
});

test('CVD aguarda nova conexao aberta quando o socket muda durante a sincronizacao', async () => {
    const settingsGate = deferred();
    const service = createService(() => settingsGate.promise);
    const originalSocket = new FakeWebSocket(FakeWebSocket.OPEN);
    service.ws = originalSocket;

    const pendingSync = service.syncSubscriptions();
    await Promise.resolve();

    const connectingSocket = new FakeWebSocket(FakeWebSocket.CONNECTING);
    service.ws = connectingSocket;
    service.socketVersion += 1;
    settingsGate.resolve({ value: { mode: 'FOCUS', focusedAssets: ['BTC'] } });

    await pendingSync;

    assert.equal(originalSocket.sent.length, 0);
    assert.equal(connectingSocket.sent.length, 0);

    connectingSocket.readyState = FakeWebSocket.OPEN;
    await service.syncSubscriptions();

    assert.equal(connectingSocket.sent.length, 1);
    assert.equal(connectingSocket.sent[0].method, 'SUBSCRIBE');
    assert.deepEqual(connectingSocket.sent[0].params, ['btcusdt@kline_1h', 'btcusdt@kline_15m']);
    service.shutdown();
});

test('CVD nao envia inscricoes duplicadas quando varias sincronizacoes chegam juntas', async () => {
    const settingsGate = deferred();
    const service = createService(() => settingsGate.promise);
    const socket = new FakeWebSocket(FakeWebSocket.OPEN);
    service.ws = socket;

    const firstSync = service.syncSubscriptions();
    const secondSync = service.syncSubscriptions();

    assert.equal(firstSync, secondSync);
    settingsGate.resolve({ value: { mode: 'FOCUS', focusedAssets: ['ETH'] } });
    await Promise.all([firstSync, secondSync]);

    const subscriptions = socket.sent.filter(message => message.method === 'SUBSCRIBE');
    assert.equal(subscriptions.length, 1);
    assert.deepEqual(subscriptions[0].params, ['ethusdt@kline_1h', 'ethusdt@kline_15m']);
    service.shutdown();
});
