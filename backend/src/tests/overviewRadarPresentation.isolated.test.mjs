import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as url from 'node:url';
import vm from 'node:vm';
import express from 'express';

// Execute the real controller with a closed module graph and no private IO.
test('Radar API does not claim an unverified pre-movement', async () => {
  const source = fs.readFileSync('backend/src/controllers/marketController.js', 'utf8');
  const assets = [{ _id: 'r1', symbol: 'WIF/USDT', signal: 'LONG', score100: 75,
    timeframe: '15m', createdAt: new Date('2026-06-26T02:30:00Z'),
    qualityLabel: 'Possível movimento de alta ainda não confirmado',
    reason: 'Pré-movimento detectado', stageObservation: { stage: 'CONTINUATION' },
    executionPlan: { levels: { entry: 1, stopLoss: 0.9, targets: [1.2] } } }];
  let unlocked = true;
  const sandbox = vm.createContext({ process: { env: {} }, console, URL, Date, Buffer });
  const modules = new Map();
  const exportsBySpecifier = new Map();
  for (const match of source.matchAll(/^import\s+(.+?)\s+from\s+['"]([^'"]+)['"];?\s*$/gm)) {
    const [, clause, id] = match;
    const names = [];
    if (!clause.startsWith('{')) names.push('default');
    const named = clause.match(/\{([^}]+)\}/)?.[1];
    if (named) for (const item of named.split(',')) names.push(item.trim().split(/\s+as\s+/)[0]);
    exportsBySpecifier.set(id, names);
  }
  const mocks = {
    '../services/overviewMoversCache.js': { createOverviewMoversCache: () => () => [] },
    '../services/autoSignalFeedService.js': { getAutoSignalFeed: async () => ({ signals: [] }) },
    '../utils/response.js': { sendSuccess: (res, data) => res.json({ success: true, data }), sendError: res => res.status(500).json({ success: false }) },
    '../models/User.js': { User: { findOne: async () => ({ unlockedSignals: unlocked ? ['radar_r1'] : [] }) } },
    '../services/scanner/radarService.js': { radarService: { getActive: async () => assets } },
    path: { default: path }, url: { fileURLToPath: url.fileURLToPath },
  };
  const load = async id => {
    if (modules.has(id)) return modules.get(id);
    const values = mocks[id] || Object.fromEntries((exportsBySpecifier.get(id) || []).map(name => [name, () => {}]));
    const mod = new vm.SyntheticModule(Object.keys(values), function () {
      for (const [name, value] of Object.entries(values)) this.setExport(name, value);
    }, { context: sandbox });
    modules.set(id, mod);
    return mod;
  };
  const controller = new vm.SourceTextModule(source, { context: sandbox,
    identifier: 'isolated-marketController.js',
    initializeImportMeta: meta => { meta.url = url.pathToFileURL(path.resolve('backend/src/controllers/marketController.js')).href; },
    importModuleDynamically: async id => { const mod = await load(id); if (mod.status === 'unlinked') await mod.link(load); if (mod.status === 'linked') await mod.evaluate(); return mod; }
  });
  await controller.link(load);
  await controller.evaluate();
  const app = express();
  app.get('/api/opportunities', (req, _res, next) => { req.user = { uid: 'local-test' }; next(); }, controller.namespace.getOpportunities);
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/opportunities`);
    const payload = await response.json();
    assert.equal(response.status, 200);
    const item = payload.data[0];
    assert.equal(item.signalType, 'RADAR_WATCH');
    assert.equal(item.title, 'Ativo em observação');
    assert.equal(item.status, 'Em observação');
    assert.doesNotMatch(item.aiReason, /pré-movimento/i);
    assert.equal(item.direction, 'BUY');
    assert.equal(item.entry, 1);
    assert.equal(item.stopLoss, 0.9);
    assert.deepEqual(item.takeProfits, [1.2]);
    for (const stage of ['PREPARATION', 'STARTED', 'CONTINUATION', 'EXTENDED_TREND',
      'POSSIBLE_EXHAUSTION', 'REVERSAL_CANDIDATE', 'UNKNOWN', null]) {
      assets[0].stageObservation = stage === null ? null : { stage, status: 'AVAILABLE', validUntil: 1 };
      const repeated = await (await fetch(`http://127.0.0.1:${server.address().port}/api/opportunities`)).json();
      assert.equal(repeated.data[0].signalType, 'RADAR_WATCH', String(stage));
      assert.equal(repeated.data[0].status, 'Em observação', String(stage));
    }
    assets[0].signal = 'SHORT';
    const short = await (await fetch(`http://127.0.0.1:${server.address().port}/api/opportunities`)).json();
    assert.equal(short.data[0].direction, 'SELL');
    assert.equal(short.data[0].signalType, 'RADAR_WATCH');
    unlocked = false;
    const locked = await (await fetch(`http://127.0.0.1:${server.address().port}/api/opportunities`)).json();
    assert.equal(locked.data[0].isUnlocked, false);
    assert.equal(locked.data[0].entry, undefined);
    assert.equal(locked.data[0].stopLoss, undefined);
    assert.equal(locked.data[0].aiReason, undefined);
    assets[0].signal = 'NO_TRADE';
    const neutral = await (await fetch(`http://127.0.0.1:${server.address().port}/api/opportunities`)).json();
    assert.equal(neutral.data.length, 0);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
