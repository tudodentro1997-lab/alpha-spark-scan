import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateRadarMovement, persistRadarMovement, persistFreshRadarMovement } from '../services/scanner/radarMovementObservation.js';

const step = 15 * 60 * 1000;
const start = Date.UTC(2026, 0, 1);
const thesis = { opportunityId: 'o1', snapshotId: 's1', detectedAt: new Date(start + 1000).toISOString(), price: 100, direction: 'LONG', operational: false,
  priceSource: 'CLOSED_ANALYSIS_CANDLE', priceAsOf: start, priceTimeframe: '15m', identity: { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT' } };
const candle = (offset, close, extra = {}) => ({ time: start + offset * step, closeTime: start + (offset + 1) * step, open: 100, high: Math.max(100, close), low: Math.min(100, close), close, volume: 1, isClosed: true, ...extra });
const identity = { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', timeframe: '15m' };
const evaluate = (candles, options = {}) => evaluateRadarMovement({ thesis, opportunityId: 'o1', candles, identity,
  collection: { ...identity, receivedAt: start + 4 * step }, asOf: start + 4 * step, ...options });

test('deslocamento em alta e baixa nao confirma entrada', () => {
  const rows = [candle(1, 110), candle(2, 120), candle(3, 135)];
  const long = evaluate(rows);
  assert.equal(long.status, 'MOVEMENT_FAVORABLE');
  assert.equal(long.priceChangePct, 35);
  assert.equal(long.entryStatus, 'NOT_EVALUATED');
  assert.equal(long.operational, false);
  const short = evaluate([candle(1, 90), candle(2, 80), candle(3, 65)], { thesis: { ...thesis, direction: 'SHORT' } });
  assert.equal(short.status, 'MOVEMENT_FAVORABLE');
  assert.equal(short.priceChangePct, -35);
});

test('candle aberto ou futuro nao altera o snapshot historico', () => {
  const rows = [candle(1, 110), candle(2, 120), candle(3, 135)];
  assert.deepEqual(evaluate(rows), evaluate([...rows, candle(4, 300, { isClosed: false })]));
  assert.deepEqual(evaluate(rows), evaluate([...rows, candle(4, 300)]));
});

test('dados insuficientes, antigos, duplicados ou fora de ordem nao sao confirmados', () => {
  assert.equal(evaluate([], {}).status, 'DATA_UNAVAILABLE');
  assert.equal(evaluate([candle(3, 110)]).status, 'DATA_INCOMPLETE');
  assert.equal(evaluate([candle(1, 110), candle(3, 120)]).status, 'DATA_INCOMPLETE');
  assert.equal(evaluate([candle(2, 110), candle(1, 120), candle(3, 130)]).status, 'DATA_INVALID');
  assert.equal(evaluate([candle(1, 110), candle(1, 120), candle(2, 120), candle(3, 130)]).status, 'DATA_INVALID');
  assert.equal(evaluate([candle(1, 110), candle(2, 120)], { asOf: start + 6 * step }).status, 'DATA_STALE');
  assert.equal(evaluate([candle(1, 110, { closeTime: start + 3 * step }), candle(2, 120), candle(3, 130)]).status, 'DATA_INVALID');
  assert.equal(evaluate([candle(1, 110, { volume: null }), candle(2, 120), candle(3, 130)]).status, 'DATA_INVALID');
});

test('identidade e baseline ausente falham fechados', () => {
  assert.equal(evaluate([candle(1, 110)], { opportunityId: 'different' }).status, 'DATA_UNAVAILABLE');
  assert.equal(evaluate([candle(1, 110)], { thesis: null }).status, 'DATA_UNAVAILABLE');
  assert.equal(evaluate([candle(1, 110)], { thesis: { ...thesis, price: 0 } }).status, 'DATA_UNAVAILABLE');
  assert.equal(evaluate([candle(1, 110)], { thesis: { ...thesis, priceSource: 'UNVERIFIED' } }).status, 'DATA_UNAVAILABLE');
  assert.equal(evaluate([candle(1, 110)], { thesis: { ...thesis, priceAsOf: start + 2 * step } }).status, 'DATA_UNAVAILABLE');
  assert.equal(evaluate([candle(1, 110)], { collection: { ...identity, symbol: 'ETH/USDT', receivedAt: start + 4 * step } }).status, 'DATA_UNAVAILABLE');
  assert.equal(evaluate([candle(1, 110)], { collection: null }).status, 'DATA_UNAVAILABLE');
});

test('nao aceita candle fechado depois do recebimento informado', () => {
  assert.equal(evaluate([candle(1, 110), candle(2, 120), candle(3, 135)],
    { collection: { ...identity, receivedAt: start + 3 * step } }).status, 'DATA_INVALID');
});

test('persistencia isolada preserva identidade, modo observacional e idempotencia apos reinicio', async () => {
  const rows = [candle(1, 110), candle(2, 120), candle(3, 135)];
  Object.defineProperty(rows, 'collection', { value: { ...identity, receivedAt: start + 4 * step } });
  const entry = { _id: 'r1', exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', opportunityId: 'o1', initialThesis: thesis };
  let calls = 0;
  let written;
  const model = { updateOne: async (query, update) => {
    calls++;
    assert.equal(query._id, 'r1');
    assert.equal(query.opportunityId, 'o1');
    assert.equal(query.status, 'MONITORING');
    assert.equal(update.$set.movementObservation.operational, false);
    assert.ok(query.$or.some(row => row['movementObservation.requestStartedAt']?.$lt === start + 4 * step));
    written = update.$set.movementObservation;
    return { modifiedCount: 1 };
  } };
  const options = { candles: rows, symbol: 'BTC/USDT', marketType: 'spot', model, requestStartedAt: start + 4 * step, asOf: start + 4 * step };
  assert.equal((await persistRadarMovement({ ...options, entry })).stored, true);
  assert.equal(written.status, 'MOVEMENT_FAVORABLE');
  assert.equal((await persistRadarMovement({ ...options, entry: { ...entry, movementObservation: written } })).status, 'ALREADY_PROCESSED');
  assert.equal(calls, 1);
  assert.equal((await persistRadarMovement({ ...options, entry: { ...entry, symbol: 'ETH/USDT' } })).status, 'DATA_UNAVAILABLE');
  assert.equal(calls, 1);
});

test('atualizacao concorrente vencida nao sobrescreve observacao mais recente', async () => {
  const rows = [candle(1, 110), candle(2, 120), candle(3, 135)];
  Object.defineProperty(rows, 'collection', { value: { ...identity, receivedAt: start + 4 * step } });
  const entry = { _id: 'r1', exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', opportunityId: 'o1', initialThesis: thesis };
  const result = await persistRadarMovement({ entry, candles: rows, symbol: 'BTC/USDT', marketType: 'spot',
    model: { updateOne: async () => ({ modifiedCount: 0 }) }, requestStartedAt: start + 4 * step, asOf: start + 4 * step });
  assert.deepEqual(result, { stored: false, status: 'SUPERSEDED' });
});

test('coleta invalida mais nova invalida observacao anterior', async () => {
  let saved;
  const entry = { _id: 'r1', exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', opportunityId: 'o1', initialThesis: thesis,
    movementObservation: { requestStartedAt: start + step, status: 'MOVEMENT_FAVORABLE', validUntil: start + 5 * step } };
  const result = await persistRadarMovement({ entry, candles: [], symbol: 'BTC/USDT', marketType: 'spot',
    model: { updateOne: async (_, update) => { saved = update.$set.movementObservation; return { modifiedCount: 1 }; } },
    requestStartedAt: start + 2 * step, asOf: start + 2 * step });
  assert.equal(result.status, 'DATA_UNAVAILABLE');
  assert.equal(saved.validUntil, 0);
  assert.equal(saved.operational, false);
});

test('checkpoint incremental acompanha mais de 56 candles sem inventar historico', async () => {
  const entry = { _id: 'r1', exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', opportunityId: 'o1', initialThesis: thesis };
  const model = { updateOne: async (_, update) => { Object.assign(entry, structuredClone(update.$set)); return { modifiedCount: 1 }; } };
  const collect = async (rows, n) => {
    const now = start + n * step;
    Object.defineProperty(rows, 'collection', { value: { ...identity, receivedAt: now } });
    return persistRadarMovement({ entry, candles: rows, symbol: 'BTC/USDT', marketType: 'spot', model,
      requestStartedAt: now, asOf: now, incremental: true });
  };
  assert.equal((await collect([candle(1, 110), candle(2, 120), candle(3, 121)], 4)).status, 'MOVEMENT_FAVORABLE');
  assert.ok(entry.movementObservationCheckpoint);
  for (let n = 5; n <= 64; n++) {
    const rows = Array.from({ length: Math.min(n - 1, 56) }, (_, i) => {
      const offset = n - Math.min(n - 1, 56) + i;
      return candle(offset, ({ 1: 110, 2: 120, 3: 121 })[offset] ?? 100 + offset / 2);
    });
    assert.equal((await collect(rows, n)).status, 'MOVEMENT_FAVORABLE', `n=${n}`);
  }
  assert.equal(entry.movementObservation.closedCandlesSinceDetection, 63);
  assert.equal(entry.movementObservation.operational, false);
  assert.equal(entry.movementObservation.entryStatus, 'NOT_EVALUATED');
});

test('lacuna ou candle ancora revisado invalidam observacao sem apagar checkpoint', async () => {
  const entry = { _id: 'r1', exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', opportunityId: 'o1', initialThesis: thesis };
  const model = { updateOne: async (_, update) => { Object.assign(entry, structuredClone(update.$set)); return { modifiedCount: 1 }; } };
  const put = async (rows, n) => {
    const now = start + n * step; Object.defineProperty(rows, 'collection', { value: { ...identity, receivedAt: now } });
    return persistRadarMovement({ entry, candles: rows, symbol: 'BTC/USDT', marketType: 'spot', model,
      requestStartedAt: now, asOf: now, incremental: true });
  };
  await put([candle(1, 101), candle(2, 102), candle(3, 103)], 4);
  const snapshot = entry.movementObservationCheckpoint.observation.snapshotId;
  assert.equal((await put([candle(3, 103), candle(5, 105)], 6)).status, 'DATA_INCOMPLETE');
  assert.equal(entry.movementObservation.validUntil, 0);
  assert.equal(entry.movementObservationCheckpoint.observation.snapshotId, snapshot);
  assert.equal((await put([candle(3, 104), candle(4, 104), candle(5, 105), candle(6, 106)], 7)).status, 'DATA_INCOMPLETE');
  assert.equal(entry.movementObservationCheckpoint.observation.snapshotId, snapshot);
  assert.equal((await put([candle(3, 103), candle(4, 104), candle(5, 105), candle(6, 106), candle(7, 107)], 8)).status, 'MOVEMENT_FAVORABLE');
  assert.equal(entry.movementObservation.closedCandlesSinceDetection, 7);
});

test('revisao do candle ancora tambem e recusada quando a janela inicial ainda existe', async () => {
  const entry = { _id: 'r1', exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', opportunityId: 'o1', initialThesis: thesis };
  const model = { updateOne: async (_, update) => { Object.assign(entry, structuredClone(update.$set)); return { modifiedCount: 1 }; } };
  const put = async (rows, n) => {
    const now = start + n * step; Object.defineProperty(rows, 'collection', { value: { ...identity, receivedAt: now } });
    return persistRadarMovement({ entry, candles: rows, symbol: 'BTC/USDT', marketType: 'spot', model,
      requestStartedAt: now, asOf: now, incremental: true });
  };
  await put([candle(1, 101), candle(2, 102), candle(3, 103)], 4);
  const snapshot = entry.movementObservationCheckpoint.observation.snapshotId;
  assert.equal((await put([candle(1, 101), candle(2, 102), candle(3, 104), candle(4, 105)], 5)).status, 'DATA_INVALID');
  assert.equal(entry.movementObservationCheckpoint.observation.snapshotId, snapshot);
});

test('tarefa incremental rele o documento e recusa oportunidade substituida', async () => {
  const old = { _id: 'r1', exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', opportunityId: 'o1', initialThesis: thesis };
  const rows = [candle(1, 110), candle(2, 120), candle(3, 135)];
  Object.defineProperty(rows, 'collection', { value: { ...identity, receivedAt: start + 4 * step } });
  let writes = 0;
  const model = { findById: () => ({ lean: async () => ({ ...old, opportunityId: 'replacement' }) }),
    updateOne: async () => { writes++; return { modifiedCount: 1 }; } };
  const result = await persistFreshRadarMovement({ entry: old, candles: rows, symbol: 'BTC/USDT', marketType: 'spot', model,
    requestStartedAt: start + 4 * step, asOf: start + 4 * step });
  assert.equal(result.status, 'IDENTITY_CHANGED');
  assert.equal(writes, 0);
});
