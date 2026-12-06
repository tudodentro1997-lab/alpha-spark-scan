import { describe, expect, it } from 'vitest';
import { normalizeAsset } from './asset-normalization';
import { DEFAULT_ASSET, normalizeCryptoAsset } from './crypto-data';

describe('asset normalization regressions', () => {
  it.each([
    ['BTC', 'bitcoin', 'BTCUSDT'], ['BTCUSDT', 'bitcoin', 'BTCUSDT'],
    ['XBT', 'bitcoin', 'BTCUSDT'], ['ETH', 'ethereum', 'ETHUSDT'],
    ['SOL', 'solana', 'SOLUSDT'], ['MATIC', 'polygon', 'POLUSDT'],
    ['MATICUSDT', 'polygon', 'POLUSDT'], ['POL', 'polygon', 'POLUSDT'],
  ])('normalizes known alias %s without an undeclared-variable crash', (query, internalId, targetTicker) => {
    expect(normalizeAsset(query)).toMatchObject({ internalId, targetTicker, targetMarket: 'futures' });
  });
  it('preserves explicit exchange ticker formatting and existing primary exchange policy', () => {
    expect(normalizeAsset('  matic  ', 'okx')).toMatchObject({ targetTicker: 'POL-USDT', primaryExchange: 'binance' });
    expect(normalizeAsset('BTC', 'bybit').targetTicker).toBe('BTCUSDT');
  });
  it('keeps the unknown-asset fallback without fabricating a dictionary match', () => {
    expect(normalizeAsset('UNLISTED')).toMatchObject({ targetTicker: 'UNLISTEDUSDT', isFallback: true, minVolumeRequired24h: 5000000 });
  });
  it('preserves default, numeric-string and empty-array normalization', () => {
    expect(normalizeCryptoAsset(null)).toBe(DEFAULT_ASSET);
    const asset = normalizeCryptoAsset({ price: '123.5', change24h: '-2', confidenceScore: '87', signal: 'LONG', supports: null });
    expect(asset).toMatchObject({ price: 123.5, change24h: -2, confidenceScore: 87, signal: 'Long', supports: [] });
    expect(asset.tradeStrategy.takeProfit).toBeNull();
    expect(asset.tradeStrategy.stopLoss).toBeNull();
  });
  it('keeps the legacy direction contract without creating operational authorization', () => {
    const asset = normalizeCryptoAsset({ identification: {}, price: '50', signal: { direction: 'SHORT', reason: 'fixture' } });
    expect(asset).toMatchObject({ signal: 'Short', signalReason: 'fixture', price: 50 });
    expect(asset.isExecutable).not.toBe(true);
  });
});
