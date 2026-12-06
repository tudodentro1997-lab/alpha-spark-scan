import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { collectSharedKronosHistory } from '../services/quant/sharedKronosHistory.js';

const step = 300_000;
const now = 1_800_000_000_000;
const identity = { symbol: 'BTC/USDT', exchange: 'binance', market: 'spot', timeframe: '5m', now };

function rows({ count = 513, includeOpen = true } = {}) {
  return Array.from({ length: count }, (_, i) => {
    const time = now - (count - i - (includeOpen ? 1 : 0)) * step;
    return { time, openTime: time, closeTime: time + step, isClosed: time + step <= now,
      open: 100, high: 102, low: 99, close: 101, volume: 10 };
  });
}

function service(raw, changes = {}) {
  const calls = [];
  return {
    calls,
    async fetchOHLCV(symbol, timeframe, limit, exchange, market) {
      calls.push({ symbol, timeframe, limit, exchange, market });
      const data = raw.map(c => ({ ...c }));
      Object.defineProperty(data, 'collection', { value: {
        symbol, timeframe, exchange, marketType: market, requestedLimit: limit, ...changes
      } });
      return data;
    }
  };
}

describe('shared Kronos history', () => {
  it('requests 513 and returns the same 512 closed bars with source and hash', async () => {
    const exchangeService = service(rows());
    const result = await collectSharedKronosHistory({ ...identity, exchangeService });
    assert.equal(exchangeService.calls[0].limit, 513);
    assert.equal(result.snapshot.candles.length, 512);
    assert.equal(result.snapshot.candles.at(-1).time + step, now);
    assert.equal(result.snapshot.symbol, identity.symbol);
    assert.equal(result.snapshot.exchange, identity.exchange);
    assert.equal(result.operational, false);
    assert.equal(result.dataTransport, 'shared_exchange_service');
    assert.equal(result.lastClosedAt, now);
    assert.equal(result.collectedAt, now);
    assert.equal(result.validUntil, now + step);
    assert.match(result.envelope.snapshotId, /^[a-f0-9]{64}$/);
  });
  it('retains the declared isolated public transport and rejects unknown transport', async () => {
    const result = await collectSharedKronosHistory({ ...identity, exchangeService: service(rows(), { transport: 'isolated_public_ccxt' }) });
    assert.equal(result.dataTransport, 'isolated_public_ccxt');
    await assert.rejects(collectSharedKronosHistory({ ...identity, exchangeService: service(rows(), { transport: 'unrecognized' }) }), /HISTORY_TRANSPORT_UNVERIFIED/);
  });

  it('keeps the closed timestamp in the envelope when collection finishes later', async () => {
    const result = await collectSharedKronosHistory({ ...identity, now: now + 1, exchangeService: service(rows()) });
    assert.equal(result.snapshot.asOf, now);
    assert.equal(result.lastClosedAt, now);
    assert.equal(result.collectedAt, now + 1);
    assert.equal(result.validUntil, now + step);
  });

  it('does not discard an already closed last candle', async () => {
    const result = await collectSharedKronosHistory({ ...identity, exchangeService: service(rows({ includeOpen: false })) });
    assert.equal(result.snapshot.candles.at(-1).time + step, now);
  });

  it('accepts canonical openTime without a separate time field', async () => {
    const data = rows().map(({ time: _time, ...candle }) => candle);
    const result = await collectSharedKronosHistory({ ...identity, exchangeService: service(data) });
    assert.equal(result.snapshot.candles.length, 512);
    assert.equal(result.snapshot.candles.at(-1).time + step, now);
  });

  it('freezes the snapshot and its candles before sharing', async () => {
    const result = await collectSharedKronosHistory({ ...identity, exchangeService: service(rows()) });
    assert.equal(Object.isFrozen(result.snapshot.candles), true);
    assert.throws(() => { result.snapshot.candles[0].close = 1; }, TypeError);
    assert.throws(() => { result.envelope.payload = '{}'; }, TypeError);
  });

  it('rejects contradictory close timestamps', async () => {
    const data = rows();
    data[20].closeTime += 1;
    await assert.rejects(collectSharedKronosHistory({ ...identity, exchangeService: service(data) }), /HISTORY_CANDLE_TIME_MISMATCH/);
  });

  it('rejects contradictory alternate timestamp aliases', async () => {
    for (const change of [c => { c.timestamp = c.time + step; }, c => { c.closeTimestamp = c.closeTime + 1; }]) {
      const data = rows(); change(data[20]);
      await assert.rejects(collectSharedKronosHistory({ ...identity, exchangeService: service(data) }), /HISTORY_CANDLE_TIME_MISMATCH/);
    }
  });

  it('rejects insufficient history', async () => {
    await assert.rejects(collectSharedKronosHistory({ ...identity, exchangeService: service(rows({ count: 512 })) }), /INSUFFICIENT_CLOSED_CANDLES/);
  });

  it('rejects metadata for another symbol, source, market, timeframe or limit', async () => {
    for (const changed of [{ symbol: 'ETH/USDT' }, { exchange: 'bybit' }, { marketType: 'futures' },
      { timeframe: '15m' }, { requestedLimit: 512 }]) {
      await assert.rejects(collectSharedKronosHistory({ ...identity, exchangeService: service(rows(), changed) }), /HISTORY_IDENTITY_UNVERIFIED/);
    }
  });

  it('rejects missing provenance rather than assuming the source', async () => {
    await assert.rejects(collectSharedKronosHistory({ ...identity, exchangeService: { fetchOHLCV: async () => rows() } }), /HISTORY_IDENTITY_UNVERIFIED/);
  });

  it('rejects duplicate and gapped timestamps', async () => {
    for (const mutate of [data => { data[8].time = data[7].time; }, data => { data[8].time += step; }]) {
      const data = rows(); mutate(data);
      await assert.rejects(collectSharedKronosHistory({ ...identity, exchangeService: service(data) }));
    }
  });

  it('rejects invalid OHLC and missing volume', async () => {
    for (const mutate of [data => { data[8].high = 1; }, data => { data[8].volume = null; }]) {
      const data = rows(); mutate(data);
      await assert.rejects(collectSharedKronosHistory({ ...identity, exchangeService: service(data) }));
    }
  });

  it('rejects stale histories and future candles', async () => {
    await assert.rejects(collectSharedKronosHistory({ ...identity, now: now + step * 2, exchangeService: service(rows()) }), /STALE/);
    const data = rows(); data.at(-1).isClosed = true;
    await assert.rejects(collectSharedKronosHistory({ ...identity, exchangeService: service(data) }), /HISTORY_CANDLE_TIME_MISMATCH/);
  });

  it('keeps identities isolated across assets and exchanges', async () => {
    const a = await collectSharedKronosHistory({ ...identity, exchangeService: service(rows()) });
    const b = await collectSharedKronosHistory({ ...identity, symbol: 'ETH/USDT', exchange: 'bybit', exchangeService: service(rows()) });
    assert.notEqual(a.envelope.snapshotId, b.envelope.snapshotId);
    assert.equal(b.snapshot.symbol, 'ETH/USDT');
  });

  it('rejects unsupported traditional markets and timeframes explicitly', async () => {
    for (const overrides of [{ market: 'commodity' }, { timeframe: '1d' }]) {
      await assert.rejects(collectSharedKronosHistory({ ...identity, ...overrides, exchangeService: service(rows()) }), /UNSUPPORTED_OR_INVALID_HISTORY_REQUEST/);
    }
  });

  it('fails closed for unavailable or oversized responses', async () => {
    await assert.rejects(collectSharedKronosHistory({ ...identity, exchangeService: { fetchOHLCV: async () => null } }), /INVALID_HISTORY_RESPONSE/);
    await assert.rejects(collectSharedKronosHistory({ ...identity, exchangeService: service(rows({ count: 514 })) }), /INVALID_HISTORY_RESPONSE/);
  });

  it('rechecks freshness after a slow collection', async () => {
    let current = now;
    const exchangeService = service(rows());
    const fetch = exchangeService.fetchOHLCV.bind(exchangeService);
    exchangeService.fetchOHLCV = async (...args) => {
      const result = await fetch(...args);
      current = now + step * 2;
      return result;
    };
    await assert.rejects(collectSharedKronosHistory({ ...identity, now: undefined, clock: () => current, exchangeService }), /STALE/);
  });
});
