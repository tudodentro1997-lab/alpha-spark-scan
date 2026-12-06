import test from 'node:test';
import assert from 'node:assert/strict';
import { attachRadarObservation } from '../services/scanner/radarDecisionBoundary.js';

test('mantem status oficial bloqueado separado de acompanhamento e observacao', () => {
  const analysis = { rawSignal: 'SHORT', isExecutable: false, finalExecutionDecision: { authority: 'final_execution_decision', status: 'BLOCKED', isExecutable: false } };
  const out = attachRadarObservation(analysis, { radarPromotion: { direction: 'LONG' } });
  assert.equal(out.decisionAuthority.officialDecisionStatus, 'BLOCKED');
  assert.equal(out.decisionAuthority.officialDecisionExecutable, false);
  assert.equal(out.decisionAuthority.effectiveExecutionAuthorization, 'NOT_EVALUATED');
  assert.equal(out.decisionAuthority.observationDirection, 'LONG');
  assert.equal(out.rawSignal, 'SHORT');
  assert.equal(out.isExecutable, false);
});
test('status sem autoridade final permanece desconhecido e nao concede permissao', () => {
  for (const final of [undefined, { status: 'ENTRY_RELEASED', isExecutable: true }, { authority: 'unknown', status: 'ENTRY_RELEASED', isExecutable: true }]) {
    const out = attachRadarObservation({ rawSignal: 'NO_TRADE', finalExecutionDecision: final }, {});
    assert.equal(out.decisionAuthority.officialDecisionStatus, null);
    assert.equal(out.decisionAuthority.officialDecisionExecutable, null);
    assert.equal(out.decisionAuthority.effectiveExecutionAuthorization, 'NOT_EVALUATED');
  }
});
test('a declaracao do motor nao se confunde com autorizacao efetiva', () => {
  const out = attachRadarObservation({ rawSignal: 'LONG', finalExecutionDecision: { authority: 'final_execution_decision', status: 'ENTRY_RELEASED', isExecutable: true } });
  assert.equal(out.decisionAuthority.officialDecisionStatus, 'ENTRY_RELEASED');
  assert.equal(out.decisionAuthority.officialDecisionExecutable, true);
  assert.equal(out.decisionAuthority.effectiveExecutionAuthorization, 'NOT_EVALUATED');
  assert.equal(out.decisionAuthority.observationCanExecute, false);
});
