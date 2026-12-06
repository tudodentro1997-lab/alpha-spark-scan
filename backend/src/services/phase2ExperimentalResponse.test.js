import test from 'node:test';
import assert from 'node:assert/strict';
import { phase2AnnotateAutoSignalFeed, phase2AnnotateSnapshot, phase2ExperimentalResponse, phase2ResearchEnabled } from './phase2ExperimentalResponse.js';

const enabled = { ANDROS_PHASE2_RESEARCH:'1', ANDROS_RESEARCH_ISOLATED:'1', NODE_ENV:'test' };
const options = { env:enabled, authorized:true, asOf:1700000000000 };
for (const consumer of ['MANUAL','AUTOSCAN','RADAR','SCREENSHOT']) {
  test(`${consumer}: flag off, access and snapshot immutability`, async () => {
    const source = { rawSignal:'NO_TRADE', finalExecutionDecision:{ status:'BLOCKED' } };
    const before = JSON.stringify(source);
    assert.equal(await phase2ExperimentalResponse(source, consumer, { ...options, env:{} }), null);
    assert.equal(await phase2ExperimentalResponse(source, consumer, { ...options, authorized:false }), null);
    assert.equal(phase2ResearchEnabled({ ...enabled, NODE_ENV:'production' }), false);
    const view = await phase2ExperimentalResponse(source, consumer, options);
    assert.equal(view.status, consumer === 'SCREENSHOT' ? 'INSUFFICIENT_DATA' : 'NO_PLAN');
    assert.equal(view.operational, false);
    assert.equal(view.executionPermission, 'NOT_EVALUATED');
    assert.equal(JSON.stringify(source), before);
  });
}
test('directional snapshot never derives authority from experimental evaluation', async () => {
  const source = { rawSignal:'LONG', tradePlan:{ entry:{price:100}, stop:{price:90}, targets:[{price:120}] }, finalExecutionDecision:{status:'BLOCKED'} };
  const before = JSON.stringify(source);
  const result = await phase2ExperimentalResponse(source, 'MANUAL', options);
  assert.equal(result.operational, false);
  assert.equal(result.executionPermission, 'NOT_EVALUATED');
  assert.notEqual(result.status, 'VALID');
  assert.equal(JSON.stringify(source), before);
});
test('SHORT expired stays expired without authorizing execution', async () => {
  const value = await phase2ExperimentalResponse({ rawSignal:'SHORT', tradePlan:{ validUntil:options.asOf-1,
    entry:{price:100}, stop:{price:110}, targets:[{price:80}] } }, 'AUTOSCAN', options);
  assert.equal(value.status, 'EXPIRED');
  assert.equal(value.operational, false);
});
test('missing direction is insufficient data, not a NO_TRADE invention', async () => {
  const value = await phase2ExperimentalResponse({}, 'RADAR', options);
  assert.equal(value.status, 'INSUFFICIENT_DATA');
  assert.deepEqual(value.missing, ['OFFICIAL_DIRECTION_UNAVAILABLE']);
});
test('concurrent checks never mutate official blocked snapshot', async () => {
  const source = { rawSignal:'NO_TRADE', finalExecutionDecision:{ status:'BLOCKED', isExecutable:false } };
  const before = JSON.stringify(source);
  const outputs = await Promise.all(Array.from({ length:20 }, () => phase2ExperimentalResponse(source, 'AUTOSCAN', options)));
  assert.ok(outputs.every(x => x.status === 'NO_PLAN' && x.operational === false));
  assert.equal(JSON.stringify(source), before);
});
test('serialization failure leaves official snapshot untouched', async () => {
  const source = { rawSignal:'NO_TRADE', toObject() { throw new Error('fixture'); } };
  assert.equal(await phase2AnnotateSnapshot(source, 'RADAR', options), source);
});
test('screenshot with verified closed price can report an expired official plan', async () => {
  const identity = { exchange:'binance', marketType:'spot', symbol:'BTC/USDT' };
  const closedAt = options.asOf - 1000;
  const evidence = { identity, context:{ lastClosedAt:closedAt, candles:[{ close:100, closeTime:closedAt }] } };
  const validation = { available:true, screenshotCanExecute:false, ...identity, price:100,
    priceSource:'CLOSED_CANDLE', observedAt:options.asOf, priceAsOf:closedAt };
  const snapshot = { rawSignal:'SHORT', tradePlan:{ validUntil:options.asOf-1, entry:{price:100}, stop:{price:110}, targets:[{price:80}] } };
  const result = await phase2ExperimentalResponse(snapshot, 'SCREENSHOT', { ...options, verifiedPrice:true,
    screenshotEvidence:evidence, screenshotValidation:validation });
  assert.equal(result.status, 'EXPIRED');
  assert.equal(result.executionPermission, 'NOT_EVALUATED');
});

const feedItem = overrides => ({ id:'btc-long', direction:'LONG', entry:100, stopLoss:90, takeProfit1:120,
  takeProfit2:null, takeProfit3:null, technicalValidUntil:options.asOf + 60_000, ...overrides });

test('Autoscan feed keeps the exact object when research is disabled or caller is not authorized', async () => {
  const source = { signals:[feedItem()], watchlist:[], history:[] };
  assert.equal(await phase2AnnotateAutoSignalFeed(source, { ...options, env:{} }), source);
  assert.equal(await phase2AnnotateAutoSignalFeed(source, { ...options, authorized:false }), source);
});

test('Autoscan API view annotates only current signal and watchlist projections, not history', async () => {
  const source = { status:'ACTIVE', signals:[feedItem()], watchlist:[feedItem({ id:'eth-short', direction:'SHORT' })],
    history:[feedItem({ id:'old', technicalValidUntil:options.asOf - 1 })] };
  const result = await phase2AnnotateAutoSignalFeed(source, options);
  assert.notEqual(result, source);
  assert.equal(result.signals[0].experimentalPlanDiagnostic.operational, false);
  assert.equal(result.watchlist[0].experimentalPlanDiagnostic.executionPermission, 'NOT_EVALUATED');
  assert.equal(result.history[0].experimentalPlanDiagnostic, undefined);
  assert.equal(source.signals[0].experimentalPlanDiagnostic, undefined);
});

test('Autoscan observation-only LONG does not replace official NO_TRADE', async () => {
  const source = { signals:[feedItem({ direction:'LONG', directionAuthority:'OBSERVATIONAL_ONLY', officialDirection:'NO_TRADE' })] };
  const result = await phase2AnnotateAutoSignalFeed(source, options);
  const diagnostic = result.signals[0].experimentalPlanDiagnostic;
  assert.equal(diagnostic.status, 'INSUFFICIENT_DATA');
  assert.ok(diagnostic.missing.includes('OFFICIAL_DIRECTION_UNAVAILABLE'));
  assert.equal(diagnostic.operational, false);
});

test('Autoscan expired signal remains EXPIRED and non-operational', async () => {
  const source = { signals:[feedItem({ direction:'SHORT', technicalValidUntil:options.asOf - 1 })] };
  const result = await phase2AnnotateAutoSignalFeed(source, options);
  assert.equal(result.signals[0].experimentalPlanDiagnostic.status, 'EXPIRED');
  assert.equal(result.signals[0].experimentalPlanDiagnostic.executionPermission, 'NOT_EVALUATED');
});

test('Autoscan without instrument, quantity, structure or cost evidence is not presented as VALID', async () => {
  const source = { signals:[feedItem()] };
  const result = await phase2AnnotateAutoSignalFeed(source, options);
  const diagnostic = result.signals[0].experimentalPlanDiagnostic;
  assert.equal(diagnostic.status, 'INSUFFICIENT_DATA');
  assert.equal(diagnostic.netRR, null);
  assert.notEqual(diagnostic.status, 'VALID');
});

test('Autoscan preserves target slots instead of promoting TP2 into TP1', async () => {
  const source = { signals:[feedItem({ takeProfit1:null, takeProfit2:120 })] };
  const result = await phase2AnnotateAutoSignalFeed(source, options);
  assert.equal(result.signals[0].experimentalPlanDiagnostic.status, 'INSUFFICIENT_DATA');
});

test('Autoscan tiers mirror the same diagnostic without changing the official feed item', async () => {
  const item = feedItem();
  const source = { signals:[item], tiers:{ elite:[{ ...item }] } };
  const result = await phase2AnnotateAutoSignalFeed(source, options);
  assert.deepEqual(result.tiers.elite[0].experimentalPlanDiagnostic, result.signals[0].experimentalPlanDiagnostic);
  assert.equal(item.experimentalPlanDiagnostic, undefined);
});

test('Autoscan production mode stays disabled even when both research flags are set', async () => {
  const source = { signals:[feedItem()] };
  const result = await phase2AnnotateAutoSignalFeed(source, { ...options, env:{ ...enabled, NODE_ENV:'production' } });
  assert.equal(result, source);
});

test('Autoscan concurrent annotations are deterministic and do not mutate the persisted snapshot', async () => {
  const source = { signals:[feedItem()], watchlist:[feedItem({ id:'sol-short', direction:'SHORT' })] };
  const before = JSON.stringify(source);
  const outputs = await Promise.all(Array.from({ length:10 }, () => phase2AnnotateAutoSignalFeed(source, options)));
  assert.ok(outputs.every(result => JSON.stringify(result) === JSON.stringify(outputs[0])));
  assert.equal(JSON.stringify(source), before);
  assert.ok(outputs.every(result => [...result.signals, ...result.watchlist].every(item =>
    item.experimentalPlanDiagnostic.operational === false && item.experimentalPlanDiagnostic.executionPermission === 'NOT_EVALUATED')));
});

test('Manual separates candle close, plan reference, level planned by timing and absence of quote', async () => {
  const result = await phase2ExperimentalResponse({ rawSignal:'LONG', analysisPrice:101, price:998,
    tradeStrategy:{ plannedEntry:99 }, tradePlan:{ entry:{ price:100, zone:{ bottom:98, top:102 } },
      stop:{ price:95 }, targets:[{ price:110, source:'MATHEMATICAL_PROJECTION' }] } }, 'MANUAL', options);
  assert.deepEqual(result.priceReferences, {
    analysisClose:101, referenceEntry:100, plannedEntry:99, currentQuote:null,
    entryRange:{ low:98, high:102, source:'technical_zone' }, rangeStatus:'VALID',
    riskAt:{ referenceEntry:2, conservativeEntry:1.1428571428571428 },
    conservativeEntry:102, targetSource:'MATHEMATICAL_PROJECTION'
  });
  assert.equal(result.executionPermission, 'NOT_EVALUATED');
});

test('Autoscan uses the SHORT worst edge and does not invent a candle close or live quote', async () => {
  const result = await phase2AnnotateAutoSignalFeed({ signals:[feedItem({ direction:'SHORT', stopLoss:105, takeProfit1:90,
    entryRange:{ low:98, high:102, source:'auto_tolerance' }, price:99 })] }, options);
  const view = result.signals[0].experimentalPlanDiagnostic.priceReferences;
  assert.equal(view.analysisClose, null);
  assert.equal(view.currentQuote, null);
  assert.equal(view.plannedEntry, null);
  assert.deepEqual(view.entryRange, { low:98, high:102, source:'auto_tolerance' });
  assert.equal(view.riskAt.referenceEntry, 2);
  assert.equal(view.conservativeEntry, 98);
  assert.equal(view.riskAt.conservativeEntry, 8 / 7);
  assert.equal(view.targetSource, 'UNKNOWN');
});

test('Autoscan items with the same ID do not overwrite price references or official fields', async () => {
  const first = feedItem({ market:'spot', stopLoss:95 });
  const second = feedItem({ market:'futures', stopLoss:97, readyToTrade:false });
  const result = await phase2AnnotateAutoSignalFeed({ signals:[first], watchlist:[second] }, options);
  assert.equal(result.watchlist[0].market, 'futures');
  assert.equal(result.watchlist[0].stopLoss, 97);
  assert.equal(result.watchlist[0].readyToTrade, false);
  assert.equal(result.watchlist[0].experimentalPlanDiagnostic.priceReferences.riskAt.referenceEntry, 20 / 3);
});

for (const [name, zone, status] of [
  ['missing', undefined, 'UNAVAILABLE'],
  ['one edge missing', { bottom:99 }, 'UNAVAILABLE'],
  ['inverted', { bottom:102, top:98 }, 'INVALID'],
  ['touches stop', { bottom:95, top:102 }, 'INVALID'],
  ['touches TP1', { bottom:99, top:110 }, 'INVALID'],
  ['malformed data', { bottom:true, top:102 }, 'INVALID'],
  ['point entry', { bottom:100, top:100 }, 'VALID'],
  ['valid range away from the reference entry', { bottom:96, top:99 }, 'VALID'],
]) {
  test(`price references do not fabricate the range: ${name}`, async () => {
    const result = await phase2ExperimentalResponse({ rawSignal:'LONG', price:777,
      tradePlan:{ entry:{ price:100, zone }, stop:{ price:95 }, targets:[{ price:110 }] } }, 'MANUAL', options);
    const view = result.priceReferences;
    assert.equal(view.rangeStatus, status);
    assert.equal(view.analysisClose, null);
    assert.equal(view.riskAt.referenceEntry, 2);
    assert.equal(view.riskAt.conservativeEntry, status === 'VALID' ? (110 - zone.top) / (zone.top - 95) : null);
    assert.equal(result.executionPermission, 'NOT_EVALUATED');
  });
}
