import { describe, expect, it } from 'vitest';
import { matchingIndicatorSnapshot, officialPoints, customChartSettings, type OfficialIndicatorSnapshot } from './official-indicator-snapshot';

const snapshot: OfficialIndicatorSnapshot = { version: 1, snapshotId: 'a'.repeat(64), confirmed: true,
  symbol: 'BTC/USDT:USDT', market: 'futures', timeframe: '15m', exchange: 'binance', source: 'synthetic:test',
  asOf: 1800000, lastClosedAt: 1800000, provider: 'talib', engineVersion: 'fixture', parameters: { profile: 'andros-classic-v1' },
  candles: [{ time: 0, open: 100, high: 101, low: 99, close: 100, volume: 1000 }, { time: 900000, open: 100, high: 101, low: 99, close: 100, volume: 1000 }],
  series: { rsi: [null, 54], ema21: [null, 100] } };
describe('official series shared by Signals and LivePro', () => {
  it('custom chart parameters are explicit and do not reinterpret defaults', () => {
    expect(customChartSettings({ ema9: { period: 9 } })).toBeNull();
    expect(customChartSettings({ ema9: { period: 13 } })?.ema9).toEqual({ period: 13 });
    expect(customChartSettings({ rsi: { period: NaN } })?.rsi.period).toBeNaN();
  });
  it('keeps missing values absent and aligns UTC milliseconds to chart seconds', () => {
    expect(matchingIndicatorSnapshot(snapshot, 'BTCUSDT', 'futures', '15m')).toBe(snapshot);
    expect(officialPoints(snapshot, 'rsi')).toEqual([{ time: 900, value: 54 }]);
    expect(officialPoints(null, 'rsi')).toEqual([]);
  });
  it('rejects asset, market and timeframe changes instead of reusing another analysis', () => {
    expect(matchingIndicatorSnapshot(snapshot, 'ETHUSDT', 'futures', '15m')).toBeNull();
    expect(matchingIndicatorSnapshot(snapshot, 'BTCUSDT', 'spot', '15m')).toBeNull();
    expect(matchingIndicatorSnapshot(snapshot, 'BTCUSDT', 'futures', '5m')).toBeNull();
  });
  it('rejects a different futures settlement for the same pair', () => {
    expect(matchingIndicatorSnapshot(snapshot, 'BTC/USDT:BTC', 'futures', '15m')).toBeNull();
    expect(matchingIndicatorSnapshot(snapshot, 'BTC/USDT:USDT', 'futures', '15m')).toBe(snapshot);
  });
  it('rejects malformed, open, unsorted and invalid arrays', () => {
    for (const bad of [{ ...snapshot, confirmed: false }, { ...snapshot, lastClosedAt: 9999999999 },
      { ...snapshot, series: { rsi: [null, NaN] } }, { ...snapshot, series: { rsi: [50] } },
      { ...snapshot, candles: [...snapshot.candles].reverse() }, { ...snapshot, symbol: null },
      { ...snapshot, series: { rsi: 'invalid' } }]) {
      expect(matchingIndicatorSnapshot(bad as OfficialIndicatorSnapshot, 'BTCUSDT', 'futures', '15m')).toBeNull();
    }
  });
});
