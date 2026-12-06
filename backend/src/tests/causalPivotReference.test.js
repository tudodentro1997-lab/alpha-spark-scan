import test from 'node:test';
import assert from 'node:assert/strict';
import { buildConfirmedPivotReference } from '../services/analysis/marketStructureEngine.js';

const step = 900000, start = Date.UTC(2026, 0, 1);
const rows = Array.from({ length: 16 }, (_, i) => ({ openTime: start + i * step, closeTime: start + (i + 1) * step,
  isClosed: true, open: 100, high: i === 5 ? 110 : 103, low: i === 5 ? 90 : 99, close: 101, volume: 10 }));
const evalAt = (candles, options = {}) => buildConfirmedPivotReference({ candles, timeframe: '15m', direction: 'LONG',
  asOf: candles.at(-1)?.closeTime, atr: 2, ...options });

test('pivo so aparece apos quatro candles fechados de confirmacao', () => {
  assert.equal(evalAt(rows.slice(0, 9)).status, 'UNAVAILABLE');
  const ref = evalAt(rows.slice(0, 10));
  assert.equal(ref.status, 'AVAILABLE');
  assert.equal(ref.pivotPrice, 90);
  assert.equal(ref.pivotOpenTime, rows[5].openTime);
  assert.equal(ref.confirmedAt, rows[9].closeTime);
  assert.equal(ref.candidateType, 'CONFIRMED_PIVOT_REFERENCE');
  assert.equal(ref.isProvenImpulseOrigin, false);
});
test('SHORT usa maximo e calcula deslocamento direcional', () => {
  const ref = evalAt(rows, { direction: 'SHORT' });
  assert.equal(ref.pivotPrice, 110);
  assert.equal(ref.pivotType, 'HIGH');
  assert.equal(ref.displacementAtr, 4.5);
});
test('alterar dados posteriores nao altera referencia anterior', () => {
  const before = rows.slice(0, 10), after = [...before, ...rows.slice(10).map(c => ({ ...c, high: 1000 }))];
  assert.deepEqual(evalAt(before), evalAt(after.slice(0, 10)));
});
test('vela aberta, futura, gap, OHLC invalido e timeframe desconhecido recusam referencia', () => {
  assert.equal(evalAt(rows.map((r, i) => i === 15 ? { ...r, isClosed: false } : r)).status, 'UNAVAILABLE');
  assert.equal(evalAt(rows, { asOf: rows[14].closeTime }).status, 'UNAVAILABLE');
  assert.equal(evalAt(rows.filter((_, i) => i !== 8)).status, 'UNAVAILABLE');
  assert.equal(evalAt(rows.map((r, i) => i === 8 ? { ...r, high: 1 } : r)).status, 'UNAVAILABLE');
  assert.equal(evalAt(rows, { timeframe: 'unknown' }).status, 'UNAVAILABLE');
});
test('ATR ausente nao vira zero nem impede expor pivo confirmado', () => {
  const ref = evalAt(rows, { atr: null });
  assert.equal(ref.status, 'AVAILABLE');
  assert.equal(ref.displacementAtr, null);
});
test('direcao neutra nao inventa referencia', () => assert.equal(evalAt(rows, { direction: 'NO_TRADE' }).status, 'UNAVAILABLE'));
test('timestamps duplicados ou fechamento inconsistente invalidam a serie', () => {
  const duplicate = rows.map((r, i) => i === 8 ? { ...rows[7] } : r);
  assert.equal(evalAt(duplicate).status, 'UNAVAILABLE');
  const wrongClose = rows.map((r, i) => i === 8 ? { ...r, closeTime: r.closeTime + 1 } : r);
  assert.equal(evalAt(wrongClose).status, 'UNAVAILABLE');
});
test('serie antiga nao fornece referencia atual', () => {
  assert.equal(evalAt(rows, { asOf: rows.at(-1).closeTime + 3 * step }).status, 'UNAVAILABLE');
});
test('timeframe 1h usa os cinco candles de confirmacao existentes', () => {
  const hourly = rows.map((r, i) => ({ ...r, openTime: start + i * 3600000, closeTime: start + (i + 1) * 3600000 }));
  assert.equal(evalAt(hourly.slice(0, 10), { timeframe: '1h' }).status, 'UNAVAILABLE');
  const ref = evalAt(hourly.slice(0, 11), { timeframe: '1h' });
  assert.equal(ref.status, 'AVAILABLE');
  assert.equal(ref.confirmationCandles, 5);
  assert.equal(ref.confirmedAt, hourly[10].closeTime);
});
test('sem pivo confirmado nao retorna preco inventado', () => {
  const flat = rows.map(r => ({ ...r, low: 99, high: 103 }));
  const ref = evalAt(flat);
  assert.equal(ref.status, 'UNAVAILABLE');
  assert.equal(ref.pivotPrice, undefined);
});
