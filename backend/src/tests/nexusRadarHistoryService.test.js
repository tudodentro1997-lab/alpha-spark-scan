import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NexusRadarDetection } from '../models/NexusRadarDetection.js';
import {
  buildNexusMatchSnapshot,
  calculateNexusMovementPercent,
  normalizeNexusSymbol,
  recordNexusRadarDetection,
  selectBestNexusDetection
} from '../services/nexusRadarHistoryService.js';

const confirmedAt = '2026-07-10T12:00:00.000Z';
const baseSignal = {
  market: 'spot',
  symbol: 'BTC/USDT',
  direction: 'LONG',
  timeframe: '15m',
  confirmedAt,
  confirmedPrice: 105
};

const detection = {
  _id: 'detection-1',
  market: 'spot',
  symbol: 'BTCUSDT',
  normalizedSymbol: 'BTCUSDT',
  direction: 'LONG',
  timeframe: '15m',
  detectedPrice: 100,
  score: 76,
  detectedAt: '2026-07-10T10:00:00.000Z',
  validUntil: '2026-07-10T16:00:00.000Z',
  status: 'VALID',
  structuralContext: { setupType: 'PULLBACK' }
};

describe('nexusRadarHistoryService', () => {
  it('normaliza formatos diferentes do mesmo ativo', () => {
    assert.equal(normalizeNexusSymbol('BTC/USDT'), 'BTCUSDT');
    assert.equal(normalizeNexusSymbol('btc-usdt'), 'BTCUSDT');
    assert.equal(normalizeNexusSymbol('BTC/USDT:USDT'), 'BTCUSDT');
  });

  it('encontra deteccao anterior valida para o mesmo movimento', () => {
    const matched = selectBestNexusDetection([detection], {
      ...baseSignal,
      structuralContext: { setupType: 'PULLBACK' }
    });
    assert.equal(matched._id, 'detection-1');
  });

  it('rejeita direcao oposta, deteccao invalidada, expirada e posterior', () => {
    assert.equal(selectBestNexusDetection([{ ...detection, direction: 'SHORT' }], baseSignal), null);
    assert.equal(selectBestNexusDetection([{ ...detection, status: 'INVALIDATED' }], baseSignal), null);
    assert.equal(selectBestNexusDetection([{ ...detection, validUntil: '2026-07-10T11:00:00.000Z' }], baseSignal), null);
    assert.equal(selectBestNexusDetection([{ ...detection, detectedAt: '2026-07-10T12:01:00.000Z' }], baseSignal), null);
  });

  it('prioriza timeframe exato sobre candidato compativel', () => {
    const matched = selectBestNexusDetection([
      { ...detection, _id: 'compatible-5m', timeframe: '5m', score: 99, detectedAt: '2026-07-10T11:30:00.000Z' },
      { ...detection, _id: 'exact-15m', timeframe: '15m', score: 70, detectedAt: '2026-07-10T10:30:00.000Z' }
    ], baseSignal);
    assert.equal(matched._id, 'exact-15m');
  });

  it('calcula movimento LONG e SHORT sem converter perda em ganho', () => {
    assert.equal(calculateNexusMovementPercent('LONG', 100, 105), 5);
    assert.equal(calculateNexusMovementPercent('SHORT', 100, 95), 5);
    assert.equal(calculateNexusMovementPercent('SHORT', 100, 105), -5);
  });

  it('gera snapshot imutavel com antecedencia e movimento', () => {
    const snapshot = buildNexusMatchSnapshot(detection, baseSignal);
    assert.equal(snapshot.matched, true);
    assert.equal(snapshot.leadTimeSeconds, 7200);
    assert.equal(snapshot.movementPercent, 5);
    assert.equal(snapshot.timeframe, '15m');
  });

  it('registra deteccao de forma idempotente pelo radarEntryId', async () => {
    const original = NexusRadarDetection.findOneAndUpdate;
    const calls = [];
    NexusRadarDetection.findOneAndUpdate = async (...args) => {
      calls.push(args);
      return { _id: 'stored-detection' };
    };
    try {
      const input = {
        radarEntry: {
          _id: '507f1f77bcf86cd799439011',
          symbol: 'BTC/USDT',
          marketType: 'spot',
          signal: 'LONG',
          timeframe: '15m',
          firstDetectedPrice: 100,
          firstDetectedScore: 76,
          firstDetectedAt: new Date('2026-07-10T10:00:00.000Z'),
          expiresAt: new Date('2026-07-10T16:00:00.000Z')
        },
        analysis: { setupType: 'PULLBACK' },
        executionPlan: { levels: {} }
      };
      await recordNexusRadarDetection(input);
      await recordNexusRadarDetection(input);
      assert.equal(calls.length, 2);
      assert.deepEqual(calls[0][0], calls[1][0]);
      assert.equal(calls[0][2].upsert, true);
      assert.equal(calls[0][1].$setOnInsert.normalizedSymbol, 'BTCUSDT');
    } finally {
      NexusRadarDetection.findOneAndUpdate = original;
    }
  });
});
