import test from 'node:test';
import assert from 'node:assert/strict';
import { researchReplayRuntime } from '../../scripts/lib/researchReplayRuntime.mjs';

test('missing DNA fallback can be less restrictive than a real historical risk profile', async () => {
  const runtime = researchReplayRuntime({ sourceRoot: process.cwd(), safeFs: {}, realm: 'context' });
  try {
    const { getAssetDnaProfile, resolveAssetDnaThreshold } = await runtime.import('backend/src/services/analysis/assetDnaProfile.js');
    const unavailable = await getAssetDnaProfile('BTC');
    const fallback = resolveAssetDnaThreshold({ profile: unavailable, userMinScore: 85 });
    const hypothetical = resolveAssetDnaThreshold({ profile: { totalTrades: 10, fakeoutRatio: 0.4, winrate: 50 }, userMinScore: 85 });
    assert.equal(unavailable.totalTrades, 0);
    assert.equal(fallback.requiredMinScore, 85);
    assert.equal(hypothetical.requiredMinScore, 90);
    assert.ok(runtime.errors.some(message => message.includes('RESEARCH_EXTERNAL_IO_FORBIDDEN')));
  } finally { runtime.dispose(); }
});
