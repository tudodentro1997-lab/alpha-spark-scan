import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Settings } from '../models/Settings.js';
import { getAutoSignalFeed } from '../services/autoSignalFeedService.js';

test('a restored feed cannot present a signal as ready solely from persisted labels', async () => {
  const time = new Date('2026-11-30T12:05:00.000Z');
  const timestamp = time.toISOString();
  const saved = { version: 'auto-signal-feed-v1', market: 'spot', mode: 'safe', generatedAt: timestamp,
    signals: [{ symbol: 'BTC/USDT', market: 'spot', timeframe: '15m', direction: 'LONG',
      detectedAt: timestamp, lastSeenAt: timestamp, technicalValidUntil: time.getTime() + 60000,
      readyToTrade: true, technicalEligibility: 'ELIGIBLE', executionBlocked: false, executionBlockers: [] }],
    watchlist: [], history: [] };
  const previousFind = Settings.findOne, previousExists = fs.existsSync;
  Settings.findOne = () => ({ lean: async () => ({ value: structuredClone(saved) }) });
  fs.existsSync = () => false;
  try {
    const feed = await getAutoSignalFeed({ market: 'spot', now: time });
    const restored = [...feed.signals, ...feed.watchlist, ...feed.history].find(item => item.symbol === 'BTC/USDT');
    assert.ok(restored);
    assert.equal(restored.readyToTrade, false);
    assert.notEqual(restored.technicalEligibility, 'ELIGIBLE');
  } finally { Settings.findOne = previousFind; fs.existsSync = previousExists; }
});

test('restored history cannot carry a ready or eligible label', async () => {
  const time = new Date('2026-11-30T12:05:00.000Z'), timestamp = time.toISOString();
  const saved = { market: 'spot', mode: 'safe', generatedAt: timestamp, signals: [], watchlist: [],
    history: [{ symbol: 'BTC/USDT', market: 'spot', readyToTrade: true, technicalEligibility: 'ELIGIBLE' }] };
  const previousFind = Settings.findOne, previousExists = fs.existsSync;
  Settings.findOne = () => ({ lean: async () => ({ value: structuredClone(saved) }) }); fs.existsSync = () => false;
  try {
    const feed = await getAutoSignalFeed({ market: 'spot', now: time });
    assert.equal(feed.history[0].readyToTrade, false);
    assert.notEqual(feed.history[0].technicalEligibility, 'ELIGIBLE');
  } finally { Settings.findOne = previousFind; fs.existsSync = previousExists; }
});

test('a stored futures snapshot cannot become the spot feed', async () => {
  const time = new Date('2026-11-30T12:05:00.000Z'), timestamp = time.toISOString();
  const saved = { market: 'futures', mode: 'safe', generatedAt: timestamp, signals: [{ symbol: 'BTC/USDT:USDT',
    market: 'futures', timeframe: '15m', direction: 'LONG', detectedAt: timestamp, lastSeenAt: timestamp,
    technicalValidUntil: time.getTime() + 60000, readyToTrade: true, executionBlockers: [] }], watchlist: [], history: [] };
  const previousFind = Settings.findOne, previousExists = fs.existsSync;
  Settings.findOne = () => ({ lean: async () => ({ value: structuredClone(saved) }) }); fs.existsSync = () => false;
  try {
    const feed = await getAutoSignalFeed({ market: 'spot', now: time });
    assert.equal(feed.market, 'spot');
    assert.equal(feed.signals.length, 0);
    assert.equal(feed.watchlist.length, 0);
  } finally { Settings.findOne = previousFind; fs.existsSync = previousExists; }
});

test('an incorrectly labeled futures item cannot appear in a spot watchlist', async () => {
  const time = new Date('2026-11-30T12:05:00.000Z'), timestamp = time.toISOString();
  const saved = { market: 'spot', mode: 'safe', generatedAt: timestamp, signals: [{ symbol: 'BTC/USDT:USDT',
    market: 'futures', timeframe: '15m', direction: 'LONG', detectedAt: timestamp, lastSeenAt: timestamp,
    technicalValidUntil: time.getTime() + 60000, readyToTrade: true, executionBlockers: [] }], watchlist: [], history: [] };
  const previousFind = Settings.findOne, previousExists = fs.existsSync;
  Settings.findOne = () => ({ lean: async () => ({ value: structuredClone(saved) }) }); fs.existsSync = () => false;
  try {
    const feed = await getAutoSignalFeed({ market: 'spot', now: time });
    assert.equal(feed.signals.length, 0); assert.equal(feed.watchlist.length, 0);
    assert.equal(feed.history[0].technicalEligibilityReason, 'DATA_FEED_ITEM_MARKET_MISMATCH');
  } finally { Settings.findOne = previousFind; fs.existsSync = previousExists; }
});

test('a restored watchlist item cannot claim execution permission', async () => {
  const time = new Date('2026-11-30T12:05:00.000Z'), timestamp = time.toISOString();
  const saved = { market: 'spot', mode: 'safe', generatedAt: timestamp, signals: [], watchlist: [{ symbol: 'BTC/USDT',
    market: 'spot', timeframe: '15m', direction: 'LONG', detectedAt: timestamp, lastSeenAt: timestamp,
    technicalValidUntil: time.getTime() + 60000, readyToTrade: false, technicalEligibility: 'NOT_CONFIRMED',
    executionPermission: 'APPROVED', executionBlockers: [] }], history: [] };
  const previousFind = Settings.findOne, previousExists = fs.existsSync;
  Settings.findOne = () => ({ lean: async () => ({ value: structuredClone(saved) }) }); fs.existsSync = () => false;
  try {
    const feed = await getAutoSignalFeed({ market: 'spot', now: time });
    assert.equal(feed.watchlist[0].executionPermission, 'NOT_EVALUATED');
  } finally { Settings.findOne = previousFind; fs.existsSync = previousExists; }
});
