import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Settings } from '../models/Settings.js';
import {
  buildAutoSignalExecutionContract,
  buildAutoSignalFeedItem,
  buildAutoSignalSnapshot,
  getAutoSignalFeed,
  publishAutoSignalFeed,
} from '../services/autoSignalFeedService.js';

const validLong = {
  symbol: 'BTC/USDT',
  marketType: 'spot',
  rawSignal: 'LONG',
  signalStage: 'ENTRY',
  confidenceScore: 82,
  entryPrice: 65000,
  stopLoss: 64000,
  takeProfit1: 67000,
  takeProfit2: 69000,
  takeProfit3: 72000,
  setupType: 'PULLBACK_CONTINUATION',
  timeframe: '15m',
  riskReward: '1:2.0',
  entryZone: { min: 64800, max: 65200 },
};

describe('autoSignalFeedService', () => {
  it('publica LONG com entrada, stop, alvos e RR coerentes', () => {
    const item = buildAutoSignalFeedItem(validLong, { market: 'spot', generatedAt: '2026-06-18T12:00:00.000Z' });

    assert.equal(item.direction, 'LONG');
    assert.equal(item.entry, 65000);
    assert.equal(item.stopLoss, 64000);
    assert.equal(item.takeProfit1, 67000);
    assert.equal(item.riskReward, 2);
  });

  it('aceita registros congelados do journal com direction em vez de rawSignal', () => {
    const item = buildAutoSignalFeedItem({
      symbol: 'BTC/USDT',
      marketType: 'spot',
      direction: 'LONG',
      signalStage: 'ENTRY',
      score: 82,
      entry: 65000,
      stopLoss: 64000,
      takeProfit1: 67000,
    }, { market: 'spot', generatedAt: '2026-06-18T12:00:00.000Z' });

    assert.equal(item.direction, 'LONG');
    assert.equal(item.readyToTrade, true);
  });

  it('gera contrato de execucao travado a partir do sinal automatico', () => {
    const contract = buildAutoSignalExecutionContract(validLong, {
      market: 'spot',
      generatedAt: '2026-06-18T12:00:00.000Z'
    });

    assert.equal(contract.allowed, true);
    assert.equal(contract.signal.strictSignalPlan, true);
    assert.equal(contract.signal.executionContract.source, 'auto_signal_feed');
    assert.equal(contract.signal.rawSignal, 'LONG');
    assert.equal(contract.signal.entryPrice, 65000);
    assert.ok(contract.signal.entryLow < 65000);
    assert.ok(contract.signal.entryHigh > 65000);
    assert.equal(contract.signal.executionContract.entryLow, contract.signal.entryLow);
    assert.equal(contract.signal.tradeStrategy.entryHigh, contract.signal.entryHigh);
    assert.equal(contract.signal.stopLoss, 64000);
    assert.equal(contract.signal.takeProfit, 67000);
    assert.equal(contract.signal.tradeStrategy.plannedEntry, 65000);
    assert.equal(contract.signal.tradeStrategy.takeProfit2, 69000);
    assert.deepEqual(contract.signal.executionPlan.levels.targets, [67000, 69000, 72000]);
  });

  it('nao usa faixa criada apenas para apresentacao na execucao', () => {
    const contract = buildAutoSignalExecutionContract({ ...validLong, entryZone: null }, { market: 'spot' });
    assert.equal(contract.allowed, true);
    assert.equal(contract.signal.entryLow, validLong.entryPrice);
    assert.equal(contract.signal.entryHigh, validLong.entryPrice);
    assert.equal(contract.signal.executionContract.displayEntryRangeDerived, true);
  });

  it('nao executa sinal que exige revalidacao do ciclo atual', () => {
    const contract = buildAutoSignalExecutionContract({ ...validLong, revalidationRequired: true }, { market: 'spot' });
    assert.equal(contract.allowed, false);
    assert.equal(contract.reason, 'AUTO_SIGNAL_REVALIDATION_REQUIRED');
  });

  it('bloqueia contrato de execucao quando o item e apenas SETUP/watchlist', () => {
    const contract = buildAutoSignalExecutionContract({
      ...validLong,
      signalStage: 'SETUP'
    }, { market: 'spot' });

    assert.equal(contract.allowed, false);
    assert.equal(contract.reason, 'AUTO_SIGNAL_NOT_ENTRY_READY');
    assert.equal(contract.signal, null);
  });

  it('rejeita WATCHING, sinal bloqueado e plano com geometria invalida', () => {
    assert.equal(buildAutoSignalFeedItem({ ...validLong, signalStage: 'WATCHING' }), null);
    assert.equal(buildAutoSignalFeedItem({ ...validLong, blockedByGuard: true }), null);
    assert.equal(buildAutoSignalFeedItem({ ...validLong, stopLoss: 66000 }), null);
    assert.equal(buildAutoSignalFeedItem({ ...validLong, takeProfit1: 63000 }), null);
  });

  it('valida a geometria inversa de SHORT', () => {
    const item = buildAutoSignalFeedItem({
      ...validLong,
      marketType: 'futures',
      rawSignal: 'SHORT',
      entryPrice: 65000,
      stopLoss: 66000,
      takeProfit1: 63000,
      takeProfit2: 61000,
      takeProfit3: 59000,
    }, { market: 'futures' });

    assert.equal(item.direction, 'SHORT');
    assert.equal(item.takeProfit2, 61000);
  });

  it('deduplica por ativo e direcao, mantendo o maior score', () => {
    const snapshot = buildAutoSignalSnapshot({
      market: 'spot',
      scanResult: {
        analyzed: 100,
        universe: 850,
        results: [validLong, { ...validLong, confidenceScore: 91, entryPrice: 65100, stopLoss: 64000 }],
      },
      now: new Date('2026-06-18T12:00:00.000Z'),
    });

    assert.equal(snapshot.signals.length, 1);
    assert.equal(snapshot.signals[0].score, 91);
    assert.equal(snapshot.analyzed, 100);
    assert.equal(snapshot.universe, 850);
    assert.equal(snapshot.nextRunAt, '2026-06-18T12:15:00.000Z');
  });

  it('separa SETUP em observacao de entrada pronta', () => {
    const setup = { ...validLong, symbol: 'ETH/USDT', signalStage: 'SETUP', confidenceScore: 76 };
    const snapshot = buildAutoSignalSnapshot({
      market: 'spot',
      scanResult: { analyzed: 24, results: [validLong, setup] },
      now: new Date('2026-06-18T12:00:00.000Z'),
    });

    assert.equal(snapshot.signals.length, 1);
    assert.equal(snapshot.watchlist.length, 1);
    assert.equal(snapshot.watchlist[0].symbol, 'ETH/USDT');
    assert.equal(snapshot.watchlist[0].readyToTrade, false);
    assert.equal(snapshot.watching, 1);
  });

  it('nao mistura resultado futures no feed spot', () => {
    const snapshot = buildAutoSignalSnapshot({
      market: 'spot',
      scanResult: { results: [{ ...validLong, marketType: 'futures' }] },
      now: new Date('2026-06-18T12:00:00.000Z'),
    });

    assert.equal(snapshot.signals.length, 0);
  });

  it('preserva e isola feeds de mercados tradicionais', () => {
    const forexSignal = {
      ...validLong,
      symbol: 'EUR/USD',
      marketType: 'forex',
      entryPrice: 1.085,
      stopLoss: 1.08,
      takeProfit1: 1.095,
      takeProfit2: 1.1,
      signalStage: 'SETUP'
    };
    const snapshot = buildAutoSignalSnapshot({
      market: 'forex',
      scanResult: { analyzed: 10, results: [forexSignal, validLong] },
      now: new Date('2026-06-18T12:00:00.000Z')
    });

    assert.equal(snapshot.market, 'forex');
    assert.equal(snapshot.watchlist.length, 1);
    assert.equal(snapshot.watchlist[0].market, 'forex');
    assert.equal(snapshot.watchlist[0].symbol, 'EUR/USD');
  });

  it('oculta sinais persistidos quando o snapshot esta velho', async () => {
    const originalFindOne = Settings.findOne;
    Settings.findOne = () => ({
      lean: async () => ({
        value: buildAutoSignalSnapshot({
          market: 'spot',
          scanResult: { results: [validLong] },
          now: new Date('2026-06-18T10:00:00.000Z'),
        }),
      }),
    });

    try {
      const feed = await getAutoSignalFeed({ market: 'spot', now: new Date('2026-06-18T11:00:00.000Z') });
      assert.equal(feed.status, 'STALE');
      assert.equal(feed.signals.length, 0);
      assert.equal(feed.watchlist.length, 0);
    } finally {
      Settings.findOne = originalFindOne;
    }
  });

  it('oculta item antigo mesmo quando o snapshot foi atualizado depois', async () => {
    const originalFindOne = Settings.findOne;
    Settings.findOne = () => ({
      lean: async () => ({
        value: {
          ...buildAutoSignalSnapshot({
            market: 'spot',
            scanResult: { results: [] },
            now: new Date('2026-06-18T18:00:00.000Z'),
          }),
          signals: [
            buildAutoSignalFeedItem({
              ...validLong,
              detectedAt: '2026-06-18T10:44:00.000Z',
            }, { market: 'spot', generatedAt: '2026-06-18T10:44:00.000Z' }),
          ],
        },
      }),
    });

    try {
      const feed = await getAutoSignalFeed({ market: 'spot', now: new Date('2026-06-18T18:00:00.000Z') });
      assert.equal(feed.status, 'ACTIVE');
      assert.equal(feed.signals.length, 0);
    } finally {
      Settings.findOne = originalFindOne;
    }
  });

  it('move sinal nao reobservado para historico sem manter execucao', async () => {
    const originalFindOne = Settings.findOne;
    const originalFindOneAndUpdate = Settings.findOneAndUpdate;
    let persisted = null;
    Settings.findOne = () => ({ lean: async () => ({ value: buildAutoSignalSnapshot({ market: 'spot', scanResult: { results: [validLong] }, now: new Date('2026-06-18T12:00:00.000Z') }) }) });
    Settings.findOneAndUpdate = async (_filter, update) => { persisted = update.value; return { value: update.value }; };
    try {
      await publishAutoSignalFeed({ market: 'spot', scanResult: { analyzed: 10, results: [] }, now: new Date('2026-06-18T12:15:00.000Z') });
      assert.equal(persisted.signals.length, 0);
      assert.equal(persisted.history.length, 1);
      assert.equal(persisted.history[0].readyToTrade, false);
      assert.equal(persisted.history[0].freshnessStatus, 'REVALIDATION_REQUIRED');
    } finally {
      Settings.findOne = originalFindOne;
      Settings.findOneAndUpdate = originalFindOneAndUpdate;
    }
  });
});
