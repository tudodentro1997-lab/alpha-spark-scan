import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fs from 'node:fs';
import { buildFinalExecutionDecision, buildTradePlanContract } from '../services/analysis/executionDecision.js';
import { Settings } from '../models/Settings.js';
import {
  buildAutoSignalExecutionContract,
  buildAutoSignalFeedItem,
  buildAutoSignalSnapshot,
  getAutoSignalFeed,
  mergeFeedItems,
  selectNewestAutoSignalSnapshot,
} from '../services/autoSignalFeedService.js';

const validLong = {
  tradePlan: buildTradePlanContract({ signal: 'LONG', plan: { entry: 65000, stopLoss: 64000, takeProfit1: 67000, takeProfit2: 69000, takeProfit3: 72000, hasStructuralTP: true } }),
  executionMode: 'SCOUT', dataQualityGate: { executionAllowed: true },
  inputDataQuality: { requiredTimeframes: ['15m'], timeframes: { '15m': { lastClosedAt: Date.now() } } },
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
};

validLong.finalExecutionDecision = buildFinalExecutionDecision({ dataQuality: validLong.dataQualityGate, directionalDecision: { signal: 'LONG' },
  tradePlan: validLong.tradePlan, score: 82, requiredMinScore: 70, requestedMode: 'SCOUT', scoutConfirmed: true });

describe('autoSignalFeedService', () => {
  it('compara RR LONG e SHORT conservador sem alterar o contrato operacional', () => {
    const long = { ...validLong, entryPrice: 100, entryLow: 98, entryHigh: 102, stopLoss: 95, takeProfit1: 110, takeProfit2: 115, riskReward: 2 };
    const short = { ...long, rawSignal: 'SHORT', stopLoss: 105, takeProfit1: 90, takeProfit2: 85 };
    for (const signal of [long, short]) {
      const item = buildAutoSignalFeedItem(signal);
      assert.equal(item.riskReward, 2);
      assert.equal(item.riskRewardShadow.referenceTp1, 2);
      assert.equal(item.riskRewardShadow.conservativeTp1, 1.14);
      assert.equal(item.riskRewardShadow.conservativeTp2, 1.86);
      assert.equal(item.riskRewardShadow.differs, true);
      assert.equal(item.riskRewardShadow.conservativeEntry, signal.rawSignal === 'LONG' ? 102 : 98);
    }
  });

  it('mantem diagnosticamente TP2 ausente e preserva RR legado', () => {
    const item = buildAutoSignalFeedItem({ ...validLong, takeProfit2: null, takeProfit3: null });
    assert.equal(item.riskReward, 2);
    assert.equal(item.riskRewardShadow.conservativeTp2, null);
    assert.equal(item.riskRewardShadow.mode, 'OBSERVATIONAL');
  });
  it('prefere o backup local quando o snapshot do banco esta atrasado', () => {
    const databaseSnapshot = { generatedAt: '2026-06-18T10:00:00.000Z', source: 'database' };
    const fallbackSnapshot = { generatedAt: '2026-06-18T10:15:00.000Z', source: 'fallback' };

    assert.equal(selectNewestAutoSignalSnapshot(databaseSnapshot, fallbackSnapshot), fallbackSnapshot);
  });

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
    assert.equal(item.readyToTrade, false);
    assert.equal(item.executionBlocked, true);
  });

  it('mostra ENTRY nos sinais automaticos mesmo com executionBlockers, mas marca bloqueio de execucao', () => {
    const item = buildAutoSignalFeedItem({
      ...validLong,
      executionBlockers: ['SCORE_BELOW_DIRECTIONAL_MINIMUM']
    }, { market: 'spot', generatedAt: '2026-06-18T12:00:00.000Z' });

    assert.equal(item.direction, 'LONG');
    assert.equal(item.stage, 'ENTRY');
    assert.equal(item.readyToTrade, false);
    assert.equal(item.executionBlocked, true);
    assert.deepEqual(item.executionBlockers, ['SCORE_BELOW_DIRECTIONAL_MINIMUM']);
    assert.equal(item.blockedReason, 'SCORE_BELOW_DIRECTIONAL_MINIMUM');
    assert.equal(item.signalTier, 'AGGRESSIVE_RADAR');
  });

  it('gera contrato de execucao travado a partir do sinal automatico', () => {
    const contract = buildAutoSignalExecutionContract(validLong, {
      market: 'spot',
      generatedAt: '2026-06-18T12:00:00.000Z'
    });

    assert.equal(contract.allowed, true);
    assert.equal(contract.item.technicalEligibility, 'ELIGIBLE');
    assert.equal(contract.item.executionPermission, 'NOT_EVALUATED');
    assert.equal(contract.signal.strictSignalPlan, true);
    assert.equal(contract.signal.executionContract.source, 'auto_signal_feed');
    assert.equal(contract.item.riskRewardShadow.mode, 'OBSERVATIONAL');
    assert.equal(contract.signal.riskRewardShadow, undefined);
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

  it('nao libera contrato de execucao para ENTRY com executionBlockers', () => {
    const contract = buildAutoSignalExecutionContract({
      ...validLong,
      executionBlockers: ['ENTRY_TOO_LATE_WAIT_PULLBACK']
    }, {
      market: 'spot',
      generatedAt: '2026-06-18T12:00:00.000Z'
    });

    assert.equal(contract.allowed, false);
    assert.equal(contract.reason, 'ENTRY_TOO_LATE_WAIT_PULLBACK');
    assert.equal(contract.signal, null);
    assert.equal(contract.item.readyToTrade, false);
    assert.equal(contract.item.executionBlocked, true);
    assert.equal(contract.item.technicalEligibility, 'NOT_CONFIRMED');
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

  it('keeps WATCHING in Radar only and rejects blocked entries or invalid geometry', () => {
    const watching = buildAutoSignalFeedItem({ ...validLong, signalStage: 'WATCHING', confidenceScore: 58 });
    assert.equal(watching.readyToTrade, false);
    assert.equal(watching.signalTier, 'AGGRESSIVE_RADAR');
    assert.equal(buildAutoSignalFeedItem({ ...validLong, blockedByGuard: true }), null);
    assert.equal(buildAutoSignalFeedItem({ ...validLong, stopLoss: 66000 }), null);
    assert.equal(buildAutoSignalFeedItem({ ...validLong, takeProfit1: 63000 }), null);
  });

  it('does not promote Radar-only pre-movement to an execution contract', () => {
    const radarOnly = {
      ...validLong,
      signalStage: 'PRE_MOVEMENT',
      confidenceScore: 55,
      blockedByGuard: true,
      executionBlockers: ['WAIT_BREAKOUT_CONFIRMATION']
    };
    const item = buildAutoSignalFeedItem(radarOnly, { market: 'spot' });
    const contract = buildAutoSignalExecutionContract(radarOnly, { market: 'spot' });

    assert.equal(item.readyToTrade, false);
    assert.equal(item.executionBlocked, true);
    assert.equal(contract.allowed, false);
    assert.equal(contract.reason, 'WAIT_BREAKOUT_CONFIRMATION');
  });

  it('uses feedResults to show Radar candidates alongside ready entries', () => {
    const snapshot = buildAutoSignalSnapshot({
      market: 'spot',
      scanResult: {
        results: [validLong],
        feedResults: [
          validLong,
          { ...validLong, symbol: 'ETH/USDT', signalStage: 'WATCHING', confidenceScore: 56, blockedByGuard: true }
        ]
      },
      now: new Date('2026-06-18T12:00:00.000Z')
    });

    assert.equal(snapshot.signals.length, 1);
    assert.equal(snapshot.watchlist.length, 1);
    assert.equal(snapshot.tierCounts.aggressiveRadar, 1);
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

  it('preserva o funil operacional do scanner no snapshot', () => {
    const funnel = {
      universe: 501,
      selected: 22,
      prioritized: 20,
      structurePassed: 12,
      publishable: 2,
      executable: 1,
      executed: 0,
      rejectedByReason: { ENTRY_TOO_LATE_WAIT_PULLBACK: 3 }
    };
    const snapshot = buildAutoSignalSnapshot({
      market: 'futures',
      scanResult: { analyzed: 22, funnel, results: [] },
      now: new Date('2026-06-18T12:00:00.000Z')
    });

    assert.deepEqual(snapshot.funnel, funnel);
  });

  it('mantem sinais 5m e 15m do mesmo ativo separados no feed', () => {
    const snapshot = buildAutoSignalSnapshot({
      market: 'spot',
      scanResult: {
        results: [
          { ...validLong, timeframe: '15m' },
          { ...validLong, timeframe: '5m', confidenceScore: 80, entryPrice: 65020 }
        ]
      },
      now: new Date('2026-06-18T12:00:00.000Z')
    });

    assert.equal(snapshot.signals.length, 2);
    assert.deepEqual(snapshot.signals.map(item => item.timeframe).sort(), ['15m', '5m']);
    assert.notEqual(snapshot.signals[0].id, snapshot.signals[1].id);
  });

  it('exibe plano matematico no diagnostico, mas bloqueia sua execucao', () => {
    const mathematical = {
      ...validLong,
      targetPlanType: 'qualified_mathematical',
      tradeStrategy: {
        qualifiedMathematicalTP: true,
        hasStructuralTP1: false,
        qualifiedSetupAwareTP: false
      }
    };
    const item = buildAutoSignalFeedItem(mathematical, { market: 'spot' });
    const contract = buildAutoSignalExecutionContract(mathematical, { market: 'spot' });

    assert.equal(item.readyToTrade, false);
    assert.equal(item.executionBlocked, true);
    assert.ok(item.executionBlockers.includes('TP1_MATHEMATICAL_NOT_EXECUTABLE'));
    assert.equal(contract.allowed, false);
    assert.equal(contract.reason, 'TP1_MATHEMATICAL_NOT_EXECUTABLE');
  });

  it('explica em linguagem de produto quando o 5m esta somente no feed', () => {
    const item = buildAutoSignalFeedItem({
      ...validLong,
      timeframe: '5m',
      executionBlockers: ['AUTOSCAN_5M_FEED_ONLY']
    }, { market: 'spot' });

    assert.match(item.blockedReasonText, /validacao/i);
    assert.match(item.blockedReasonText, /sem execucao automatica/i);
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

  it('inclui ENTRY com blocker operacional em signals para exibicao no feed', () => {
    const snapshot = buildAutoSignalSnapshot({
      market: 'spot',
      scanResult: {
        analyzed: 24,
        results: [{
          ...validLong,
          executionBlockers: ['PRE_EXPLOSION_WAIT_TRIGGER']
        }]
      },
      now: new Date('2026-06-18T12:00:00.000Z'),
    });

    assert.equal(snapshot.signals.length, 0);
    assert.equal(snapshot.watchlist.length, 1);
    assert.equal(snapshot.watchlist[0].stage, 'ENTRY');
    assert.equal(snapshot.watchlist[0].readyToTrade, false);
    assert.equal(snapshot.watchlist[0].executionBlocked, true);
    assert.deepEqual(snapshot.watchlist[0].executionBlockers, ['PRE_EXPLOSION_WAIT_TRIGGER']);
    assert.equal(snapshot.tierCounts.aggressiveRadar, 1);
  });

  it('separa formalmente sinais em Elite, Alta Confianca e Agressivo/Radar', () => {
    const snapshot = buildAutoSignalSnapshot({
      market: 'spot',
      scanResult: {
        analyzed: 24,
        results: [
          { ...validLong, symbol: 'BTC/USDT', signalStage: 'EXECUTABLE', confidenceScore: 91 },
          { ...validLong, symbol: 'ETH/USDT', signalStage: 'ENTRY', confidenceScore: 76 },
          { ...validLong, symbol: 'SOL/USDT', signalStage: 'SETUP', confidenceScore: 74 }
        ]
      },
      now: new Date('2026-06-18T12:00:00.000Z'),
    });

    assert.equal(snapshot.tierCounts.elite, 1);
    assert.equal(snapshot.tierCounts.highConfidence, 1);
    assert.equal(snapshot.tierCounts.aggressiveRadar, 1);
    assert.equal(snapshot.tiers.elite[0].symbol, 'BTC/USDT');
    assert.equal(snapshot.tiers.highConfidence[0].symbol, 'ETH/USDT');
    assert.equal(snapshot.tiers.aggressiveRadar[0].symbol, 'SOL/USDT');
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
    const originalExistsSync = fs.existsSync;
    fs.existsSync = () => false;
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
      assert.equal(feed.history.length, 1);
      assert.equal(feed.history[0].readyToTrade, false);
      assert.equal(feed.watchlist.length, 0);
    } finally {
      Settings.findOne = originalFindOne;
      fs.existsSync = originalExistsSync;
    }
  });

  it('oculta item antigo mesmo quando o snapshot foi atualizado depois', async () => {
    const originalFindOne = Settings.findOne;
    const originalExistsSync = fs.existsSync;
    fs.existsSync = () => false;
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
      fs.existsSync = originalExistsSync;
    }
  });

  it('preserva o vinculo imutavel do Nexus em reprocessamento do mesmo sinal', () => {
    const first = buildAutoSignalFeedItem({ ...validLong, exchange: 'binance' }, { market: 'spot', generatedAt: '2026-06-18T12:00:00.000Z' });
    first.nexusMatch = { matched: true, nexusDetectionId: 'nexus-1', leadTimeSeconds: 3600 };
    first.nexusMatchCheckedAt = '2026-06-18T12:00:00.000Z';
    const repeated = buildAutoSignalFeedItem({ ...validLong, exchange: 'binance', entryPrice: 65050 }, { market: 'spot', generatedAt: '2026-06-18T12:15:00.000Z' });
    const merged = mergeFeedItems({ signals: [first], watchlist: [] }, { signals: [repeated], watchlist: [] }, new Date('2026-06-18T12:15:00.000Z'));
    assert.equal(merged.signals.length, 1);
    assert.equal(merged.signals[0].nexusMatch.nexusDetectionId, 'nexus-1');
    assert.equal(merged.signals[0].nexusMatchCheckedAt, '2026-06-18T12:00:00.000Z');
  });
});
