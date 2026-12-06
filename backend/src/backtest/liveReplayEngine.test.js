import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveReplayBlockReason } from './liveReplayEngine.js';

test('WATCH preserva o motivo real antes de avaliar protecao', () => {
  assert.equal(resolveReplayBlockReason({
    canOpen: { allowed: true },
    executionMode: 'WATCH',
    hasProtection: false,
    hybridReason: 'BTC_FLOW_DATA_UNAVAILABLE'
  }), 'BTC_FLOW_DATA_UNAVAILABLE');
});

test('WATCH substitui estado generico pelo blocker original do watcher', () => {
  assert.equal(resolveReplayBlockReason({
    canOpen: { allowed: true },
    executionMode: 'WATCH',
    hasProtection: false,
    hybridReason: 'EXECUTION_PLAN_CONTEXT_BLOCKED',
    watcherReason: 'HARD_CHOP_REGIME'
  }), 'HARD_CHOP_REGIME');
});

test('plano sem protecao so e reportado quando o gatilho permite execucao', () => {
  assert.equal(resolveReplayBlockReason({
    canOpen: { allowed: true },
    executionMode: 'SCOUT',
    hasProtection: false,
    hybridReason: 'SCOUT_TRIGGER_CONFIRMED'
  }), 'PLANO_SEM_SL_TP_VALIDO');
});

test('Risk Guard mantem prioridade sobre watcher e plano', () => {
  assert.equal(resolveReplayBlockReason({
    canOpen: { allowed: false, reason: 'MAX_TRADES_PER_DAY' },
    executionMode: 'FULL',
    hasProtection: true,
    hybridReason: 'HYBRID_TRIGGER_CONFIRMED'
  }), 'MAX_TRADES_PER_DAY');
});
