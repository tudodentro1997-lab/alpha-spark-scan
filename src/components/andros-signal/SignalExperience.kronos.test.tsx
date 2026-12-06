import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AutoSignalFeedItem } from '@/lib/exchange-hub-api';
import { SignalTechnicalDetails } from './SignalExperience';

const { observe } = vi.hoisted(() => ({ observe: vi.fn((_identity: { analysisKey?: string }) => ({ job: null, error: null, start: vi.fn() })) }));
vi.mock('@/components/KronosScenarios', () => ({ useKronosObserver: observe, KronosScenarios: () => null }));

describe('Kronos signal detail identity', () => {
  it('changes the view context when the same signal receives a different plan', () => {
    const signal: AutoSignalFeedItem = { id: 'signal-1', symbol: 'BTC/USDT', market: 'spot', exchangeSource: 'binance',
      direction: 'LONG', directionLabel: 'LONG', stage: 'ENTRY', readyToTrade: true, score: 70, setup: 'PULLBACK', timeframe: '15m',
      entry: 100, stopLoss: 90, takeProfit1: 110, takeProfit2: null, takeProfit3: null, riskReward: 1,
      invalidation: '', reason: '', detectedAt: '2026-10-30T00:00:00Z' };
    const view = render(<SignalTechnicalDetails signal={signal} isAdmin userId="owner" />);
    const before = observe.mock.calls.at(-1)?.[0]?.analysisKey;
    view.rerender(<SignalTechnicalDetails signal={{ ...signal, stopLoss: 91 }} isAdmin userId="owner" />);
    const after = observe.mock.calls.at(-1)?.[0]?.analysisKey;
    expect(before).toBeTruthy(); expect(after).not.toBe(before);
  });
});
