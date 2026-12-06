import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFinalExecutionDecision, buildTradePlanContract, validateExecutionAuthority } from '../services/analysis/executionDecision.js';
import { prepareAutoscanTimeframeAnalysis, shouldQueueAutoscanAnalysis } from '../services/scanner/autoSignalTimeframePolicy.js';
import { assessSetupReadiness } from '../services/analysis/setupReadiness.js';
import { buildFrozen15mThesis, applyFrozen15mThesisToAnalysis } from '../services/scanner/frozen15mThesis.js';

const now = Date.now();
function candidate(tf = '5m', score = 72) {
  const tradePlan = buildTradePlanContract({ signal: 'LONG', plan: { entry: 100, stopLoss: 95, takeProfit1: 105, takeProfit2: 110, takeProfit3: 115, hasStructuralTP: true } });
  const close = now - (tf === '5m' ? 5 : 15) * 60_000;
  return { symbol: 'BTC/USDT', analysisIdentity: { symbol: 'BTC/USDT', exchange: 'binance', marketType: 'futures' }, marketType: 'futures',
    executionTF: tf, timestamp: close, confidenceScore: score,
    inputDataQuality: { requiredTimeframes: [tf], timeframes: { [tf]: { lastClosedAt: close } } },
    rawSignal: 'LONG', entryPrice: 100, stopLoss: 95, takeProfit1: 105, takeProfit2: 110, takeProfit3: 115,
    dataQualityGate: { executionAllowed: true }, setupReadiness: { canEvaluateSetup: true }, tradePlan,
    entryTiming: { action: 'ENTRY_READY', blocked: false }, executionBlockers: [], signalStage: 'SETUP',
    finalExecutionDecision: buildFinalExecutionDecision({ dataQuality: { executionAllowed: true }, directionalDecision: { signal: 'LONG' }, tradePlan, score, requiredMinScore: 85 }) };
}
const prepare = (child, parent, mode = 'operational') => prepareAutoscanTimeframeAnalysis(child, { timeframe: '5m', structuralAnalysis: parent, mode, evaluationTime: now });

test('input freshness is checked again by the final authority, including SCOUT', () => {
  const result = prepare(candidate(), candidate('15m', 65));
  result.inputDataQuality = { requiredTimeframes: ['5m'], timeframes: { '5m': { lastClosedAt: now - 7200000 } } };
  const verdict = validateExecutionAuthority(result, 'SCOUT');
  assert.equal(verdict.allowed, false);
  assert.ok(verdict.reason.includes('DATA_STALE_5m'));
  result.marketSnapshot = { backtestMode: true };
  assert.equal(validateExecutionAuthority(result, 'SCOUT').allowed, false);
});
test('F03 valid non-FULL parent authorizes a genuine reduced entry, never FULL', () => {
  const result = prepare(candidate(), candidate('15m', 65));
  assert.equal(result.finalExecutionDecision.authorizedMode, 'SCOUT');
  assert.equal(result.finalExecutionDecision.fullAuthorized, false);
  assert.equal(result.isExecutable, true);
  assert.equal(validateExecutionAuthority(result, 'SCOUT').allowed, true);
  assert.equal(validateExecutionAuthority(result, 'FULL').allowed, false);
  assert.equal(shouldQueueAutoscanAnalysis(result, 'operational'), true);
});
for (const [name, mutate] of [
  ['missing', () => null], ['opposite', p => ({ ...p, rawSignal: 'SHORT' })],
  ['expired', p => ({ ...p, timestamp: now - 31 * 60_000 })],
  ['future', p => ({ ...p, timestamp: now })],
  ['wrong market', p => ({ ...p, analysisIdentity: { ...p.analysisIdentity, marketType: 'spot' } })],
  ['wrong asset', p => ({ ...p, analysisIdentity: { ...p.analysisIdentity, symbol: 'ETH/USDT' } })],
  ['wrong exchange', p => ({ ...p, analysisIdentity: { ...p.analysisIdentity, exchange: 'bybit' } })],
  ['integrity veto', p => ({ ...p, executionBlockers: ['HTF_DATA_INTEGRITY_FAILED'], dataQualityGate: { executionAllowed: false } })],
  ['invalid plan', p => ({ ...p, tradePlan: { ...p.tradePlan, planExecutionApproved: false } })],
  ['timing veto', p => ({ ...p, entryTiming: { blocked: true } })]
]) test(`F03 parent ${name} cannot support a scout`, () => {
  const result = prepare(candidate(), mutate(candidate('15m', 65)));
  assert.equal(result.isExecutable, false);
  assert.equal(validateExecutionAuthority(result, 'SCOUT').allowed, false);
});
for (const mode of ['shadow', 'feed', 'off']) test(`F03 ${mode} never authorizes execution`, () => {
  const result = prepare(candidate(), candidate('15m', 65), mode);
  assert.equal(result.isExecutable, false);
  assert.equal(shouldQueueAutoscanAnalysis(result, mode), false);
});
test('F03 only enumerated HTF availability exception is soft; integrity never is', () => {
  const child = candidate();
  child.executionBlockers = ['HTF_DATA_INSUFFICIENT'];
  child.dataQualityGate.allowDegradedHtfForScout = true;
  child.dataQualityGate.degradedHtf = ['4h'];
  assert.equal(prepare(child, candidate('15m', 65)).isExecutable, true);
  child.executionBlockers.push('HTF_DATA_INTEGRITY_FAILED');
  assert.equal(prepare(child, candidate('15m', 65)).isExecutable, false);
});
test('F03 an own hard veto or invalid primary plan cannot be promoted', () => {
  for (const patch of [{ executionBlockers: ['RISK_GUARD_BLOCKED'] }, { entryTiming: { action: 'WAIT_PULLBACK', blocked: true } },
    { tradePlan: { planExecutionApproved: false } }, { finalExecutionDecision: { status: 'BLOCKED' } }]) {
    assert.equal(prepare({ ...candidate(), ...patch }, candidate('15m', 65)).isExecutable, false);
  }
});
test('F08 unconfirmed SCOUT and shadow cannot accidentally escalate to FULL', () => {
  const common = { dataQuality: { executionAllowed: true }, directionalDecision: { signal: 'LONG' }, tradePlan: candidate().tradePlan, score: 99, requiredMinScore: 85 };
  assert.equal(buildFinalExecutionDecision({ ...common, requestedMode: 'SCOUT', scoutConfirmed: false }).isExecutable, false);
  assert.equal(buildFinalExecutionDecision({ ...common, requestedMode: 'SHADOW' }).isExecutable, false);
  assert.equal(buildFinalExecutionDecision(common).fullAuthorized, true);
  assert.equal(buildFinalExecutionDecision({ ...common, dataQuality: {} }).isExecutable, false);
  assert.equal(buildFinalExecutionDecision({ ...common, dataQuality: { executionAllowed: true, softBlockers: ['HTF_DATA_INTEGRITY_DEGRADED_SCOUT_ONLY'] } }).isExecutable, false);
});
test('F09 changing a locked level invalidates consumer authorization', () => {
  const result = prepare(candidate(), candidate('15m', 65));
  assert.equal(validateExecutionAuthority({ ...result, takeProfit1: 99 }, 'SCOUT').allowed, false);
});

test('F09 boolean prices and invalid secondary values are not numerical targets', () => {
  for (const patch of [{ entry: true }, { stopLoss: true }, { takeProfit1: true }, { takeProfit2: 'invalid' }, { takeProfit2: false }]) {
    const plan = buildTradePlanContract({ signal: 'SHORT', plan: { entry: 100, stopLoss: 105, takeProfit1: 95, takeProfit2: 90, ...patch } });
    assert.equal(plan.planExecutionApproved, false);
  }
});

test('F03 frozen parent retains identity, clock and vetoes; level alias is not stale', () => {
  const parent = candidate('15m', 65), child = candidate();
  parent.tradeStrategy = { hasStructuralTP1: true, plannedEntry: 100, takeProfit: 105, stopLoss: 95 };
  parent.takeProfit = 105;
  const thesis = buildFrozen15mThesis({ analysis: parent });
  const result = applyFrozen15mThesisToAnalysis({ ...child, takeProfit1: 999 }, thesis, { asOfTime: now });
  assert.equal(result.takeProfit1, 105); assert.deepEqual(result.executionBlockers, []);
  assert.equal(result.isExecutable, false);
  for (const patch of [{ analysisIdentity: null }, { validUntil: now - 1 }, { executionBlockers: ['HTF_DATA_INTEGRITY_FAILED'] }]) {
    const blocked = applyFrozen15mThesisToAnalysis(child, { ...thesis, ...patch }, { asOfTime: now });
    assert.equal(blocked.dataQualityGate.executionAllowed, false);
  }
});

test('F03 explicit HTF availability exception can release a soft-only blocked decision', () => {
  const child = candidate();
  child.dataQualityGate = { executionAllowed: false, allowDegradedHtfForScout: true, degradedHtf: ['4h'], hardBlockers: ['HTF_DATA_INSUFFICIENT'] };
  child.executionBlockers = ['HTF_DATA_INSUFFICIENT'];
  child.finalExecutionDecision = buildFinalExecutionDecision({ dataQuality: child.dataQualityGate, tradePlan: child.tradePlan,
    directionalDecision: { signal: 'LONG' }, executionBlockers: child.executionBlockers, score: 72 });
  assert.equal(child.finalExecutionDecision.status, 'BLOCKED');
  const scout = prepare(child, candidate('15m', 65));
  assert.equal(scout.finalExecutionDecision.scoutAuthorized, true);
  assert.equal(validateExecutionAuthority(scout, 'SCOUT').allowed, true);
  child.dataQualityGate.softBlockers = ['HTF_DATA_INTEGRITY_DEGRADED_SCOUT_ONLY'];
  assert.equal(prepare(child, candidate('15m', 65)).isExecutable, false);
});

test('F03 WAIT authority cannot be promoted by labels or a high score', () => {
  for (const status of ['WAIT_TRIGGER', 'WAIT_PULLBACK']) {
    const child = candidate(); child.finalExecutionDecision.status = status;
    assert.equal(prepare(child, candidate('15m', 65)).isExecutable, false);
  }
});
test('F06 requirements are setup-specific and do not impose EMA200', () => {
  const args = { klines: Array(30).fill({}), values: { atr: 2, adx: 25, ema21: 100, rsi: null, macd: null, ema200: null } };
  const trend = assessSetupReadiness({ ...args, setupType: 'CONTINUATION' });
  assert.equal(trend.canEvaluateSetup, true); assert.equal(trend.status, 'PARTIAL');
  assert.equal(assessSetupReadiness({ ...args, setupType: 'REVERSAL' }).canEvaluateSetup, false);
  assert.equal(assessSetupReadiness({ ...args, values: { ...args.values, adx: null }, setupType: 'CONTINUATION' }).canEvaluateSetup, false);
});
