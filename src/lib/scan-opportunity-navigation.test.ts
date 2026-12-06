import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_ASSET } from './crypto-data';
import { openScanOpportunity } from './scan-opportunity-navigation';

describe('openScanOpportunity', () => {
  it('opens the existing analysis detail on mobile and remembers the source tab', () => {
    const setSelectedAsset = vi.fn();
    const setActiveTab = vi.fn();

    const returnTab = openScanOpportunity({ ...DEFAULT_ASSET, symbol: 'BTC/USDT' }, {
      activeTab: 'signals', isMobile: true, setSelectedAsset, setActiveTab,
    });

    expect(setSelectedAsset).toHaveBeenCalledWith(expect.objectContaining({ symbol: 'BTC/USDT' }));
    expect(setActiveTab).toHaveBeenCalledWith('manual-analysis');
    expect(returnTab).toBe('signals');
  });

  it('opens the existing analysis detail on desktop without changing its tab', () => {
    const setSelectedAsset = vi.fn();
    const setActiveTab = vi.fn();
    const asset = { ...DEFAULT_ASSET, symbol: 'ETH/USDT' };

    const returnTab = openScanOpportunity(asset, {
      activeTab: 'signals', isMobile: false, setSelectedAsset, setActiveTab,
    });

    expect(setSelectedAsset).toHaveBeenCalledWith(asset);
    expect(setActiveTab).not.toHaveBeenCalled();
    expect(returnTab).toBeNull();
  });
});
