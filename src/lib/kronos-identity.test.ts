import { describe, expect, it } from 'vitest';
import { chartSymbolForAsset, kronosUnavailableReason, matchesKronosChartAnchor, matchesKronosRequest, sameKronosSymbol } from './kronos-identity';

describe('Kronos asset and settlement identity', () => {
  it('matches compact and canonical spot pairs', () => expect(matchesKronosRequest('BTCUSDT', 'BTC/USDT', 'spot')).toBe(true));
  it('matches the explicit exact futures contract', () => expect(matchesKronosRequest('BTC/USDT:BTC', 'BTC/USDT:BTC', 'futures')).toBe(true));
  it('rejects a substituted futures settlement', () => expect(matchesKronosRequest('BTC/USDT:BTC', 'BTC/USDT:USDT', 'futures')).toBe(false));
  it('does not conflate projected contracts on charts', () => expect(sameKronosSymbol('BTC/USDT:BTC', 'BTC/USDT:USDT')).toBe(false));
  it('accepts default quote settlement for an unspecified futures suffix', () => expect(matchesKronosRequest('BTCUSDT', 'BTC/USDT:USDT', 'futures')).toBe(true));
  it('rejects nondefault settlement when not specified by the request', () => expect(matchesKronosRequest('BTCUSDT', 'BTC/USDT:BTC', 'futures')).toBe(false));
  it('requires a concrete settlement on futures', () => expect(matchesKronosRequest('BTCUSDT', 'BTC/USDT', 'futures')).toBe(false));
  it('preserves hyphens within the contract identity', () => expect(sameKronosSymbol('BTC/USDT:USDT-2501', 'BTC/USDT:USDT2501')).toBe(false));
  it('does not confuse different pairs', () => expect(matchesKronosRequest('ETHUSDT', 'BTC/USDT', 'spot')).toBe(false));
  it('requires the same last closed candle and exact reference price on the chart', () => {
    const snapshot = { lastClosedAt: 1000, candles: [{ close: 101 }] };
    expect(matchesKronosChartAnchor(snapshot, { lastClosedAt: 1000, referencePrice: 101 })).toBe(true);
    expect(matchesKronosChartAnchor(snapshot, { lastClosedAt: 2000, referencePrice: 101 })).toBe(false);
    expect(matchesKronosChartAnchor(snapshot, { lastClosedAt: 1000, referencePrice: 102 })).toBe(false);
    expect(matchesKronosChartAnchor(snapshot, { lastClosedAt: 1000 })).toBe(false);
  });
  it('rejects a derivatives suffix for spot', () => expect(matchesKronosRequest('BTCUSDT', 'BTC/USDT:USDT', 'spot')).toBe(false));
  it('rejects an empty symbol', () => expect(sameKronosSymbol('', 'BTC/USDT')).toBe(false));
  it('rejects malformed multi-settlement identity', () => expect(matchesKronosRequest('BTCUSDT', 'BTC/USDT:USDT:BTC', 'futures')).toBe(false));
  it('does not claim traditional markets are supported without a session calendar', () => expect(kronosUnavailableReason({ market: 'commodity', exchange: 'yahoo', timeframe: '15m', allowed: true })).toMatch(/calendário/));
  it('does not assume an unspecified source', () => expect(kronosUnavailableReason({ market: 'spot', exchange: '', timeframe: '15m', allowed: true })).toMatch(/corretora/));
  it('reports unsupported timeframes', () => expect(kronosUnavailableReason({ market: 'spot', exchange: 'binance', timeframe: '1d', allowed: true })).toMatch(/timeframe/));
  it('keeps public users gated', () => expect(kronosUnavailableReason({ market: 'spot', exchange: 'binance', timeframe: '15m', allowed: false })).toMatch(/administrador/));
  it('allows supported spot data without asset-specific allowlists', () => expect(kronosUnavailableReason({ market: 'spot', exchange: 'binance', timeframe: '15m', allowed: true })).toBeNull());
  it('retains the previous USDT default only for a bare crypto asset', () => expect(chartSymbolForAsset('BTC', 'spot')).toBe('BTCUSDT'));
  it('does not append USDT to another pair or traditional symbol', () => {
    expect(chartSymbolForAsset('ETH/BTC', 'spot')).toBe('ETH/BTC');
    expect(chartSymbolForAsset('BTCUSDC', 'spot')).toBe('BTCUSDC');
    expect(chartSymbolForAsset('GC=F', 'commodity')).toBe('GC=F');
  });
});
