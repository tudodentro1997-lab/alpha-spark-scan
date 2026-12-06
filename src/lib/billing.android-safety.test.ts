import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ native: vi.fn(() => true), platform: vi.fn(() => 'android'), fetch: vi.fn() }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: mocks.native, getPlatform: mocks.platform } }));
vi.mock('@/lib/exchange-hub-api', () => ({ authFetch: mocks.fetch, getApiBaseUrl: () => 'https://example.invalid/api' }));

import { startBillingCheckout } from './billing';

describe('Android checkout remains blocked until fulfillment is complete', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.native.mockReturnValue(true); mocks.platform.mockReturnValue('android'); });

  it.each(['plus', 'pro', 'credits100', 'credits300', 'credits500', 'credits1500'] as const)(
    'does not launch a purchase or web checkout for %s', async product => {
      await expect(startBillingCheckout(product)).rejects.toThrow(/ainda não ativado/);
      expect(mocks.fetch).not.toHaveBeenCalled();
    },
  );
});
