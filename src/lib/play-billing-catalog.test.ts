import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  native: vi.fn(() => true), platform: vi.fn(() => 'android'), probe: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: mocks.native, getPlatform: mocks.platform },
  registerPlugin: () => ({ probe: mocks.probe }),
}));

import { probePlayBillingCatalog } from './play-billing-catalog';

describe('read-only Google Play catalog probe', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.native.mockReturnValue(true); mocks.platform.mockReturnValue('android'); });

  it('returns only the known available credit packs and never enables purchases', async () => {
    mocks.probe.mockResolvedValue({ kind: 'consumable', available: ['nexus_credits_100', 'nexus_credits_300'], purchasesEnabled: false });
    await expect(probePlayBillingCatalog('consumable')).resolves.toEqual({ kind: 'consumable', available: ['nexus_credits_100', 'nexus_credits_300'], purchasesEnabled: false });
    expect(mocks.probe).toHaveBeenCalledWith({ kind: 'consumable' });
  });

  it('accepts an empty set when products are not yet configured', async () => {
    mocks.probe.mockResolvedValue({ kind: 'subscription', available: [], purchasesEnabled: false });
    expect((await probePlayBillingCatalog('subscription')).available).toEqual([]);
  });

  it('does not contact the native plugin outside Android', async () => {
    mocks.platform.mockReturnValue('ios');
    await expect(probePlayBillingCatalog('subscription')).rejects.toThrow(/Android/);
    expect(mocks.probe).not.toHaveBeenCalled();
  });

  it('rejects unsupported types before calling the native plugin', async () => {
    await expect(probePlayBillingCatalog('other' as 'subscription')).rejects.toThrow(/produto/i);
    expect(mocks.probe).not.toHaveBeenCalled();
  });

  it('rejects malformed, mismatched or unexpectedly enabled responses', async () => {
    for (const response of [null, { kind: 'other', available: [], purchasesEnabled: false },
      { kind: 'subscription', available: ['nexus_credits_100'], purchasesEnabled: false },
      { kind: 'subscription', available: ['nexus_plus_monthly', 'nexus_plus_monthly'], purchasesEnabled: false },
      { kind: 'subscription', available: [], purchasesEnabled: true }]) {
      mocks.probe.mockResolvedValue(response);
      await expect(probePlayBillingCatalog('subscription')).rejects.toThrow(/Google Play/);
    }
  });

  it('surfaces a safe message when Google Play is unavailable', async () => {
    mocks.probe.mockRejectedValue(new Error('native-internal-detail'));
    await expect(probePlayBillingCatalog('consumable')).rejects.toThrow('Não foi possível consultar o Google Play.');
  });
});
