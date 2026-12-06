import { describe, expect, it } from 'vitest';
import { resolveSimulationHistory } from './simulation-history';
import { getSimulationPriceFormat } from './price-format';

const span = 3_600_000;
const now = Date.UTC(2026, 10, 26, 8);
const bars = Array.from({ length: 30 }, (_, i) => ({
  time: now - (30 - i) * span, open: 100, high: 101, low: 99, close: 100, volume: 10,
}));
const chart = bars.map(bar => ({ ...bar, time: bar.time / 1000, open: 200, high: 202, low: 196, close: 200 }));
const args = {
  symbol: 'BTC/USDT', market: 'spot', context: { analysisInterval: '1h', exchange: 'binance', supports: [123] },
  chartInterval: '1h' as const, chartHistory: chart, now,
  attached: {
    version: 1 as const, symbol: 'BTC/USDT', market: 'spot', timeframe: '1h', exchange: 'binance', source: 'test',
    confirmed: true, snapshotId: 'a'.repeat(64), asOf: now, lastClosedAt: now, provider: 'andros', engineVersion: 'test',
    parameters: { profile: 'andros-classic-v1' }, series: {}, candles: bars,
  },
};

describe('proveniência dos candles do simulador', () => {
  it('ancora no snapshot original mesmo quando o gráfico está em outro período', () => {
    const result = resolveSimulationHistory({ ...args, chartInterval: '15m' });
    expect(result).toMatchObject({ official: true, interval: '1h', lastClose: now });
    expect(result.history.at(-1)?.close).toBe(100);
  });

  it.each([
    ['símbolo', { symbol: 'ETH/USDT' }],
    ['corretora', { exchange: 'bybit' }],
    ['instante futuro', { asOf: now + 1 }],
    ['fechamento não coincide', { lastClosedAt: now - span }],
    ['somente visual', { visualOnly: true }],
    ['intervalo', { timeframe: '15m' }],
    ['lacuna', { candles: bars.filter((_, i) => i !== 25) }],
    ['candle inválido', { candles: bars.map((b, i) => i === 27 ? { ...b, high: 0 } : b) }],
  ])('degrada quando diverge %s e descarta níveis da análise', (_, change) => {
    const result = resolveSimulationHistory({ ...args, attached: { ...args.attached, ...change } });
    expect(result).toMatchObject({ official: false, context: { analysisInterval: '1h' } });
    expect(result.context).not.toHaveProperty('supports');
    expect(result.history.at(-1)?.close).toBe(200);
  });

  it('recusa settlement diferente em futuros', () => {
    const result = resolveSimulationHistory({ ...args, market: 'futures', attached: { ...args.attached, market: 'futures', symbol: 'BTC/USDT:BTC' } });
    expect(result.official).toBe(false);
  });

  it('recusa histórico recente incompleto ou expirado', () => {
    const expired = resolveSimulationHistory({ ...args, now: now + 2 * span });
    expect(expired.history).toEqual([]);
    const gap = resolveSimulationHistory({ ...args, attached: null, chartHistory: chart.filter((_, i) => i !== 26) });
    expect(gap.history).toEqual([]);
  });

  it('respeita o incremento explícito e possui fallback para dados legados', () => {
    expect(getSimulationPriceFormat(100, .25)).toMatchObject({ minMove: .25, precision: 2 });
    expect(getSimulationPriceFormat(100, .00005)).toMatchObject({ minMove: .00005, precision: 5 });
    expect(getSimulationPriceFormat(80000)).toMatchObject({ minMove: .01, precision: 2 });
  });
});
