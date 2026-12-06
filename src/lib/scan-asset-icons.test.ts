import { describe, expect, it } from 'vitest';
import { scanAssetIcon } from './scan-asset-icons';

describe('scan asset icons', () => {
  it.each(['BTC', 'BTCUSDT', 'BTC/USDT', 'BTC/USDT:USDT'])('recognizes the known Bitcoin identity %s', (symbol) => {
    expect(scanAssetIcon(symbol)).toBe('/brand/crypto-icons/btc.svg');
  });
  it.each(['1000BTCUSDT', 'BTC/OTHER', 'HANA', '', 'BTCBAD'])('does not guess an icon for %s', (symbol) => {
    expect(scanAssetIcon(symbol)).toBeNull();
  });
});
