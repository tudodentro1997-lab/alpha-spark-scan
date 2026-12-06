import test from 'node:test';
import assert from 'node:assert/strict';
import { Radar } from '../models/Radar.js';
import { disposableMongo } from './securityPrelaunch20261025/mongo.mjs';
import { researchReplayRuntime } from '../../scripts/lib/researchReplayRuntime.mjs';

test('getActive hides expired records even before the TTL monitor deletes them', async () => {
  const db = await disposableMongo();
  const now = Date.now() + 300000;
  const runtime = researchReplayRuntime({ sourceRoot: process.cwd(), safeFs: {}, realm: 'context', clock: () => now });
  try {
    const Model = db.connection.model('Radar', Radar.schema);
    runtime.mocks['backend/src/models/Radar.js'] = { Radar: Model };
    runtime.mocks['backend/src/services/binanceExecutor.js'] = { binanceExecutor: { executeTrade: () => { throw new Error('ORDERS_FORBIDDEN'); } } };
    runtime.mocks['backend/src/services/signalJournal.js'] = { getScoreBucket: () => null, auditOpportunityProgress() {}, recordSignal() {} };
    runtime.mocks['backend/src/services/nexusRadarHistoryService.js'] = { buildNexusStructuralContext: () => null,
      matchNexusDetectionForAutoSignal: () => null, recordNexusRadarDetection() {}, getNexusRadarMatchStats: () => null };
    runtime.mocks['backend/src/services/cvdStreamService.js'] = { cvdStreamService: { subscribe() {}, getCvdData: () => null } };
    runtime.mocks['backend/src/services/analysis/decisionAutoLearner.js'].decisionAutoLearner.init = async () => {};
    await Model.create({ symbol: 'BTC/USDT', base: 'BTC', exchange: 'binance', marketType: 'spot',
      reason: 'isolated fixture', status: 'MONITORING', expiresAt: new Date(now) });
    await Model.create({ symbol: 'ETH/USDT', base: 'ETH', exchange: 'binance', marketType: 'spot',
      reason: 'isolated fixture', status: 'MONITORING', expiresAt: new Date(now + 600000) });
    const { radarService } = await runtime.import('backend/src/services/scanner/radarService.js');
    const active = await radarService.getActive();
    assert.deepEqual(Array.from(active, row => row.symbol), ['ETH/USDT']);
  } finally { runtime.dispose(); await db.close(); }
});
