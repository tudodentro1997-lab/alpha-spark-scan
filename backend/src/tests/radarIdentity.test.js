import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOpportunityId, buildRadarIdentity } from '../services/scanner/radarIdentity.js';
import { buildOfficialRadarDecision } from '../services/scanner/radarDecisionBoundary.js';

test('Spot e Futures possuem identidades distintas para o mesmo simbolo', () => {
  const spot = buildRadarIdentity({ exchange: 'Binance', symbol: 'BTC/USDT', marketType: 'spot' });
  const futures = buildRadarIdentity({ exchange: 'binance', symbol: 'BTC/USDT', marketType: 'futures' });
  assert.notDeepEqual(spot, futures);
});

test('a mesma tese mantem opportunityId estavel e snapshots nao a duplicam', () => {
  const input = { exchange: 'binance', symbol: 'BTC/USDT', marketType: 'spot', direction: 'LONG', route: 'EARLY_EXPANSION', setupType: 'BREAKOUT', keyLevel: 100, detectedAt: '2026-07-14T12:01:00.000Z' };
  assert.equal(buildOpportunityId(input), buildOpportunityId(input));
});

test('shadow LONG nao altera NO_TRADE operacional', () => {
  const decision = buildOfficialRadarDecision({
    rawSignal: 'NO_TRADE', score100: 12, signalStage: 'NO_TRADE',
    nexusAgentsShadow: { final: { finalDirection: 'LONG', finalConfidence: 99, sendToRadar: true } }
  });
  assert.equal(decision.direction, 'NO_TRADE');
  assert.equal(decision.score100, 12);
});
