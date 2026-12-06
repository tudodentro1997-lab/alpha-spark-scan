import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CryptoAsset } from './crypto-data';
import { hasCentralEntryEligibility, useCentralEntryEligibility } from './central-entry-eligibility';

const now = 1800000000000;
const approved = {
  rawSignal: 'LONG', isExecutable: true,
  finalExecutionDecision: { authority: 'final_execution_decision', status: 'ENTRY_RELEASED', direction: 'LONG', isExecutable: true, fullAuthorized: true },
  tradePlan: { planExecutionApproved: true }, dataQualityGate: { executionAllowed: true },
  inputDataQuality: { requiredTimeframes: ['5m'], timeframes: { '5m': { lastClosedAt: now - 60000 } } }
} as Partial<CryptoAsset>;

describe('central technical eligibility is not execution permission', () => {
  it('allows a consistent central technical plan to be reviewed', () => {
    expect(hasCentralEntryEligibility(approved, now)).toBe(true);
  });
  it.each([
    { ...approved, finalExecutionDecision: undefined },
    { ...approved, isExecutable: false },
    { ...approved, rawSignal: 'NO_TRADE' },
    { ...approved, blockedByGuard: true },
    { ...approved, executionBlockers: ['DATA_STALE_5m'] },
    { ...approved, tradePlan: { planExecutionApproved: false } },
    { ...approved, finalExecutionDecision: { ...approved.finalExecutionDecision, status: 'BLOCKED', isExecutable: false } },
    { ...approved, finalExecutionDecision: { ...approved.finalExecutionDecision, direction: 'SHORT' } },
  ])('does not promote incomplete, blocked or contradictory data', asset => {
    expect(hasCentralEntryEligibility(asset as Partial<CryptoAsset>, now)).toBe(false);
  });
  it('does not present missing or stale freshness as an approved plan', () => {
    expect(hasCentralEntryEligibility({ ...approved, inputDataQuality: undefined } as Partial<CryptoAsset>, now)).toBe(false);
    expect(hasCentralEntryEligibility(approved, now + 360000)).toBe(false);
  });
  it('invalidates an open view when the technical snapshot expires', () => {
    vi.useFakeTimers(); vi.setSystemTime(now);
    try {
      const view = renderHook(() => useCentralEntryEligibility(approved));
      expect(view.result.current).toBe(true);
      act(() => vi.advanceTimersByTime(300001));
      expect(view.result.current).toBe(false);
      view.unmount();
    } finally { vi.useRealTimers(); }
  });
});
