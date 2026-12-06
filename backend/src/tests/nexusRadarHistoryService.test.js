import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NexusRadarDetection } from '../models/NexusRadarDetection.js';
import { Radar } from '../models/Radar.js';
import {
  buildNexusMatchSnapshot,
  calculateNexusMovementPercent,
  extractNexusDetectionBlockers,
  getManualAnalysisRadarContext,
  normalizeNexusSymbol,
  recordNexusRadarDetection,
  selectBestNexusDetection
} from '../services/nexusRadarHistoryService.js';

function queryResult(value) {
  return {
    select() { return this; },
    sort() { return this; },
    limit() { return this; },
    lean: async () => value
  };
}

async function withRadarContextModels({ liveRadar = null, detections = [], error = null }, callback) {
  const originalLiveFind = Radar.findOne;
  const originalDetectionFind = NexusRadarDetection.find;
  Radar.findOne = () => {
    if (error) throw error;
    return queryResult(liveRadar);
  };
  NexusRadarDetection.find = (query = {}) => {
    if (error) throw error;
    const matched = detections.filter((entry) => (
      (!query.exchange || entry.exchange === query.exchange) &&
      (!query.market || entry.market === query.market) &&
      (!query.normalizedSymbol || entry.normalizedSymbol === query.normalizedSymbol)
    ));
    return queryResult(matched);
  };
  try {
    return await callback();
  } finally {
    Radar.findOne = originalLiveFind;
    NexusRadarDetection.find = originalDetectionFind;
  }
}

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
          exchange: 'binance',
          symbol: 'BTC/USDT',
          marketType: 'spot',
          signal: 'LONG',
          timeframe: '15m',
          firstDetectedPrice: 100,
          firstDetectedScore: 76,
          firstDetectedAt: new Date('2026-07-10T10:00:00.000Z'),
          expiresAt: new Date('2026-07-10T16:00:00.000Z')
        },
        analysis: {
          setupType: 'PULLBACK',
          executionBlockers: ['TRADE_QUALITY_POOR'],
          scoreBreakdown: [{ reason: 'VOLUME_EXPANSION' }]
        },
        executionPlan: { levels: {}, displayReasons: ['SQUEEZE'] },
        notifyObservation: async () => ({ sent: false, reason: 'TEST_ISOLATED' }),
        captureInitialEvidence: true
      };
      await recordNexusRadarDetection(input);
      await recordNexusRadarDetection(input);
      assert.equal(calls.length, 2);
      assert.deepEqual(calls[0][0], calls[1][0]);
      assert.equal(calls[0][2].upsert, true);
      assert.equal(calls[0][1].$setOnInsert.normalizedSymbol, 'BTCUSDT');
      assert.equal(calls[0][1].$setOnInsert.exchange, 'binance');
      assert.equal(calls[0][1].$setOnInsert.directionAuthority, 'OFFICIAL_ANALYSIS');
      assert.equal(calls[0][1].$setOnInsert.officialDirection, 'LONG');
      assert.deepEqual(calls[0][1].$setOnInsert.reasonsAtDetection, ['SQUEEZE', 'VOLUME_EXPANSION']);
      assert.equal(calls[0][1].$setOnInsert.reasonsCapturedAtDetection, true);
      assert.deepEqual(calls[0][1].$setOnInsert.blockersAtDetection, ['TRADE_QUALITY_POOR']);
      assert.equal(calls[0][1].$setOnInsert.blockersCapturedAtDetection, true);
    } finally {
      NexusRadarDetection.findOneAndUpdate = original;
    }
  });

  it('persiste promocao do Radar como observacao sem reescrever a decisao oficial', async () => {
    const original = NexusRadarDetection.findOneAndUpdate;
    let stored = null;
    let notification = null;
    const chart = Object.freeze({ mimeType: 'image/svg+xml', content: '<svg>fixture</svg>' });
    NexusRadarDetection.findOneAndUpdate = async (_query, update) => {
      stored = update.$setOnInsert;
      return { _id: 'stored-observation' };
    };
    try {
      await recordNexusRadarDetection({
        radarEntry: {
          _id: '507f1f77bcf86cd799439012',
          exchange: 'binance',
          symbol: 'SUI/USDT',
          marketType: 'spot',
          signal: 'NO_TRADE',
          officialScore: 18,
          observationScore: 58,
          radarObservation: { direction: 'LONG', score: 58, authority: 'OBSERVATIONAL_ONLY' },
          timeframe: '15m',
          firstDetectedPrice: 2.13,
          firstDetectedAt: new Date('2026-07-10T10:00:00.000Z')
        },
        analysis: {
          rawSignal: 'NO_TRADE',
          score100: 18,
          radarObservation: { direction: 'LONG', score: 58, reasons: ['volatility_squeeze'] },
          earlyMove: { reasons: ['volatility_squeeze'] }
        },
        executionPlan: { direction: 'NO_TRADE', state: 'WATCHING' },
        radarObservationChart: chart,
        notifyObservation: async value => { notification = value; return { sent: false, reason: 'TEST_ISOLATED' }; },
        captureInitialEvidence: true
      });

      assert.strictEqual(stored.direction, 'LONG');
      assert.strictEqual(stored.directionAuthority, 'RADAR_OBSERVATION');
      assert.strictEqual(stored.officialDirection, 'NO_TRADE');
      assert.strictEqual(stored.officialScore, 18);
      assert.strictEqual(stored.score, 58);
      assert.deepStrictEqual(stored.reasonsAtDetection, ['volatility_squeeze']);
      assert.strictEqual(notification.radarObservationChart, chart);
      assert.strictEqual(notification.executionPlan.state, 'WATCHING');
    } finally {
      NexusRadarDetection.findOneAndUpdate = original;
    }
  });

  it('retorna contexto manual real, separado por momento e por permissao', async () => {
    const radarEntryId = 'radar-spot-1';
    await withRadarContextModels({
      liveRadar: {
        _id: radarEntryId,
        exchange: 'binance',
        symbol: 'BTC/USDT',
        marketType: 'spot',
        signal: 'LONG',
        timeframe: '15m',
        firstDetectedAt: new Date('2026-07-10T09:00:00.000Z'),
        firstDetectedPrice: 100,
        firstDetectedScore: 76,
        firstDetectedSignal: 'LONG',
        firstDetectedRoute: 'PULLBACK',
        firstDetectedSetupType: 'PULLBACK_LONG',
        lastObservedPrice: 105,
        score100: 84,
        watcherState: 'SCOUT_READY',
        status: 'MONITORING',
        expiresAt: new Date('2026-07-10T12:00:00.000Z'),
        lastCheckedAt: new Date('2026-07-10T09:55:00.000Z')
      },
      detections: [{
        radarEntryId,
        exchange: 'binance',
        market: 'spot',
        symbol: 'BTC/USDT',
        normalizedSymbol: 'BTCUSDT',
        direction: 'LONG',
        timeframe: '15m',
        detectedPrice: 100,
        score: 76,
        detectedAt: new Date('2026-07-10T09:00:00.000Z'),
        status: 'VALID',
        initialWatcherState: 'WATCHING',
        reasonsAtDetection: ['SQUEEZE', 'VOLUME_EXPANSION'],
        reasonsCapturedAtDetection: true,
        blockersAtDetection: ['TRADE_QUALITY_POOR'],
        blockersCapturedAtDetection: true,
        validUntil: new Date('2026-07-10T15:00:00.000Z')
      }]
    }, async () => {
      const context = await getManualAnalysisRadarContext({
        exchange: 'binance',
        symbol: 'BTC/USDT',
        marketType: 'spot',
        requestedAt: '2026-07-10T10:00:00.000Z',
        currentPrice: 105,
        unlockedSignals: [`radar_${radarEntryId}`]
      });
      assert.equal(context.available, true);
      assert.equal(context.found, true);
      assert.equal(context.detectedBeforeSearch, true);
      assert.equal(context.visibility.detailed, true);
      assert.equal(context.firstDetection.price, 100);
      assert.deepEqual(context.firstDetection.reasons, ['SQUEEZE', 'VOLUME_EXPANSION']);
      assert.deepEqual(context.firstDetection.evidence, ['SQUEEZE', 'VOLUME_EXPANSION']);
      assert.deepEqual(context.firstDetection.blockers, ['TRADE_QUALITY_POOR']);
      assert.equal(context.current.rawPriceChangePct, 5);
      assert.equal(context.current.contextualMovePct, 5);
      assert.equal(context.status.raw, 'SCOUT_READY');
      assert.equal(context.latestDetection.score, 84);
    });
  });

  it('nao chama deteccao posterior de monitoramento anterior', async () => {
    await withRadarContextModels({
      detections: [{
        radarEntryId: 'after-search', exchange: 'binance', market: 'spot', symbol: 'BTC/USDT', normalizedSymbol: 'BTCUSDT',
        direction: 'LONG', timeframe: '15m', detectedPrice: 100, score: 70,
        detectedAt: new Date('2026-07-10T10:01:00.000Z'), status: 'VALID', validUntil: new Date('2026-07-10T16:00:00.000Z')
      }]
    }, async () => {
      const context = await getManualAnalysisRadarContext({
        exchange: 'binance', symbol: 'BTC/USDT', marketType: 'spot',
        requestedAt: '2026-07-10T10:00:00.000Z', currentPrice: 101, isAdmin: true
      });
      assert.equal(context.found, true);
      assert.equal(context.detectedBeforeSearch, false);
    });
  });

  it('mantem Spot e Futures isolados e nao vaza detalhes sem desbloqueio', async () => {
    await withRadarContextModels({
      detections: [{
        radarEntryId: 'futures-only', exchange: 'binance', market: 'futures', symbol: 'BTC/USDT', normalizedSymbol: 'BTCUSDT',
        direction: 'SHORT', timeframe: '15m', detectedPrice: 100, score: 90,
        detectedAt: new Date('2026-07-10T09:00:00.000Z'), status: 'VALID', validUntil: new Date('2026-07-10T16:00:00.000Z'),
        reasonsAtDetection: ['FUTURES_ONLY'], reasonsCapturedAtDetection: true
      }]
    }, async () => {
      const spot = await getManualAnalysisRadarContext({
        exchange: 'binance', symbol: 'BTC/USDT', marketType: 'spot', requestedAt: '2026-07-10T10:00:00.000Z', currentPrice: 99
      });
      assert.equal(spot.found, false);

      const futures = await getManualAnalysisRadarContext({
        exchange: 'binance', symbol: 'BTC/USDT', marketType: 'futures', requestedAt: '2026-07-10T10:00:00.000Z', currentPrice: 99
      });
      assert.equal(futures.found, true);
      assert.equal(futures.visibility.detailed, false);
      assert.equal(futures.firstDetection, undefined);
      assert.equal(futures.latestDetection, undefined);
      assert.deepEqual(futures.timeline, []);
      assert.equal(futures.teaser.firstDetection.price, 100);
      assert.equal(futures.teaser.current.contextualMovePct, 1);
      assert.equal(futures.teaser.evidenceCount, 1);
      assert.equal(futures.teaser.firstDetection.score, undefined);
    });
  });

  it('deriva historico expirado, preserva variacao bruta SHORT e nao inventa motivos', async () => {
    await withRadarContextModels({
      liveRadar: {
        _id: 'expired-short', exchange: 'binance', symbol: 'BTC/USDT', marketType: 'futures', signal: 'SHORT', timeframe: '15m',
        firstDetectedAt: new Date('2026-07-10T08:00:00.000Z'), firstDetectedPrice: 100, watcherState: 'SCOUT_READY',
        status: 'MONITORING', expiresAt: new Date('2026-07-10T09:00:00.000Z')
      },
      detections: [{
        radarEntryId: 'expired-short', exchange: 'binance', market: 'futures', symbol: 'BTC/USDT', normalizedSymbol: 'BTCUSDT',
        direction: 'SHORT', timeframe: '15m', detectedPrice: 100, score: 71,
        detectedAt: new Date('2026-07-10T08:00:00.000Z'), status: 'VALID', validUntil: new Date('2026-07-10T09:00:00.000Z'),
        reasonsAtDetection: [], reasonsCapturedAtDetection: false
      }]
    }, async () => {
      const context = await getManualAnalysisRadarContext({
        exchange: 'binance', symbol: 'BTC/USDT', marketType: 'futures',
        requestedAt: '2026-07-10T10:00:00.000Z', currentPrice: 95, isAdmin: true
      });
      assert.equal(context.status.raw, 'EXPIRED');
      assert.equal(context.current.rawPriceChangePct, -5);
      assert.equal(context.current.contextualMovePct, 5);
      assert.equal(context.firstDetection.reasonsAvailable, false);
      assert.deepEqual(context.firstDetection.reasons, []);
    });
  });

  it('mantem uma deteccao invalidada como historico, sem chama-la de ativa', async () => {
    await withRadarContextModels({
      detections: [{
        radarEntryId: 'invalidated-spot', exchange: 'binance', market: 'spot', symbol: 'BTC/USDT', normalizedSymbol: 'BTCUSDT',
        direction: 'LONG', timeframe: '15m', detectedPrice: 100, score: 71,
        detectedAt: new Date('2026-07-10T08:00:00.000Z'), status: 'INVALIDATED', validUntil: new Date('2026-07-10T16:00:00.000Z')
      }]
    }, async () => {
      const context = await getManualAnalysisRadarContext({
        exchange: 'binance', symbol: 'BTC/USDT', marketType: 'spot',
        requestedAt: '2026-07-10T10:00:00.000Z', currentPrice: 101, isAdmin: true
      });
      assert.equal(context.found, true);
      assert.equal(context.detectedBeforeSearch, true);
      assert.equal(context.status.raw, 'INVALIDATED');
      assert.equal(context.status.isActive, false);
    });
  });

  it('falha fechada no enriquecimento sem interromper a analise manual', async () => {
    await withRadarContextModels({ error: new Error('mongo unavailable') }, async () => {
      const context = await getManualAnalysisRadarContext({
        exchange: 'binance', symbol: 'BTC/USDT', marketType: 'spot', currentPrice: 100
      });
      assert.equal(context.available, false);
      assert.equal(context.reason, 'RADAR_CONTEXT_UNAVAILABLE');
    });
  });

  it('extrai apenas blockers realmente presentes na captura original', () => {
    assert.deepEqual(extractNexusDetectionBlockers({
      executionBlockers: ['TRADE_QUALITY_POOR'],
      entryTiming: { blockers: ['ENTRY_TOO_LATE_WAIT_PULLBACK'] }
    }, {
      checks: { blockers: ['TRADE_QUALITY_POOR', 'RISK_GUARD_BLOCKED'] },
      reasons: ['nao-e-blocker']
    }), [
      'TRADE_QUALITY_POOR',
      'ENTRY_TOO_LATE_WAIT_PULLBACK',
      'RISK_GUARD_BLOCKED'
    ]);
  });
});
