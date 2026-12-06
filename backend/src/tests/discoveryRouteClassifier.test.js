import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyNexusAlphaRoute } from '../services/scanner/discoveryRouteClassifier.js';

test('pre-ignition aceita baixa variacao quando ha compressao', () => {
  const result = classifyNexusAlphaRoute({ asset: { change24h: 0.4 }, movementLifecycle: { phase: 'COMPRESSION', direction: 'LONG' } });
  assert.equal(result.state, 'PRE_IGNITION_WATCH');
  assert.equal(result.operational, false);
});

test('expansao inicial e continuacao possuem rotas distintas', () => {
  assert.equal(classifyNexusAlphaRoute({ movementLifecycle: { phase: 'IGNITION', direction: 'LONG' } }).state, 'EARLY_EXPANSION_WATCH');
  assert.equal(classifyNexusAlphaRoute({ movementLifecycle: { phase: 'CONTINUATION_ENTRY', direction: 'LONG', blocksChase: false } }).state, 'CONTINUATION_WATCH');
});

test('reversao em formacao permanece watch', () => {
  const result = classifyNexusAlphaRoute({ preMoveIntelligence: { phase: 'REVERSAL_FORMING', directionBias: 'SHORT' } });
  assert.equal(result.state, 'REVERSAL_FORMING_WATCH');
  assert.equal(result.operational, false);
});
