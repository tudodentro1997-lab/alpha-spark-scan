import assert from 'node:assert/strict';
import test from 'node:test';
import { getTechnicalScoreSemantics } from '../services/analysis/scoreSemantics.js';

test('technical score is explicitly not presented as calibrated probability', () => {
  const semantics = getTechnicalScoreSemantics();
  assert.strictEqual(semantics.type, 'HEURISTIC_TECHNICAL_RANKING');
  assert.strictEqual(semantics.calibratedProbability, false);
  assert.strictEqual(semantics.label, 'Pontuação técnica');
  assert.deepStrictEqual(semantics.scale, { min: 0, max: 100 });
});
