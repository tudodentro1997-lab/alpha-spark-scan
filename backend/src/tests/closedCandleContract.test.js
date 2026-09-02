import test from 'node:test';
import assert from 'node:assert/strict';

test('a fonte de exchange preserva o ultimo candle fechado e marca o candle aberto', async () => {
  const { normalizeOhlcvCandle } = await import('../services/exchange.js');
  const { safeSlice } = await import('../services/analysis/index.js');
  const start = 1_000_000;
  const closed = normalizeOhlcvCandle([start, 1, 2, 0.5, 1.5, 10], '5m', start + 5 * 60_000);
  const open = normalizeOhlcvCandle([start + 5 * 60_000, 1.5, 2, 1, 1.7, 12], '5m', start + 5 * 60_000 + 60_000);
  const output = safeSlice([closed, open]);
  assert.equal(closed.isClosed, true);
  assert.equal(open.isClosed, false);
  assert.deepEqual(output, [closed]);
});

test('adaptador legado sem metadata de fechamento preserva o contrato anterior', async () => {
  const { safeSlice } = await import('../services/analysis/index.js');
  assert.deepEqual(safeSlice([{ close: 1 }, { close: 2 }, { close: 3 }]), [{ close: 1 }, { close: 2 }]);
});
