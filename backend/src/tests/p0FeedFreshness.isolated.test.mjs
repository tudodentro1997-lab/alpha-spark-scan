import test from 'node:test';
import assert from 'node:assert/strict';
import { researchReplayRuntime } from '../../scripts/lib/researchReplayRuntime.mjs';

test('blocked, unobserved and stale signals cannot remain ready', async () => {
  const runtime = researchReplayRuntime({ sourceRoot: process.cwd(), safeFs: { existsSync: () => false }, realm: 'main' });
  let stored;
  runtime.mocks['backend/src/models/Settings.js'] = { Settings: { findOne: () => ({ lean: async () => ({ value: stored }) }) } };
  try {
    const feed = await runtime.import('backend/src/services/autoSignalFeedService.js');
    const now = '2026-10-15T12:00:00.000Z';
    const raw = { symbol: 'BTC/USDT', marketType: 'spot', rawSignal: 'LONG', signalStage: 'ENTRY', confidenceScore: 82, entryPrice: 100, stopLoss: 98, takeProfit1: 104, takeProfit2: 106, takeProfit3: 108, timeframe: '15m' };
    const blocked = feed.buildAutoSignalFeedItem({ ...raw, executionBlockers: ['DATA_STALE_5m'] }, { market: 'spot', generatedAt: now });
    assert.equal(blocked.readyToTrade, false);
    const waiting = feed.buildAutoSignalFeedItem({
      ...raw, entryTiming: { phase: 'REVERSAL_WAIT_CONFIRMATION', blocked: false }
    }, { market: 'spot', generatedAt: now });
    assert.equal(waiting.stage, 'WAIT_CONFIRMATION');
    assert.equal(waiting.readyToTrade, false);
    assert.equal(waiting.technicalEligibility, 'NOT_CONFIRMED');
    assert.ok(waiting.executionBlockers.includes('REVERSAL_FORMING_WAIT_CONFIRMATION'));
    const item = feed.buildAutoSignalFeedItem(raw, { market: 'spot', generatedAt: now });
    const merged = feed.mergeFeedItems({ signals: [item], watchlist: [] }, { signals: [], watchlist: [] }, new Date('2026-10-15T12:15:00Z'));
    assert.equal(merged.signals.length, 0);
    assert.equal(merged.history[0].readyToTrade, false);
    stored = { market: 'spot', mode: 'safe', generatedAt: now, signals: [item], watchlist: [] };
    const stale = await feed.getAutoSignalFeed({ market: 'spot', mode: 'safe', now: new Date('2026-10-15T13:00:00Z') });
    assert.equal(stale.signals.length, 0);
    assert.equal(stale.history[0].readyToTrade, false);
    const atBoundary = await feed.getAutoSignalFeed({ market: 'spot', mode: 'safe', now: new Date('2026-10-15T12:15:00Z') });
    assert.equal(atBoundary.signals.length, 0, 'a newly closed candle requires revalidation');
    assert.equal(atBoundary.history[0].revalidationRequired, true);
    const beforeBoundary = await feed.getAutoSignalFeed({ market: 'spot', mode: 'safe', now: new Date('2026-10-15T12:14:59Z') });
    assert.equal(beforeBoundary.signals.length, 0);
    assert.equal(beforeBoundary.history[0].readyToTrade, false, 'unknown source freshness cannot authorize a current item');
    stored = { ...stored, signals: [{ ...item, technicalValidUntil: Date.parse('2026-10-15T12:03:00Z'), technicalEligibility: 'ELIGIBLE', readyToTrade: true, executionBlocked: false, executionBlockers: [] }] };
    const beforeSourceExpiry = await feed.getAutoSignalFeed({ market: 'spot', mode: 'safe', now: new Date('2026-10-15T12:02:00Z') });
    const afterSourceExpiry = await feed.getAutoSignalFeed({ market: 'spot', mode: 'safe', now: new Date('2026-10-15T12:04:00Z') });
    assert.equal(beforeSourceExpiry.signals[0].readyToTrade, true);
    assert.equal(afterSourceExpiry.signals.length, 0, 'source expires even before a new decision candle');
    assert.equal(afterSourceExpiry.history[0].readyToTrade, false);
    stored = { ...stored, signals: [{ ...item, technicalValidUntil: Date.parse('2026-10-15T12:03:00Z'), readyToTrade: true, executionBlocked: true, executionBlockers: ['DATA_STALE_5m'] }] };
    const legacy = await feed.getAutoSignalFeed({ market: 'spot', mode: 'safe', now: new Date('2026-10-15T12:01:00Z') });
    assert.equal(legacy.signals[0].readyToTrade, false, 'persisted legacy blocked signal cannot be ready');
    const prior = { ...item, market: 'spot', exchangeSource: 'binance', nexusMatchCheckedAt: now };
    const different = { ...item, market: 'futures', exchangeSource: 'bybit' };
    const isolated = feed.mergeFeedItems({ signals: [prior], watchlist: [] }, { signals: [different], watchlist: [] }, new Date('2026-10-15T12:01:00Z'));
    assert.equal(isolated.history.length, 1);
    assert.equal(isolated.signals[0].nexusMatchCheckedAt, undefined, 'exchange and market identities cannot share matching state');
  } finally { runtime.dispose(); }
});
